import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AuditOutcome, UserRole, UserStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { auditFromRequest } from '../lib/audit';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  mustChangePassword: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      correlationId?: string;
    }
  }
}

const JWT_SECRET = process.env.JWT_SECRET || 'local-market-enterprise-dev-secret';

export function signAuthToken(userId: string, role: UserRole): string {
  return jwt.sign({ sub: userId, role }, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '12h',
  });
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET, {
      algorithms: ['HS256'],
    }) as { sub: string; role: UserRole };
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        role: true,
        status: true,
        mustChangePassword: true,
        deletedAt: true,
      },
    });

    if (!user || user.deletedAt || user.status !== UserStatus.ACTIVE) {
      res.status(401).json({ error: 'Account is inactive or unavailable' });
      return;
    }

    req.user = {
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      role: user.role,
      status: user.status,
      mustChangePassword: user.mustChangePassword,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requirePasswordChanged(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.user?.mustChangePassword) {
    res.status(403).json({
      error: 'Password change required before accessing this resource',
      code: 'MUST_CHANGE_PASSWORD',
    });
    return;
  }
  next();
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      void auditFromRequest(req, {
        action: 'RBAC.ACCESS_DENIED',
        outcome: AuditOutcome.DENIED,
        targetType: 'Route',
        targetId: req.originalUrl,
        metadata: { requiredRoles: allowedRoles, actualRole: req.user.role },
      });
      res.status(403).json({ error: 'Insufficient permissions for this action' });
      return;
    }
    next();
  };
}
