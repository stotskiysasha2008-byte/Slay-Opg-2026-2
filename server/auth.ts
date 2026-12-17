import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getSetting, setSetting } from './db';

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

interface PendingLinkCode {
  code: string;
  expiresAt: number;
}

let activeLinkCode: PendingLinkCode | null = null;

function hashPasswordScrypt(password: string, saltHex: string): Buffer {
  return crypto.scryptSync(password, saltHex, 64);
}

export function isEnvPasscodeConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
}

export function hasClaimedAdminPassword(): boolean {
  return getSetting('admin_password_hash', '').length > 0;
}

export function getAuthStatus(): {
  needsSetup: boolean;
  envManaged: boolean;
} {
  const envManaged = isEnvPasscodeConfigured();
  const needsSetup = !envManaged && !hasClaimedAdminPassword();
  return { needsSetup, envManaged };
}

export function claimFirstAdminPassword(password: string): boolean {
  if (isEnvPasscodeConfigured() || hasClaimedAdminPassword()) {
    return false;
  }
  const clean = password.trim();
  if (clean.length < 4) {
    return false;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = hashPasswordScrypt(clean, salt).toString('hex');
  setSetting('admin_password_hash', `${salt}:${derived}`);
  return true;
}

export function verifyAdminPassword(password: string): boolean {
  const clean = password.trim();
  if (!clean) return false;

  if (isEnvPasscodeConfigured()) {
    const expected = process.env.ADMIN_PASSCODE!.trim();
    const a = Buffer.from(clean, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  const stored = getSetting('admin_password_hash', '');
  if (!stored.includes(':')) return false;
  const [salt, hexHash] = stored.split(':');
  if (!salt || !hexHash) return false;
  const expectedBuf = Buffer.from(hexHash, 'hex');
  const actualBuf = hashPasswordScrypt(clean, salt);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function issueAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({ role: 'admin', exp: Date.now() + TOKEN_TTL_MS }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAdminToken(token: string): boolean {
  if (!token || !token.includes('.')) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!verifyAdminToken(token)) {
    res.status(401).json({ error: 'Требуется авторизация администратора.' });
    return;
  }
  next();
}

export function createTelegramAdminLinkCode(): { code: string; expiresInSec: number } {
  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  const expiresInSec = 600;
  activeLinkCode = {
    code,
    expiresAt: Date.now() + expiresInSec * 1000,
  };
  return { code, expiresInSec };
}

export function consumeTelegramAdminLinkCode(candidate: string): boolean {
  if (!activeLinkCode) return false;
  if (Date.now() > activeLinkCode.expiresAt) {
    activeLinkCode = null;
    return false;
  }
  const clean = candidate.trim().toUpperCase();
  const a = Buffer.from(clean, 'utf8');
  const b = Buffer.from(activeLinkCode.code, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }
  activeLinkCode = null;
  return true;
}
