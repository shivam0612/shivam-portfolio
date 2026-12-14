import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import express, { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../db/prisma.js';

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;
const COOKIE = 'journal_session';
const SESSION_MS = 12 * 60 * 60 * 1000;

type JournalConfig = {
  username: string;
  passwordHash: string;
  sessionSecret: string;
  secureCookie: boolean;
};
type AuthRequest = Request & {
  journalSessionId?: string;
  journalUserId?: string;
  journalUsername?: string;
};

function readCookie(req: Request): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === COOKIE) return value.join('=') || null;
  }
  return null;
}

function singleRouteParam(value: string | string[] | undefined): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function digest(token: string, secret: string): string {
  return createHash('sha256').update(secret).update(':').update(token).digest('hex');
}

function setCookie(res: Response, token: string, secure: boolean): void {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: '/api/journal',
    maxAge: SESSION_MS,
  });
}

function clearCookie(res: Response, secure: boolean): void {
  res.clearCookie(COOKIE, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: '/api/journal',
  });
}

async function checkPassword(password: string, encoded: string): Promise<boolean> {
  const [kind, saltHex, hashHex] = encoded.split('$');
  if (
    kind !== 'scrypt' ||
    !saltHex ||
    !hashHex ||
    !/^[a-f0-9]{32}$/.test(saltHex) ||
    !/^[a-f0-9]{128}$/.test(hashHex)
  ) {
    return false;
  }
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), 64);
  const expected = Buffer.from(hashHex, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
});
const shareSchema = z.object({
  note: z.string().trim().max(500).optional(),
});
const entrySchema = z.object({
  title: z.string().trim().min(1).max(160),
  content: z.string().max(50000),
  category: z.string().trim().min(1).max(64),
  entryDate: z.string().datetime().optional(),
});

export function createJournalRouter({
  prisma,
  config,
  loginLimiter,
}: {
  prisma: PrismaClient;
  config: JournalConfig;
  loginLimiter: RequestHandler;
}) {
  const router = Router();

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    next();
  });

  const requireSession: RequestHandler = async (req: AuthRequest, res, next): Promise<void> => {
    try {
      const token = readCookie(req);
      if (!token || token.length > 128) {
        res.status(401).json({ success: false, message: 'Authentication required.' });
        return;
      }

      const session = await prisma.journalSession.findUnique({
        where: { tokenHash: digest(token, config.sessionSecret) },
      });
      if (!session || !session.userId || session.expiresAt <= new Date()) {
        if (session) {
          await prisma.journalSession.delete({ where: { id: session.id } }).catch(() => undefined);
        }
        clearCookie(res, config.secureCookie);
        res.status(401).json({
          success: false,
          message: 'Your session has expired. Please sign in again.',
        });
        return;
      }

      const user = await prisma.journalUser.findUnique({ where: { id: session.userId } });
      if (!user) {
        await prisma.journalSession.deleteMany({ where: { id: session.id } });
        clearCookie(res, config.secureCookie);
        res.status(401).json({ success: false, message: 'Please sign in again.' });
        return;
      }
      req.journalSessionId = session.id;
      req.journalUserId = user.id;
      req.journalUsername = user.username;
      next();
    } catch (error) {
      next(error);
    }
  };

  router.post(
    '/auth/login',
    loginLimiter,
    express.json({ limit: '4kb' }),
    async (req, res, next) => {
      try {
        const parsed = loginSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ success: false, message: 'Enter your username and password.' });
          return;
        }

        // Always perform the expensive password check, even when the username is incorrect.
        const user = await prisma.journalUser.findUnique({
          where: { username: parsed.data.username },
        });
        const passwordMatches = await checkPassword(
          parsed.data.password,
          user?.passwordHash ?? config.passwordHash,
        );
        if (!user || !passwordMatches) {
          res.status(401).json({
            success: false,
            message: 'The username or password is incorrect.',
          });
          return;
        }

        const token = randomBytes(32).toString('base64url');
        await prisma.journalSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
        await prisma.journalSession.create({
          data: {
            tokenHash: digest(token, config.sessionSecret),
            userId: user.id,
            expiresAt: new Date(Date.now() + SESSION_MS),
          },
        });
        setCookie(res, token, config.secureCookie);
        res.json({ success: true, username: user.username });
      } catch (error) {
        next(error);
      }
    },
  );

  router.post('/auth/logout', requireSession, async (req: AuthRequest, res, next) => {
    try {
      if (req.journalSessionId) {
        await prisma.journalSession.deleteMany({ where: { id: req.journalSessionId } });
      }
      clearCookie(res, config.secureCookie);
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  router.get('/auth/session', requireSession, (req: AuthRequest, res) => {
    res.json({ success: true, username: req.journalUsername });
  });

  // Every data route below this point requires an authenticated server-side session.
  router.use(requireSession);

  router.get('/entries', async (req, res, next) => {
    try {
      const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
      const category =
        typeof req.query.category === 'string' ? req.query.category.slice(0, 64) : '';
      const where = {
        userId: (req as AuthRequest).journalUserId!,
        ...(category ? { category } : {}),
        ...(query
          ? {
              OR: [
                { title: { contains: query, mode: 'insensitive' as const } },
                { content: { contains: query, mode: 'insensitive' as const } },
              ],
            }
          : {}),
      };
      const entries = await prisma.journalEntry.findMany({
        where,
        orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
        take: 200,
      });
      res.json({ success: true, entries });
    } catch (error) {
      next(error);
    }
  });

  router.post('/entries', express.json({ limit: '60kb' }), async (req, res, next) => {
    try {
      const parsed = entrySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: 'Check the title, category and entry content.',
        });
        return;
      }
      const entry = await prisma.journalEntry.create({
        data: {
          ...parsed.data,
          userId: (req as AuthRequest).journalUserId!,
          entryDate: parsed.data.entryDate ? new Date(parsed.data.entryDate) : new Date(),
        },
      });
      res.status(201).json({ success: true, entry });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/entries/:id', express.json({ limit: '60kb' }), async (req, res, next) => {
    try {
      const parsed = entrySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: 'Check the title, category and entry content.',
        });
        return;
      }
      const result = await prisma.journalEntry.updateMany({
        where: { id: req.params.id, userId: (req as AuthRequest).journalUserId! },
        data: {
          ...parsed.data,
          entryDate: parsed.data.entryDate ? new Date(parsed.data.entryDate) : undefined,
        },
      });
      if (!result.count) {
        res.status(404).json({ success: false, message: 'Entry not found.' });
        return;
      }
      const entry = await prisma.journalEntry.findFirst({
        where: { id: req.params.id, userId: (req as AuthRequest).journalUserId! },
      });
      res.json({ success: true, entry });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/entries/:id', async (req, res, next) => {
    try {
      const userId = (req as AuthRequest).journalUserId!;
      const deletedCount = await prisma.$transaction(async (tx) => {
        const entry = await tx.journalEntry.findFirst({
          where: { id: req.params.id, userId },
          select: { id: true },
        });
        if (!entry) return 0;

        // Remove shares first because the original entry is protected by a restrictive FK.
        // Saved-share rows cascade from each share; another user's own entries are untouched.
        await tx.journalShare.deleteMany({ where: { entryId: entry.id } });
        const result = await tx.journalEntry.deleteMany({ where: { id: entry.id, userId } });
        return result.count;
      });
      if (!deletedCount) {
        res.status(404).json({ success: false, message: 'Entry not found.' });
        return;
      }
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  router.get('/meta', async (req: AuthRequest, res, next) => {
    try {
      const [total, groups, latest] = await Promise.all([
        prisma.journalEntry.count({ where: { userId: req.journalUserId! } }),
        prisma.journalEntry.groupBy({
          by: ['category'],
          where: { userId: req.journalUserId! },
          _count: { _all: true },
        }),
        prisma.journalEntry.findFirst({
          where: { userId: req.journalUserId! },
          orderBy: { entryDate: 'desc' },
          select: { entryDate: true },
        }),
      ]);
      const shareTarget = await prisma.journalUser.findFirst({
        where: { id: { not: req.journalUserId! } },
        select: { username: true },
      });
      res.json({
        success: true,
        username: req.journalUsername,
        shareTarget: shareTarget?.username ?? null,
        total,
        categories: groups.map((group) => ({
          name: group.category,
          count: group._count._all,
        })),
        latest: latest?.entryDate ?? null,
        suggestedCategories: [
          'Daily Thoughts',
          'Personal Memories',
          'Life Experiences',
          'Goals & Dreams',
          'Inspirational Thoughts',
          'Important Letters',
          'Other',
        ],
      });
    } catch (error) {
      next(error);
    }
  });

  // A share row is the durable in-app notification for the recipient.
  router.post(
    '/entries/:id/share',
    express.json({ limit: '8kb' }),
    async (req: AuthRequest, res, next) => {
      try {
        const parsed = shareSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({
            success: false,
            message: 'The sharing note must be 500 characters or fewer.',
          });
          return;
        }

        const entryId = singleRouteParam(req.params.id);
        if (!entryId) {
          res.status(404).json({ success: false, message: 'Entry not found.' });
          return;
        }

        const senderId = req.journalUserId!;
        const entry = await prisma.journalEntry.findFirst({
          where: { id: entryId, userId: senderId },
          select: { id: true },
        });
        if (!entry) {
          res.status(404).json({ success: false, message: 'Entry not found.' });
          return;
        }

        const otherUsers = await prisma.journalUser.findMany({
          where: { id: { not: senderId } },
          select: { id: true },
          take: 2,
        });
        if (otherUsers.length !== 1) {
          res.status(409).json({
            success: false,
            message: 'Sharing requires exactly one other journal account.',
          });
          return;
        }

        const recipientId = otherUsers[0]!.id;
        const share = await prisma.journalShare.create({
          data: {
            entryId: entry.id,
            senderId,
            recipientId,
            senderNote: parsed.data.note || null,
          },
          select: {
            id: true,
            senderNote: true,
            sharedAt: true,
            readAt: true,
            revokedAt: true,
            entry: {
              select: {
                id: true,
                title: true,
                content: true,
                category: true,
                entryDate: true,
                createdAt: true,
                updatedAt: true,
              },
            },
            sender: { select: { username: true } },
            recipient: { select: { username: true } },
          },
        });
        res.status(201).json({ success: true, share });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get('/shares/received', async (req: AuthRequest, res, next) => {
    try {
      const unreadOnly = req.query.unread === 'true';
      const shares = await prisma.journalShare.findMany({
        where: {
          recipientId: req.journalUserId!,
          revokedAt: null,
          ...(unreadOnly ? { readAt: null } : {}),
        },
        orderBy: { sharedAt: 'desc' },
        take: 100,
        select: {
          id: true,
          senderNote: true,
          sharedAt: true,
          readAt: true,
          revokedAt: true,
          entry: {
            select: {
              id: true,
              title: true,
              content: true,
              category: true,
              entryDate: true,
              createdAt: true,
              updatedAt: true,
            },
          },
          sender: { select: { username: true } },
          recipient: { select: { username: true } },
        },
      });
      res.json({ success: true, shares });
    } catch (error) {
      next(error);
    }
  });

  router.get('/shares/sent', async (req: AuthRequest, res, next) => {
    try {
      const shares = await prisma.journalShare.findMany({
        where: { senderId: req.journalUserId! },
        orderBy: { sharedAt: 'desc' },
        take: 100,
        select: {
          id: true,
          senderNote: true,
          sharedAt: true,
          readAt: true,
          revokedAt: true,
          entry: {
            select: {
              id: true,
              title: true,
              content: true,
              category: true,
              entryDate: true,
              createdAt: true,
              updatedAt: true,
            },
          },
          sender: { select: { username: true } },
          recipient: { select: { username: true } },
        },
      });
      res.json({ success: true, shares });
    } catch (error) {
      next(error);
    }
  });

  router.get('/shares/saved', async (req: AuthRequest, res, next) => {
    try {
      const saved = await prisma.journalSavedShare.findMany({
        where: { userId: req.journalUserId! },
        orderBy: { savedAt: 'desc' },
        take: 100,
        include: {
          share: {
            select: {
              id: true,
              senderNote: true,
              sharedAt: true,
              readAt: true,
              revokedAt: true,
              entry: {
                select: {
                  id: true,
                  title: true,
                  content: true,
                  category: true,
                  entryDate: true,
                  createdAt: true,
                  updatedAt: true,
                },
              },
              sender: { select: { username: true } },
              recipient: { select: { username: true } },
            },
          },
        },
      });
      const shares = saved
        .filter((item) => !item.share.revokedAt)
        .map((item) => ({ ...item.share, savedAt: item.savedAt }));
      res.json({ success: true, shares });
    } catch (error) {
      next(error);
    }
  });

  router.post('/shares/:id/read', async (req: AuthRequest, res, next) => {
    try {
      const shareId = singleRouteParam(req.params.id);
      if (!shareId) {
        res.status(404).json({ success: false, message: 'Shared entry not found.' });
        return;
      }
      const result = await prisma.journalShare.updateMany({
        where: { id: shareId, recipientId: req.journalUserId!, revokedAt: null },
        data: { readAt: new Date() },
      });
      if (!result.count) {
        res.status(404).json({ success: false, message: 'Shared entry not found.' });
        return;
      }
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  router.post('/shares/:id/save', async (req: AuthRequest, res, next) => {
    try {
      const shareId = singleRouteParam(req.params.id);
      if (!shareId) {
        res.status(404).json({ success: false, message: 'Shared entry not found.' });
        return;
      }
      const share = await prisma.journalShare.findFirst({
        where: { id: shareId, recipientId: req.journalUserId!, revokedAt: null },
        select: { id: true },
      });
      if (!share) {
        res.status(404).json({ success: false, message: 'Shared entry not found.' });
        return;
      }
      await prisma.journalSavedShare.upsert({
        where: { shareId_userId: { shareId: share.id, userId: req.journalUserId! } },
        create: { shareId: share.id, userId: req.journalUserId! },
        update: {},
      });
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/shares/:id/save', async (req: AuthRequest, res, next) => {
    try {
      const shareId = singleRouteParam(req.params.id);
      if (!shareId) {
        res.status(404).json({ success: false, message: 'Shared entry not found.' });
        return;
      }
      await prisma.journalSavedShare.deleteMany({
        where: { shareId, userId: req.journalUserId! },
      });
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/shares/:id/received', async (req: AuthRequest, res, next) => {
    try {
      const shareId = singleRouteParam(req.params.id);
      if (!shareId) {
        res.status(404).json({ success: false, message: 'Shared entry not found.' });
        return;
      }
      const result = await prisma.journalShare.deleteMany({
        where: { id: shareId, recipientId: req.journalUserId! },
      });
      if (!result.count) {
        res.status(404).json({ success: false, message: 'Shared entry not found.' });
        return;
      }
      // Deleting this share also removes its saved-archive reference, not the original entry.
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/shares/:id', async (req: AuthRequest, res, next) => {
    try {
      const shareId = singleRouteParam(req.params.id);
      if (!shareId) {
        res.status(404).json({ success: false, message: 'Shared entry not found.' });
        return;
      }
      const result = await prisma.journalShare.updateMany({
        where: { id: shareId, senderId: req.journalUserId!, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (!result.count) {
        res.status(404).json({ success: false, message: 'Shared entry not found.' });
        return;
      }
      res.json({ success: true });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
