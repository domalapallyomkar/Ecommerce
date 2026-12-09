import { Request } from 'express';
import { AuditOutcome, Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { getClientIp } from '../middleware/security';

export interface AuditParams {
  correlationId?: string | null;
  actorId?: string | null;
  actorEmailSnapshot?: string | null;
  actorRoleSnapshot?: string | null;
  action: string;
  outcome?: AuditOutcome;
  targetType: string;
  targetId?: string | null;
  previousValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Records an immutable enterprise audit trail entry.
 * Accepts an optional transaction client so audit logs commit atomically with business writes.
 */
export async function recordAuditLog(
  params: AuditParams,
  tx: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      correlationId: params.correlationId ?? null,
      actorId: params.actorId ?? null,
      actorEmailSnapshot: params.actorEmailSnapshot ?? null,
      actorRoleSnapshot: params.actorRoleSnapshot ?? null,
      action: params.action,
      outcome: params.outcome ?? AuditOutcome.SUCCESS,
      targetType: params.targetType,
      targetId: params.targetId ?? null,
      previousValues: params.previousValues ? JSON.stringify(params.previousValues) : null,
      newValues: params.newValues ? JSON.stringify(params.newValues) : null,
      metadata: params.metadata ? JSON.stringify(params.metadata) : null,
      ipAddress: params.ipAddress ?? null,
      userAgent: params.userAgent ?? null,
    },
  });
}

/**
 * Convenience helper that extracts correlationId, actor snapshots, IP, and User-Agent from Express Request.
 */
export async function auditFromRequest(
  req: Request,
  params: Omit<AuditParams, 'correlationId' | 'ipAddress' | 'userAgent'>,
  tx: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<void> {
  await recordAuditLog(
    {
      ...params,
      correlationId: req.correlationId ?? null,
      actorId: params.actorId !== undefined ? params.actorId : req.user?.id ?? null,
      actorEmailSnapshot:
        params.actorEmailSnapshot !== undefined
          ? params.actorEmailSnapshot
          : req.user?.email ?? null,
      actorRoleSnapshot:
        params.actorRoleSnapshot !== undefined
          ? params.actorRoleSnapshot
          : req.user?.role ?? null,
      ipAddress: getClientIp(req),
      userAgent: req.get('user-agent') ?? null,
    },
    tx,
  );
}
