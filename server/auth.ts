import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { NextFunction, Request, Response } from 'express';
import type { Db } from './db.ts';
import { getUserMe } from './store.ts';
import { SESSION_DAYS } from '../shared/constants.ts';
import type { UserMe } from '../shared/types.ts';

const scrypt = promisify(scryptCallback);
const SESSION_COOKIE = 'x1m_session';
const KEY_LENGTH = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, saltHex, hashHex] = stored.split('$');
  if (algorithm !== 'scrypt' || !saltHex || !hashHex) return false;
  try {
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    const actual = (await scrypt(password, salt, expected.length)) as Buffer;
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const cookies: Record<string, string> = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  }
  return cookies;
}

export function createSession(db: Db, userId: string): { token: string; expiresAt: number; tokenHash: string } {
  const token = randomBytes(48).toString('base64url');
  const tokenHash = hashToken(token);
  const now = Date.now();
  const expiresAt = now + SESSION_DAYS * 86400000;
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  db.prepare('INSERT INTO sessions (id_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    tokenHash,
    userId,
    now,
    expiresAt,
  );
  return { token, expiresAt, tokenHash };
}

export function resolveSession(db: Db, token: string | undefined): { user: UserMe; tokenHash: string } | null {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = db
    .prepare('SELECT user_id, expires_at FROM sessions WHERE id_hash = ?')
    .get(tokenHash) as { user_id: string; expires_at: number } | undefined;
  if (!session) return null;
  if (session.expires_at <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(tokenHash);
    return null;
  }
  const user = getUserMe(db, session.user_id);
  if (!user) return null;
  return { user, tokenHash };
}

export function resolveRequestSession(db: Db, req: Request): { user: UserMe; tokenHash: string } | null {
  const cookies = parseCookies(req.headers.cookie);
  return resolveSession(db, cookies[SESSION_COOKIE]);
}

export function resolveSocketSession(db: Db, cookieHeader: string | undefined): { user: UserMe; tokenHash: string } | null {
  const cookies = parseCookies(cookieHeader);
  return resolveSession(db, cookies[SESSION_COOKIE]);
}

export function destroySessionByToken(db: Db, token: string | undefined): string | null {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const row = db.prepare('SELECT user_id FROM sessions WHERE id_hash = ?').get(tokenHash) as { user_id: string } | undefined;
  db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(tokenHash);
  return row?.user_id ?? null;
}

function sessionCookieOptions(secure: boolean, maxAge?: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    ...(maxAge !== undefined ? { maxAge } : {}),
  };
}

export function setSessionCookie(res: Response, token: string, secure: boolean): void {
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions(secure, SESSION_DAYS * 86400000));
}

export function readSessionCookie(req: Request): string | undefined {
  return parseCookies(req.headers.cookie)[SESSION_COOKIE];
}

export function clearSessionCookie(res: Response, secure: boolean): void {
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions(secure));
}

export type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => void;

export function createRequireAuth(db: Db): AuthMiddleware {
  return (req, res, next) => {
    const session = resolveRequestSession(db, req);
    if (!session) {
      res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: '请先登录' } });
      return;
    }
    res.locals.user = session.user;
    res.locals.tokenHash = session.tokenHash;
    next();
  };
}

export function getAuthUser(res: Response): UserMe {
  return res.locals.user as UserMe;
}

export function getAuthTokenHash(res: Response): string {
  return res.locals.tokenHash as string;
}
