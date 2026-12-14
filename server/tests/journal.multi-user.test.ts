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
  let transactionClient: unknown = null;
  const transaction = vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
    return callback(transactionClient);
  });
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
      findFirst: vi.fn().mockResolvedValue(userB),
      findMany: vi.fn().mockResolvedValue([userB]),
    },
    journalShare: {
      create: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn(),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    journalSavedShare: {
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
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
    $transaction: transaction,
  } as unknown as PrismaClient;
  transactionClient = prisma;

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
    vi.mocked(prisma.journalEntry.findFirst).mockResolvedValueOnce(null as never);

    const response = await request(app)
      .delete('/api/journal/entries/entry-owned-by-bob')
      .set('Cookie', `journal_session=${token}`);

    expect(response.status).toBe(404);
    expect(prisma.journalEntry.findFirst).toHaveBeenCalledWith({
      where: { id: 'entry-owned-by-bob', userId: userA.id },
      select: { id: true },
    });
    expect(prisma.journalEntry.deleteMany).not.toHaveBeenCalled();
    expect(prisma.journalShare.deleteMany).not.toHaveBeenCalled();
  });

  it('deletes an owned entry and its share records in one transaction', async () => {
    const { app, prisma } = makeJournalTestApp();
    vi.mocked(prisma.journalEntry.findFirst).mockResolvedValueOnce({ id: 'entry-a' } as never);
    vi.mocked(prisma.journalEntry.deleteMany).mockResolvedValueOnce({ count: 1 } as never);

    const response = await request(app)
      .delete('/api/journal/entries/entry-a')
      .set('Cookie', `journal_session=${token}`);

    expect(response.status).toBe(200);
    expect(prisma.journalShare.deleteMany).toHaveBeenCalledWith({
      where: { entryId: 'entry-a' },
    });
    expect(prisma.journalEntry.deleteMany).toHaveBeenCalledWith({
      where: { id: 'entry-a', userId: userA.id },
    });
    expect(prisma.$transaction).toHaveBeenCalledOnce();
  });

  it('allows a recipient to delete their share without deleting the original entry', async () => {
    const { app, prisma } = makeJournalTestApp();

    const response = await request(app)
      .delete('/api/journal/shares/share-from-bob/received')
      .set('Cookie', `journal_session=${token}`);

    expect(response.status).toBe(200);
    expect(prisma.journalShare.deleteMany).toHaveBeenCalledWith({
      where: { id: 'share-from-bob', recipientId: userA.id },
    });
    expect(prisma.journalEntry.deleteMany).not.toHaveBeenCalled();
  });

  it('does not allow a user to delete a share addressed to another account', async () => {
    const { app, prisma } = makeJournalTestApp();
    vi.mocked(prisma.journalShare.deleteMany).mockResolvedValueOnce({ count: 0 } as never);

    const response = await request(app)
      .delete('/api/journal/shares/share-addressed-to-bob/received')
      .set('Cookie', `journal_session=${token}`);

    expect(response.status).toBe(404);
    expect(prisma.journalShare.deleteMany).toHaveBeenCalledWith({
      where: { id: 'share-addressed-to-bob', recipientId: userA.id },
    });
    expect(prisma.journalEntry.deleteMany).not.toHaveBeenCalled();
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

  it('only shares entries owned by the authenticated account', async () => {
    const { app, prisma } = makeJournalTestApp();
    const response = await request(app)
      .post('/api/journal/entries/entry-owned-by-bob/share')
      .set('Cookie', `journal_session=${token}`)
      .send({ note: 'This reminded me of you.' });

    expect(response.status).toBe(404);
    expect(prisma.journalEntry.findFirst).toHaveBeenCalledWith({
      where: { id: 'entry-owned-by-bob', userId: userA.id },
      select: { id: true },
    });
    expect(prisma.journalShare.create).not.toHaveBeenCalled();
  });

  it('records the recipient and sender note when sharing an owned entry', async () => {
    const { app, prisma } = makeJournalTestApp();
    vi.mocked(prisma.journalEntry.findFirst).mockResolvedValueOnce({ id: 'entry-a' } as never);
    vi.mocked(prisma.journalShare.create).mockResolvedValueOnce({
      id: 'share-a',
      senderNote: 'This reminded me of you.',
    } as never);

    const response = await request(app)
      .post('/api/journal/entries/entry-a/share')
      .set('Cookie', `journal_session=${token}`)
      .send({ note: 'This reminded me of you.' });

    expect(response.status).toBe(201);
    expect(prisma.journalShare.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          entryId: 'entry-a',
          senderId: userA.id,
          recipientId: userB.id,
          senderNote: 'This reminded me of you.',
        },
      }),
    );
  });

  it('only lists shares addressed to the signed-in recipient', async () => {
    const { app, prisma } = makeJournalTestApp();
    const response = await request(app)
      .get('/api/journal/shares/received')
      .set('Cookie', `journal_session=${token}`);

    expect(response.status).toBe(200);
    expect(prisma.journalShare.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { recipientId: userA.id, revokedAt: null },
      }),
    );
  });

  it('does not allow a recipient to revoke someone else’s share', async () => {
    const { app, prisma } = makeJournalTestApp();
    vi.mocked(prisma.journalShare.updateMany).mockResolvedValueOnce({ count: 0 } as never);

    const response = await request(app)
      .delete('/api/journal/shares/share-from-bob')
      .set('Cookie', `journal_session=${token}`);

    expect(response.status).toBe(404);
    expect(prisma.journalShare.updateMany).toHaveBeenCalledWith({
      where: { id: 'share-from-bob', senderId: userA.id, revokedAt: null },
      data: expect.objectContaining({ revokedAt: expect.any(Date) }),
    });
  });
});
