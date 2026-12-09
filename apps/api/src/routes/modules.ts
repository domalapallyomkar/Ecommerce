import { Router } from 'express';
import { z } from 'zod';
import {
  AuditOutcome,
  SubstitutionStatus,
  TicketStatus,
  UserRole,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { auditFromRequest } from '../lib/audit';
import {
  requireAuth,
  requirePasswordChanged,
  requireRoles,
} from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { getClientIp } from '../middleware/security';

const router = Router();
router.use(requireAuth, requirePasswordChanged);

// ============================================================================
// M1: Customer Saved Addresses
// ============================================================================
router.get('/addresses', async (req, res, next) => {
  try {
    const addresses = await prisma.customerAddress.findMany({
      where: { userId: req.user!.id },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    res.json({ addresses });
  } catch (err) {
    next(err);
  }
});

router.post('/addresses', async (req, res, next) => {
  try {
    const data = z
      .object({
        label: z.string().min(1).max(40),
        line: z.string().min(3).max(250),
        pincode: z.string().max(15).optional().nullable(),
        latitude: z.number().min(-90).max(90).optional().nullable(),
        longitude: z.number().min(-180).max(180).optional().nullable(),
        isDefault: z.boolean().default(false),
      })
      .parse(req.body);

    const address = await prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.customerAddress.updateMany({
          where: { userId: req.user!.id },
          data: { isDefault: false },
        });
      }
      return tx.customerAddress.create({
        data: {
          userId: req.user!.id,
          label: data.label.trim(),
          line: data.line.trim(),
          pincode: data.pincode?.trim() || null,
          latitude: data.latitude ?? null,
          longitude: data.longitude ?? null,
          isDefault: data.isDefault,
          createdByIp: getClientIp(req),
        },
      });
    });

    res.status(201).json({ address });
  } catch (err) {
    next(err);
  }
});

router.delete('/addresses/:id', async (req, res, next) => {
  try {
    await prisma.customerAddress.deleteMany({
      where: { id: String(req.params.id), userId: req.user!.id },
    });
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// M6: Customer Wallet & Ledger
// ============================================================================
router.get('/wallet', async (req, res, next) => {
  try {
    const [user, transactions] = await Promise.all([
      prisma.user.findUnique({
        where: { id: req.user!.id },
        select: { walletBalanceCents: true },
      }),
      prisma.walletTransaction.findMany({
        where: { userId: req.user!.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);
    res.json({
      balanceCents: user?.walletBalanceCents ?? 0,
      transactions,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/wallet/topup', async (req, res, next) => {
  try {
    const { amountCents, reference } = z
      .object({
        amountCents: z.number().int().positive().max(10000000),
        reference: z.string().max(80).optional(),
      })
      .parse(req.body);

    const clientIp = getClientIp(req);
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: req.user!.id },
        data: { walletBalanceCents: { increment: amountCents } },
        select: { walletBalanceCents: true },
      });
      const entry = await tx.walletTransaction.create({
        data: {
          userId: req.user!.id,
          amountCents,
          kind: 'CREDIT',
          reference: reference?.trim() || `TOPUP-${Date.now().toString().slice(-6)}`,
          createdById: req.user!.id,
          createdByIp: clientIp,
        },
      });
      await auditFromRequest(
        req,
        {
          action: 'WALLET.CREDITED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'User',
          targetId: req.user!.id,
          newValues: { amountCents, balanceCents: user.walletBalanceCents },
        },
        tx,
      );
      return { balanceCents: user.walletBalanceCents, entry };
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// M9: In-App Notifications
// ============================================================================
router.get('/notifications', async (req, res, next) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
    const unreadCount = notifications.filter((n) => !n.isRead).length;
    res.json({ notifications, unreadCount });
  } catch (err) {
    next(err);
  }
});

router.patch('/notifications/:id/read', async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { id: String(req.params.id), userId: req.user!.id },
      data: { isRead: true },
    });
    res.json({ read: true });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// M12: Grocery Delivery Slots & Substitutions
// ============================================================================
router.get('/slots', async (_req, res, next) => {
  try {
    const slots = await prisma.deliverySlot.findMany({
      where: { isActive: true },
      orderBy: { startTime: 'asc' },
    });
    res.json({ slots });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/slots',
  requireRoles(UserRole.ADMIN, UserRole.VENDOR),
  async (req, res, next) => {
    try {
      const data = z
        .object({
          storeId: z.string().uuid().optional().nullable(),
          label: z.string().min(2).max(60),
          startTime: z.string().min(2).max(20),
          endTime: z.string().min(2).max(20),
          capacity: z.number().int().positive().default(20),
        })
        .parse(req.body);

      const slot = await prisma.deliverySlot.create({
        data: {
          storeId: data.storeId ?? null,
          label: data.label.trim(),
          startTime: data.startTime.trim(),
          endTime: data.endTime.trim(),
          capacity: data.capacity,
        },
      });
      res.status(201).json({ slot });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/orders/:orderId/substitutions',
  requireRoles(UserRole.VENDOR, UserRole.ADMIN),
  async (req, res, next) => {
    try {
      const data = z
        .object({
          originalProductName: z.string().min(2).max(120),
          proposedProductName: z.string().min(2).max(120),
          priceDiffCents: z.number().int().default(0),
        })
        .parse(req.body);

      const substitution = await prisma.substitutionRequest.create({
        data: {
          orderId: String(req.params.orderId),
          originalProductName: data.originalProductName.trim(),
          proposedProductName: data.proposedProductName.trim(),
          priceDiffCents: data.priceDiffCents,
        },
      });
      res.status(201).json({ substitution });
    } catch (err) {
      next(err);
    }
  },
);

router.patch('/substitutions/:id', async (req, res, next) => {
  try {
    const { status } = z
      .object({ status: z.enum(['APPROVED', 'REJECTED']) })
      .parse(req.body);

    const substitution = await prisma.substitutionRequest.update({
      where: { id: String(req.params.id) },
      data: {
        status:
          status === 'APPROVED'
            ? SubstitutionStatus.APPROVED
            : SubstitutionStatus.REJECTED,
      },
    });
    res.json({ substitution });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// M14: Product Batches (FEFO) & Stock Movement Ledger
// ============================================================================
router.get(
  '/products/:productId/batches',
  requireRoles(UserRole.VENDOR, UserRole.ADMIN),
  async (req, res, next) => {
    try {
      const batches = await prisma.productBatch.findMany({
        where: { productId: String(req.params.productId) },
        orderBy: { bestBefore: 'asc' },
      });
      res.json({ batches });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/products/:productId/batches',
  requireRoles(UserRole.VENDOR, UserRole.ADMIN),
  async (req, res, next) => {
    try {
      const data = z
        .object({
          batchCode: z.string().min(2).max(40),
          quantity: z.number().int().positive(),
          bestBefore: z.string(),
        })
        .parse(req.body);

      const batch = await prisma.productBatch.create({
        data: {
          productId: String(req.params.productId),
          batchCode: data.batchCode.trim().toUpperCase(),
          quantity: data.quantity,
          bestBefore: new Date(data.bestBefore),
        },
      });
      res.status(201).json({ batch });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/stock-movements',
  requireRoles(UserRole.VENDOR, UserRole.ADMIN),
  async (_req, res, next) => {
    try {
      const movements = await prisma.stockMovement.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { product: { select: { name: true, sku: true } } },
      });
      res.json({ movements });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================================
// M18: Customer Support Tickets & SLA Tracking
// ============================================================================
router.get('/tickets', async (req, res, next) => {
  try {
    const isAgent =
      req.user!.role === UserRole.ADMIN || req.user!.role === UserRole.SUPPORT;
    const tickets = await prisma.supportTicket.findMany({
      where: isAgent ? undefined : { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { fullName: true, email: true, role: true } },
        order: { select: { orderNumber: true } },
        messages: { orderBy: { createdAt: 'asc' } },
      },
    });
    res.json({ tickets });
  } catch (err) {
    next(err);
  }
});

router.post('/tickets', async (req, res, next) => {
  try {
    const data = z
      .object({
        orderId: z.string().uuid().optional().nullable(),
        subject: z.string().min(3).max(150),
        category: z.string().max(40).default('ORDER_ISSUE'),
        message: z.string().min(3).max(1000),
      })
      .parse(req.body);

    const now = Date.now();
    const ackDueAt = new Date(now + 48 * 60 * 60 * 1000); // 48-hour SLA
    const resolveDueAt = new Date(now + 30 * 24 * 60 * 60 * 1000); // 30-day SLA
    const ticketNumber = `TKT-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;

    const ticket = await prisma.supportTicket.create({
      data: {
        ticketNumber,
        userId: req.user!.id,
        orderId: data.orderId ?? null,
        subject: data.subject.trim(),
        category: data.category.trim(),
        ackDueAt,
        resolveDueAt,
        createdByIp: getClientIp(req),
        messages: {
          create: {
            senderId: req.user!.id,
            message: data.message.trim(),
          },
        },
      },
      include: {
        messages: true,
      },
    });

    await auditFromRequest(req, {
      action: 'SUPPORT.TICKET_CREATED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'SupportTicket',
      targetId: ticket.id,
      newValues: { ticketNumber: ticket.ticketNumber, subject: ticket.subject },
    });

    res.status(201).json({ ticket });
  } catch (err) {
    next(err);
  }
});

router.post('/tickets/:id/messages', async (req, res, next) => {
  try {
    const { message } = z.object({ message: z.string().min(1).max(1000) }).parse(req.body);
    const ticketId = String(req.params.id);
    const ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new AppError(404, 'Ticket not found');

    const isAgent =
      req.user!.role === UserRole.ADMIN || req.user!.role === UserRole.SUPPORT;
    if (!isAgent && ticket.userId !== req.user!.id) {
      throw new AppError(403, 'Unauthorized');
    }

    const msg = await prisma.ticketMessage.create({
      data: {
        ticketId,
        senderId: req.user!.id,
        message: message.trim(),
      },
    });
    res.status(201).json({ message: msg });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/tickets/:id/status',
  requireRoles(UserRole.SUPPORT, UserRole.ADMIN),
  async (req, res, next) => {
    try {
      const { status } = z.object({ status: z.nativeEnum(TicketStatus) }).parse(req.body);
      const ticket = await prisma.supportTicket.update({
        where: { id: String(req.params.id) },
        data: { status, assignedToId: req.user!.id },
      });
      await auditFromRequest(req, {
        action: 'SUPPORT.TICKET_STATUS_UPDATED',
        outcome: AuditOutcome.SUCCESS,
        targetType: 'SupportTicket',
        targetId: ticket.id,
        newValues: { status: ticket.status },
      });
      res.json({ ticket });
    } catch (err) {
      next(err);
    }
  },
);

// ============================================================================
// M20: Promotional Banners
// ============================================================================
router.get('/banners', async (_req, res, next) => {
  try {
    const banners = await prisma.banner.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    res.json({ banners });
  } catch (err) {
    next(err);
  }
});

router.post('/banners', requireRoles(UserRole.ADMIN), async (req, res, next) => {
  try {
    const data = z
      .object({
        title: z.string().min(2).max(120),
        subtitle: z.string().max(200).optional().nullable(),
        ctaText: z.string().max(40).optional().nullable(),
        targetUrl: z.string().max(200).optional().nullable(),
      })
      .parse(req.body);

    const banner = await prisma.banner.create({
      data: {
        title: data.title.trim(),
        subtitle: data.subtitle?.trim() || null,
        ctaText: data.ctaText?.trim() || null,
        targetUrl: data.targetUrl?.trim() || null,
      },
    });
    res.status(201).json({ banner });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Referral Bonus Program (Wallet Credit for Referrer & Referee)
// ============================================================================
const REFERRAL_BONUS_CENTS = 500;

router.get('/referral', async (req, res, next) => {
  try {
    let me = await prisma.user.findUniqueOrThrow({
      where: { id: req.user!.id },
      select: { id: true, referralCode: true, referredById: true },
    });

    if (!me.referralCode) {
      const code = `KAIMO-${me.id.slice(0, 6).toUpperCase()}`;
      me = await prisma.user.update({
        where: { id: me.id },
        data: { referralCode: code },
        select: { id: true, referralCode: true, referredById: true },
      });
    }

    const referralCount = await prisma.user.count({
      where: { referredById: me.id },
    });

    res.json({
      referralCode: me.referralCode,
      alreadyReferred: Boolean(me.referredById),
      referralCount,
      bonusPerReferralCents: REFERRAL_BONUS_CENTS,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/referral/apply', async (req, res, next) => {
  try {
    const { code } = z.object({ code: z.string().min(4).max(30) }).parse(req.body);
    const upper = code.trim().toUpperCase();

    const result = await prisma.$transaction(async (tx) => {
      const me = await tx.user.findUniqueOrThrow({ where: { id: req.user!.id } });
      if (me.referredById) {
        throw new AppError(400, 'Referral bonus already claimed on this account');
      }

      const referrer = await tx.user.findUnique({ where: { referralCode: upper } });
      if (!referrer) {
        throw new AppError(404, 'Referral code not found');
      }
      if (referrer.id === me.id) {
        throw new AppError(400, 'You cannot apply your own referral code');
      }

      const updatedMe = await tx.user.update({
        where: { id: me.id },
        data: {
          referredById: referrer.id,
          walletBalanceCents: { increment: REFERRAL_BONUS_CENTS },
        },
      });
      const updatedReferrer = await tx.user.update({
        where: { id: referrer.id },
        data: {
          walletBalanceCents: { increment: REFERRAL_BONUS_CENTS },
        },
      });

      const clientIp = getClientIp(req);
      await tx.walletTransaction.createMany({
        data: [
          {
            userId: me.id,
            kind: 'REFERRAL_BONUS',
            amountCents: REFERRAL_BONUS_CENTS,
            reference: `Welcome referral bonus (${upper})`,
            createdById: me.id,
            createdByIp: clientIp,
          },
          {
            userId: referrer.id,
            kind: 'REFERRAL_BONUS',
            amountCents: REFERRAL_BONUS_CENTS,
            reference: `Referral reward for inviting ${me.fullName}`,
            createdById: me.id,
            createdByIp: clientIp,
          },
        ],
      });

      return { balanceCents: updatedMe.walletBalanceCents, bonusCents: REFERRAL_BONUS_CENTS };
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
