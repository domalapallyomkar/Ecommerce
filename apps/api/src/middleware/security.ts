import { NextFunction, Request, Response } from 'express';
import { AuditOutcome } from '@prisma/client';
import { recordAuditLog } from '../lib/audit';

/**
 * Extracts and normalizes the client IP address from proxy headers or socket.
 */
export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const raw =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : Array.isArray(forwarded)
        ? forwarded[0].trim()
        : req.ip || req.socket.remoteAddress || 'unknown';

  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

/**
 * Normalizes mobile phone numbers to E.164-like compact form (+ and digits).
 */
export function normalizePhone(phone: string): string {
  const trimmed = phone.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  return hasPlus ? `+${digits}` : digits;
}

function stripControlChars(value: unknown): unknown {
  if (typeof value === 'string') {
    // Strip null bytes and non-printable control characters (keep \t, \n, \r)
    return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  }
  if (Array.isArray(value)) {
    return value.map(stripControlChars);
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') {
        continue; // Prototype pollution guard
      }
      clean[k] = stripControlChars(v);
    }
    return clean;
  }
  return value;
}

/**
 * Sanitizes incoming JSON bodies against null-byte injection and prototype pollution.
 */
export function sanitizeInput(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = stripControlChars(req.body);
  }
  next();
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

/**
 * In-memory sliding-window rate limiter to mitigate brute-force and DoS attacks.
 */
export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  name: string;
}) {
  const buckets = new Map<string, RateLimitBucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIp(req);
    const key = `${options.name}:${ip}`;
    const now = Date.now();
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    existing.count += 1;
    if (existing.count > options.max) {
      const retryAfterSec = Math.ceil((existing.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      void recordAuditLog({
        correlationId: req.correlationId ?? null,
        action: 'SECURITY.RATE_LIMIT_EXCEEDED',
        outcome: AuditOutcome.DENIED,
        targetType: 'Endpoint',
        targetId: req.originalUrl,
        metadata: { limiter: options.name, count: existing.count },
        ipAddress: ip,
        userAgent: req.get('user-agent') ?? null,
      });
      res.status(429).json({
        error: 'Too many requests. Please wait before trying again.',
        code: 'RATE_LIMITED',
      });
      return;
    }

    next();
  };
}

export const authRateLimiter = createRateLimiter({
  name: 'auth',
  windowMs: 15 * 60 * 1000,
  max: 30,
});

export const apiRateLimiter = createRateLimiter({
  name: 'api',
  windowMs: 60 * 1000,
  max: 300,
});
