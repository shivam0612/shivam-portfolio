import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createJournalRouter } from '../src/routes/journal.js';
import type { PrismaClient } from '../src/db/prisma.js';

const secret = 'journal-test-session-secret-that-is-long-enough';
const token = 'test-session-token';
const userA = {
  id: 'user-a',
  username: 'alice',
  passwordHash: 'unused',
  createdAt: new Date(),
  updatedAt: new Date(),
};
const userB = {
  id: 'user-b',
  username: 'bob',
  passwordHash: 'unused',
  createdAt: new Date(),
  updatedAt: new Date(),
};

function makeJournalTestApp() {
  const prisma = {
    journalSession: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'session-a',
        userId: userA.id,
        expiresAt: new Date(Date.now() + 60_000),
      }),
      delete: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn(),
    },
    journalUser: {
      findUnique: vi.fn().mockResolvedValue(userA),
    },
    journalEntry: {
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockImplementation(({ data }) => ({ id: 'new-entry', ...data })),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      findFirst: vi.fn(),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      count: vi.fn().mockResolvedValue(0),
      groupBy: vi.fn().mockResolvedValue([]),
    },
  } as unknown as PrismaClient;

  const app = express();
  app.use(
    '/api/journal',
    createJournalRouter({
      prisma,
      config: {
        username: userA.username,
        passwordHash: 'unused',
        sessionSecret: secret,
        secureCookie: false,
      },
      loginLimiter: (_req, _res, next) => next(),
    }),
  );
  return { app, prisma };
}

const authenticated = (app: express.Express) =>
  request(app).get('/api/journal/entries').set('Cookie', `journal_session=${token}`);

describe('private multi-user journal authorization', () => {
  it('scopes entry listing to the authenticated account', async () => {
    const { app, prisma } = makeJournalTestApp();

    const response = await authenticated(app);

    expect(response.status).toBe(200);
    expect(prisma.journalEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: userA.id } }),
    );
  });

  it('assigns newly created entries to the authenticated account', async () => {
    const { app, prisma } = makeJournalTestApp();

    const response = await request(app)
      .post('/api/journal/entries')
      .set('Cookie', `journal_session=${token}`)
      .send({ title: 'Private note', content: 'Alice only', category: 'Personal' });

    expect(response.status).toBe(201);
    expect(prisma.journalEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ userId: userA.id }) }),
    );
  });

  it('prevents editing an entry owned by another account', async () => {
    const { app, prisma } = makeJournalTestApp();

    const response = await request(app)
      .patch('/api/journal/entries/entry-owned-by-bob')
      .set('Cookie', `journal_session=${token}`)
      .send({ title: 'Changed', content: 'No access', category: 'Personal' });

    expect(response.status).toBe(404);
    expect(prisma.journalEntry.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'entry-owned-by-bob', userId: userA.id },
      }),
    );
  });

  it('prevents deleting an entry owned by another account', async () => {
    const { app, prisma } = makeJournalTestApp();

    const response = await request(app)
      .delete('/api/journal/entries/entry-owned-by-bob')
      .set('Cookie', `journal_session=${token}`);

    expect(response.status).toBe(404);
    expect(prisma.journalEntry.deleteMany).toHaveBeenCalledWith({
      where: { id: 'entry-owned-by-bob', userId: userA.id },
    });
  });

  it('scopes totals, category counts and latest entry to the authenticated account', async () => {
    const { app, prisma } = makeJournalTestApp();

    const response = await request(app)
      .get('/api/journal/meta')
      .set('Cookie', `journal_session=${token}`);

    expect(response.status).toBe(200);
    expect(prisma.journalEntry.count).toHaveBeenCalledWith({ where: { userId: userA.id } });
    expect(prisma.journalEntry.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: userA.id } }),
    );
    expect(prisma.journalEntry.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: userA.id } }),
    );
  });

  it('rejects a session that has no associated user', async () => {
    const { app, prisma } = makeJournalTestApp();
    vi.mocked(prisma.journalSession.findUnique).mockResolvedValueOnce({
      id: 'legacy-session',
      userId: null,
      expiresAt: new Date(Date.now() + 60_000),
    } as never);

    const response = await authenticated(app);

    expect(response.status).toBe(401);
  });

  it('does not expose a session belonging to a different account', async () => {
    const { app, prisma } = makeJournalTestApp();
    vi.mocked(prisma.journalSession.findUnique).mockResolvedValueOnce({
      id: 'session-b',
      userId: userB.id,
      expiresAt: new Date(Date.now() + 60_000),
    } as never);
    vi.mocked(prisma.journalUser.findUnique).mockResolvedValueOnce(userB);

    const response = await authenticated(app);

    expect(response.status).toBe(200);
    expect(prisma.journalUser.findUnique).toHaveBeenCalledWith({ where: { id: userB.id } });
    expect(prisma.journalEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: userB.id } }),
    );
  });
});
