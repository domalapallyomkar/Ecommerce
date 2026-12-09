import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  AuthProvider,
  AuditOutcome,
  DiscountType,
  KycStatus,
  PaymentMethod,
  SettlementStatus,
  UserRole,
  UserStatus,
  VendorDeliveryMode,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { getPlatformConfig } from '../lib/config';
import { auditFromRequest } from '../lib/audit';
import { getClientIp, normalizePhone } from '../middleware/security';
import {
  requireAuth,
  requirePasswordChanged,
  requireRoles,
} from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

const router = Router();

router.use(requireAuth, requirePasswordChanged, requireRoles(UserRole.ADMIN));

const slugify = (input: string) =>
  input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

const provisionUserSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(100),
  phone: z.string().max(30).optional().nullable(),
  role: z.nativeEnum(UserRole),
  department: z.string().max(80).optional().nullable(),
  temporaryPassword: z.string().min(8, 'Temporary password must be at least 8 characters'),
  mustChangePassword: z.boolean().optional().default(true),
  storeName: z.string().min(2).max(100).optional(),
  vendorCategory: z.string().min(2).max(60).optional(),
  stallNumber: z.string().max(30).optional(),
});

const updateUserSchema = z.object({
  fullName: z.string().min(2).max(100).optional(),
  phone: z.string().max(30).optional().nullable(),
  role: z.nativeEnum(UserRole).optional(),
  status: z.nativeEnum(UserStatus).optional(),
  department: z.string().max(80).optional().nullable(),
  resetPassword: z.string().min(8).optional(),
});

const createStoreSchema = z.object({
  name: z.string().min(2).max(100),
  vendorCategory: z.string().min(2).max(60),
  deliveryMode: z.nativeEnum(VendorDeliveryMode).optional(),
  deliveryRadiusKm: z.number().min(0.5).max(200).optional(),
  commissionRateBps: z.number().int().min(0).max(5000).optional(),
  monthlyFeeCents: z.number().int().min(0).optional(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  description: z.string().max(400).optional().nullable(),
  stallNumber: z.string().max(30).optional().nullable(),
  contactPhone: z.string().max(30).optional().nullable(),
  ownerId: z.string().uuid(),
});

const updateStoreSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  vendorCategory: z.string().min(2).max(60).optional(),
  deliveryMode: z.nativeEnum(VendorDeliveryMode).optional(),
  deliveryRadiusKm: z.number().min(0.5).max(200).optional(),
  commissionRateBps: z.number().int().min(0).max(5000).optional(),
  monthlyFeeCents: z.number().int().min(0).optional(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  description: z.string().max(400).optional().nullable(),
  stallNumber: z.string().max(30).optional().nullable(),
  contactPhone: z.string().max(30).optional().nullable(),
  ownerId: z.string().uuid().optional(),
  isActive: z.boolean().optional(),
});

const createZoneSchema = z.object({
  name: z.string().min(2).max(80),
  postalCodes: z.string().min(2).max(200),
  feeCents: z.number().int().min(0),
  pickupAvailable: z.boolean().default(true),
});

const updateZoneSchema = createZoneSchema.partial().extend({
  isActive: z.boolean().optional(),
});

router.get('/overview', async (_req, res, next) => {
  try {
    const [
      usersByRole,
      activeStores,
      totalProducts,
      allActiveProducts,
      ordersAgg,
      recentOrders,
      recentAuditLogs,
    ] = await Promise.all([
      prisma.user.groupBy({
        by: ['role'],
        where: { deletedAt: null },
        _count: { _all: true },
      }),
      prisma.vendorStore.count({ where: { deletedAt: null, isActive: true } }),
      prisma.product.count({ where: { deletedAt: null, isActive: true } }),
      prisma.product.findMany({
        where: { deletedAt: null, isActive: true, trackInventory: true },
        select: { stockQty: true, lowStockThreshold: true },
      }),
      prisma.order.aggregate({
        _count: { _all: true },
        _sum: { totalCents: true },
      }),
      prisma.order.findMany({
        take: 6,
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { fullName: true, email: true } },
        },
      }),
      prisma.auditLog.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        include: {
          actor: { select: { fullName: true, email: true, role: true } },
        },
      }),
    ]);

    const lowStockCount = allActiveProducts.filter(
      (p) => p.stockQty <= p.lowStockThreshold,
    ).length;

    res.json({
      metrics: {
        usersByRole: usersByRole.reduce<Record<string, number>>((acc, item) => {
          acc[item.role] = item._count._all;
          return acc;
        }, {}),
        activeStores,
        totalProducts,
        lowStockCount,
        totalOrders: ordersAgg._count._all,
        grossRevenueCents: ordersAgg._sum.totalCents ?? 0,
      },
      recentOrders,
      recentAuditLogs,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/users', async (req, res, next) => {
  try {
    const roleFilter = req.query.role as UserRole | undefined;
    const search = (req.query.search as string | undefined)?.trim();

    const users = await prisma.user.findMany({
      where: {
        deletedAt: null,
        ...(roleFilter ? { role: roleFilter } : {}),
        ...(search
          ? {
              OR: [
                { fullName: { contains: search } },
                { email: { contains: search } },
                { department: { contains: search } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        status: true,
        mustChangePassword: true,
        department: true,
        createdAt: true,
        createdBy: { select: { id: true, fullName: true, email: true } },
        ownedStores: {
          where: { deletedAt: null },
          select: { id: true, name: true, stallNumber: true, isActive: true },
        },
        _count: { select: { orders: true } },
      },
    });

    res.json({ users });
  } catch (err) {
    next(err);
  }
});

router.post('/users', async (req, res, next) => {
  try {
    const data = provisionUserSchema.parse(req.body);
    const normalizedEmail = data.email.trim().toLowerCase();
    const normalizedPhone = data.phone?.trim() ? normalizePhone(data.phone) : null;
    const passwordHash = await bcrypt.hash(data.temporaryPassword, 10);
    const clientIp = getClientIp(req);
    const cfg = await getPlatformConfig();

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          fullName: data.fullName.trim(),
          phone: normalizedPhone,
          authProvider: AuthProvider.ADMIN_PROVISIONED,
          passwordHash,
          role: data.role,
          status: UserStatus.ACTIVE,
          emailVerified: Boolean(normalizedEmail),
          phoneVerified: Boolean(normalizedPhone),
          mustChangePassword: data.mustChangePassword,
          department: data.department ?? null,
          createdById: req.user!.id,
          createdByIp: clientIp,
          updatedById: req.user!.id,
          updatedByIp: clientIp,
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          role: true,
          status: true,
          mustChangePassword: true,
          department: true,
          createdAt: true,
        },
      });

      let store = null;
      if (data.role === UserRole.VENDOR && data.storeName) {
        const baseSlug = slugify(data.storeName);
        const existingSlug = await tx.vendorStore.findUnique({ where: { slug: baseSlug } });
        const slug = existingSlug ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

        store = await tx.vendorStore.create({
          data: {
            name: data.storeName.trim(),
            slug,
            vendorCategory: data.vendorCategory?.trim() || 'General',
            deliveryRadiusKm: cfg.defaultDeliveryRadiusKm,
            commissionRateBps: cfg.defaultCommissionBps,
            monthlyFeeCents: cfg.defaultMonthlyFeeCents,
            stallNumber: data.stallNumber ?? null,
            contactPhone: normalizedPhone,
            ownerId: user.id,
            createdById: req.user!.id,
            createdByIp: clientIp,
            updatedById: req.user!.id,
            updatedByIp: clientIp,
          },
        });
      }

      await auditFromRequest(
        req,
        {
          action: 'USER.PROVISIONED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'User',
          targetId: user.id,
          newValues: {
            email: user.email,
            fullName: user.fullName,
            role: user.role,
            status: user.status,
            mustChangePassword: user.mustChangePassword,
          },
          metadata: store ? { storeId: store.id, storeName: store.name } : null,
        },
        tx,
      );

      return { user, store };
    });

    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.patch('/users/:id', async (req, res, next) => {
  try {
    const id = req.params.id;
    const data = updateUserSchema.parse(req.body);

    if (id === req.user!.id && data.status && data.status !== UserStatus.ACTIVE) {
      throw new AppError(400, 'You cannot suspend or disable your own admin account');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { id },
        select: {
          id: true,
          fullName: true,
          phone: true,
          role: true,
          status: true,
          department: true,
          mustChangePassword: true,
          deletedAt: true,
        },
      });
      if (!existing || existing.deletedAt) {
        throw new AppError(404, 'User not found');
      }

      const updateData: Record<string, unknown> = {
        updatedById: req.user!.id,
        updatedByIp: getClientIp(req),
        version: { increment: 1 },
      };
      if (data.fullName !== undefined) updateData.fullName = data.fullName.trim();
      if (data.phone !== undefined) updateData.phone = data.phone;
      if (data.role !== undefined) updateData.role = data.role;
      if (data.status !== undefined) updateData.status = data.status;
      if (data.department !== undefined) updateData.department = data.department;
      if (data.resetPassword) {
        updateData.passwordHash = await bcrypt.hash(data.resetPassword, 10);
        updateData.mustChangePassword = true;
      }

      const user = await tx.user.update({
        where: { id },
        data: updateData,
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          role: true,
          status: true,
          mustChangePassword: true,
          department: true,
        },
      });

      await auditFromRequest(
        req,
        {
          action: data.resetPassword ? 'USER.PASSWORD_RESET' : 'USER.UPDATED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'User',
          targetId: user.id,
          previousValues: {
            fullName: existing.fullName,
            role: existing.role,
            status: existing.status,
            department: existing.department,
            mustChangePassword: existing.mustChangePassword,
          },
          newValues: {
            fullName: user.fullName,
            role: user.role,
            status: user.status,
            department: user.department,
            mustChangePassword: user.mustChangePassword,
          },
        },
        tx,
      );

      return user;
    });

    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/stores', async (_req, res, next) => {
  try {
    const stores = await prisma.vendorStore.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: {
        owner: { select: { id: true, fullName: true, email: true, status: true } },
        _count: { select: { products: true, vendorOrders: true } },
      },
    });
    res.json({ stores });
  } catch (err) {
    next(err);
  }
});

router.post('/stores', async (req, res, next) => {
  try {
    const data = createStoreSchema.parse(req.body);
    const owner = await prisma.user.findUnique({ where: { id: data.ownerId } });
    if (!owner || owner.deletedAt) {
      throw new AppError(404, 'Selected store owner was not found');
    }

    const baseSlug = slugify(data.name);
    const existingSlug = await prisma.vendorStore.findUnique({ where: { slug: baseSlug } });
    const slug = existingSlug ? `${baseSlug}-${Date.now().toString().slice(-4)}` : baseSlug;

    const clientIp = getClientIp(req);
    const cfg = await getPlatformConfig();
    const store = await prisma.$transaction(async (tx) => {
      const created = await tx.vendorStore.create({
        data: {
          name: data.name.trim(),
          slug,
          vendorCategory: data.vendorCategory.trim(),
          deliveryMode: data.deliveryMode ?? VendorDeliveryMode.BOTH,
          deliveryRadiusKm: data.deliveryRadiusKm ?? cfg.defaultDeliveryRadiusKm,
          commissionRateBps: data.commissionRateBps ?? cfg.defaultCommissionBps,
          monthlyFeeCents: data.monthlyFeeCents ?? cfg.defaultMonthlyFeeCents,
          latitude: data.latitude ?? null,
          longitude: data.longitude ?? null,
          description: data.description ?? null,
          stallNumber: data.stallNumber ?? null,
          contactPhone: data.contactPhone ?? null,
          ownerId: data.ownerId,
          createdById: req.user!.id,
          createdByIp: clientIp,
          updatedById: req.user!.id,
          updatedByIp: clientIp,
        },
        include: {
          owner: { select: { id: true, fullName: true, email: true } },
        },
      });

      await auditFromRequest(
        req,
        {
          action: 'STORE.CREATED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'VendorStore',
          targetId: created.id,
          newValues: {
            name: created.name,
            stallNumber: created.stallNumber,
            ownerId: created.ownerId,
          },
        },
        tx,
      );

      return created;
    });

    res.status(201).json({ store });
  } catch (err) {
    next(err);
  }
});

router.patch('/stores/:id', async (req, res, next) => {
  try {
    const data = updateStoreSchema.parse(req.body);
    const store = await prisma.$transaction(async (tx) => {
      const existing = await tx.vendorStore.findUnique({ where: { id: req.params.id } });
      if (!existing || existing.deletedAt) {
        throw new AppError(404, 'Vendor store not found');
      }

      const updated = await tx.vendorStore.update({
        where: { id: req.params.id },
        data: {
          ...data,
          updatedById: req.user!.id,
          updatedByIp: getClientIp(req),
          version: { increment: 1 },
        },
        include: {
          owner: { select: { id: true, fullName: true, email: true } },
        },
      });

      await auditFromRequest(
        req,
        {
          action: 'STORE.UPDATED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'VendorStore',
          targetId: updated.id,
          previousValues: {
            name: existing.name,
            stallNumber: existing.stallNumber,
            ownerId: existing.ownerId,
            isActive: existing.isActive,
          },
          newValues: {
            name: updated.name,
            stallNumber: updated.stallNumber,
            ownerId: updated.ownerId,
            isActive: updated.isActive,
          },
        },
        tx,
      );

      return updated;
    });
    res.json({ store });
  } catch (err) {
    next(err);
  }
});

router.patch('/stores/:id/kyc', async (req, res, next) => {
  try {
    const data = z
      .object({
        kycStatus: z.nativeEnum(KycStatus),
        kycNotes: z.string().max(300).optional().nullable(),
      })
      .parse(req.body);

    const store = await prisma.vendorStore.update({
      where: { id: String(req.params.id) },
      data: {
        kycStatus: data.kycStatus,
        kycNotes: data.kycNotes?.trim() || null,
        kycVerifiedAt: data.kycStatus === KycStatus.VERIFIED ? new Date() : null,
        kycVerifiedById: data.kycStatus === KycStatus.VERIFIED ? req.user!.id : null,
        updatedById: req.user!.id,
        updatedByIp: getClientIp(req),
        version: { increment: 1 },
      },
      include: {
        owner: { select: { id: true, fullName: true, email: true } },
      },
    });

    await auditFromRequest(req, {
      action: 'STORE.KYC_UPDATED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'VendorStore',
      targetId: store.id,
      newValues: { kycStatus: store.kycStatus, kycNotes: store.kycNotes },
    });

    res.json({ store });
  } catch (err) {
    next(err);
  }
});

router.post('/categories', async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(60),
      description: z.string().max(200).optional(),
      sortOrder: z.number().int().optional().default(0),
    });
    const data = schema.parse(req.body);
    const clientIp = getClientIp(req);
    const category = await prisma.$transaction(async (tx) => {
      const created = await tx.category.create({
        data: {
          name: data.name.trim(),
          slug: slugify(data.name),
          description: data.description ?? null,
          sortOrder: data.sortOrder,
          createdById: req.user!.id,
          createdByIp: clientIp,
          updatedById: req.user!.id,
          updatedByIp: clientIp,
        },
      });
      await auditFromRequest(
        req,
        {
          action: 'CATEGORY.CREATED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'Category',
          targetId: created.id,
          newValues: { name: created.name, slug: created.slug },
        },
        tx,
      );
      return created;
    });
    res.status(201).json({ category });
  } catch (err) {
    next(err);
  }
});

router.post('/zones', async (req, res, next) => {
  try {
    const data = createZoneSchema.parse(req.body);
    const clientIp = getClientIp(req);
    const zone = await prisma.$transaction(async (tx) => {
      const created = await tx.deliveryZone.create({
        data: {
          ...data,
          createdById: req.user!.id,
          createdByIp: clientIp,
          updatedById: req.user!.id,
          updatedByIp: clientIp,
        },
      });
      await auditFromRequest(
        req,
        {
          action: 'DELIVERY_ZONE.CREATED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'DeliveryZone',
          targetId: created.id,
          newValues: { name: created.name, feeCents: created.feeCents },
        },
        tx,
      );
      return created;
    });
    res.status(201).json({ zone });
  } catch (err) {
    next(err);
  }
});

router.patch('/zones/:id', async (req, res, next) => {
  try {
    const data = updateZoneSchema.parse(req.body);
    const zone = await prisma.$transaction(async (tx) => {
      const existing = await tx.deliveryZone.findUnique({ where: { id: req.params.id } });
      if (!existing) throw new AppError(404, 'Delivery zone not found');
      const updated = await tx.deliveryZone.update({
        where: { id: req.params.id },
        data: {
          ...data,
          updatedById: req.user!.id,
          updatedByIp: getClientIp(req),
          version: { increment: 1 },
        },
      });
      await auditFromRequest(
        req,
        {
          action: 'DELIVERY_ZONE.UPDATED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'DeliveryZone',
          targetId: updated.id,
          previousValues: { feeCents: existing.feeCents, isActive: existing.isActive },
          newValues: { feeCents: updated.feeCents, isActive: updated.isActive },
        },
        tx,
      );
      return updated;
    });
    res.json({ zone });
  } catch (err) {
    next(err);
  }
});

router.get('/reports', async (_req, res, next) => {
  try {
    const [orders, vendorOrders, orderItems, lowStockProducts] = await Promise.all([
      prisma.order.findMany({
        orderBy: { createdAt: 'desc' },
        include: {
          customer: { select: { fullName: true, email: true, phone: true } },
          payments: { select: { gateway: true, status: true, gatewayPaymentId: true } },
        },
      }),
      prisma.vendorOrder.findMany({
        include: {
          store: { select: { id: true, name: true, vendorCategory: true } },
        },
      }),
      prisma.orderItem.findMany({
        select: {
          productId: true,
          skuSnapshot: true,
          productNameSnapshot: true,
          quantity: true,
          lineTotalCents: true,
        },
      }),
      prisma.product.findMany({
        where: { deletedAt: null, isActive: true, trackInventory: true },
        include: { store: { select: { name: true } } },
        orderBy: { stockQty: 'asc' },
      }),
    ]);

    // 7-day revenue series
    const dayMap = new Map<string, { date: string; revenueCents: number; orderCount: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      dayMap.set(key, { date: key, revenueCents: 0, orderCount: 0 });
    }
    for (const o of orders) {
      if (o.status === 'CANCELLED') continue;
      const key = o.createdAt.toISOString().slice(0, 10);
      const bucket = dayMap.get(key);
      if (bucket) {
        bucket.revenueCents += o.totalCents;
        bucket.orderCount += 1;
      }
    }

    // Revenue by store
    const storeMap = new Map<
      string,
      { storeId: string; storeName: string; vendorCategory: string; revenueCents: number; orderCount: number }
    >();
    for (const vo of vendorOrders) {
      if (vo.status === 'CANCELLED') continue;
      const entry = storeMap.get(vo.storeId) ?? {
        storeId: vo.storeId,
        storeName: vo.store.name,
        vendorCategory: vo.store.vendorCategory,
        revenueCents: 0,
        orderCount: 0,
      };
      entry.revenueCents += vo.subtotalCents;
      entry.orderCount += 1;
      storeMap.set(vo.storeId, entry);
    }

    // Breakdown by payment method & fulfillment type
    const paymentBreakdown = new Map<string, { method: string; count: number; totalCents: number }>();
    const fulfillmentBreakdown = new Map<string, { type: string; count: number; totalCents: number }>();
    for (const o of orders) {
      if (o.status === 'CANCELLED') continue;
      const pm = paymentBreakdown.get(o.paymentMethod) ?? {
        method: o.paymentMethod,
        count: 0,
        totalCents: 0,
      };
      pm.count += 1;
      pm.totalCents += o.totalCents;
      paymentBreakdown.set(o.paymentMethod, pm);

      const ft = fulfillmentBreakdown.get(o.fulfillmentType) ?? {
        type: o.fulfillmentType,
        count: 0,
        totalCents: 0,
      };
      ft.count += 1;
      ft.totalCents += o.totalCents;
      fulfillmentBreakdown.set(o.fulfillmentType, ft);
    }

    // Top products
    const prodMap = new Map<
      string,
      { productId: string; sku: string; name: string; unitsSold: number; revenueCents: number }
    >();
    for (const item of orderItems) {
      const entry = prodMap.get(item.productId) ?? {
        productId: item.productId,
        sku: item.skuSnapshot,
        name: item.productNameSnapshot,
        unitsSold: 0,
        revenueCents: 0,
      };
      entry.unitsSold += item.quantity;
      entry.revenueCents += item.lineTotalCents;
      prodMap.set(item.productId, entry);
    }

    res.json({
      dailyRevenue: Array.from(dayMap.values()),
      revenueByStore: Array.from(storeMap.values()).sort(
        (a, b) => b.revenueCents - a.revenueCents,
      ),
      ordersByPaymentMethod: Array.from(paymentBreakdown.values()),
      ordersByFulfillment: Array.from(fulfillmentBreakdown.values()),
      topProducts: Array.from(prodMap.values())
        .sort((a, b) => b.revenueCents - a.revenueCents)
        .slice(0, 6),
      lowStockProducts: lowStockProducts.filter((p) => p.stockQty <= p.lowStockThreshold),
      detailedOrders: orders.slice(0, 100),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/delivery-partners', async (_req, res, next) => {
  try {
    const partners = await prisma.user.findMany({
      where: { role: UserRole.DELIVERY_PARTNER, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        status: true,
        createdAt: true,
        deliveryProfile: true,
        _count: { select: { deliveries: true } },
      },
    });
    res.json({ partners });
  } catch (err) {
    next(err);
  }
});

router.patch('/delivery-partners/:userId/verify', async (req, res, next) => {
  try {
    const data = z
      .object({
        isVerified: z.boolean().optional(),
        monthlyBaseSalaryCents: z.number().int().min(0).optional(),
        perDeliveryFeeCents: z.number().int().min(0).optional(),
      })
      .parse(req.body);
    const profile = await prisma.deliveryPartnerProfile.update({
      where: { userId: String(req.params.userId) },
      data: {
        ...(data.isVerified !== undefined ? { isVerified: data.isVerified } : {}),
        ...(data.monthlyBaseSalaryCents !== undefined
          ? { monthlyBaseSalaryCents: data.monthlyBaseSalaryCents }
          : {}),
        ...(data.perDeliveryFeeCents !== undefined
          ? { perDeliveryFeeCents: data.perDeliveryFeeCents }
          : {}),
        updatedById: req.user!.id,
        updatedByIp: getClientIp(req),
        version: { increment: 1 },
      },
    });
    await auditFromRequest(req, {
      action: 'DELIVERY_PARTNER.CONFIG_UPDATED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'DeliveryPartnerProfile',
      targetId: profile.id,
      newValues: data,
    });
    res.json({ profile });
  } catch (err) {
    next(err);
  }
});

router.get('/config', async (_req, res, next) => {
  try {
    const [config, vendorCategories] = await Promise.all([
      getPlatformConfig(),
      prisma.vendorCategory.findMany({ orderBy: { name: 'asc' } }),
    ]);
    res.json({ config, vendorCategories });
  } catch (err) {
    next(err);
  }
});

router.patch('/config', async (req, res, next) => {
  try {
    const schema = z.object({
      marketName: z.string().min(2).max(100).optional(),
      currency: z.string().min(3).max(6).optional(),
      merchantUpiVpa: z.string().max(80).optional(),
      defaultCommissionBps: z.number().int().min(0).max(5000).optional(),
      defaultMonthlyFeeCents: z.number().int().min(0).optional(),
      defaultBaseSalaryCents: z.number().int().min(0).optional(),
      defaultPerDeliveryCents: z.number().int().min(0).optional(),
      defaultDeliveryRadiusKm: z.number().min(0.5).max(200).optional(),
      perishableReturnHours: z.number().int().min(1).max(720).optional(),
      nonPerishableReturnDays: z.number().int().min(1).max(90).optional(),
      returnPolicySummary: z.string().min(5).max(500).optional(),
    });
    const data = schema.parse(req.body);
    const existing = await getPlatformConfig();
    const updated = await prisma.platformConfig.update({
      where: { id: 'default' },
      data: {
        ...data,
        updatedById: req.user!.id,
        updatedByIp: getClientIp(req),
        version: { increment: 1 },
      },
    });
    await auditFromRequest(req, {
      action: 'CONFIG.UPDATED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'PlatformConfig',
      targetId: 'default',
      previousValues: {
        currency: existing.currency,
        defaultCommissionBps: existing.defaultCommissionBps,
        defaultMonthlyFeeCents: existing.defaultMonthlyFeeCents,
      },
      newValues: data,
    });
    res.json({ config: updated });
  } catch (err) {
    next(err);
  }
});

router.post('/vendor-categories', async (req, res, next) => {
  try {
    const { name } = z.object({ name: z.string().min(2).max(60) }).parse(req.body);
    const clientIp = getClientIp(req);
    const category = await prisma.vendorCategory.create({
      data: {
        name: name.trim(),
        createdById: req.user!.id,
        createdByIp: clientIp,
        updatedById: req.user!.id,
        updatedByIp: clientIp,
      },
    });
    await auditFromRequest(req, {
      action: 'VENDOR_CATEGORY.CREATED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'VendorCategory',
      targetId: category.id,
      newValues: { name: category.name },
    });
    res.status(201).json({ vendorCategory: category });
  } catch (err) {
    next(err);
  }
});

router.get('/coupons', async (_req, res, next) => {
  try {
    const coupons = await prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
    res.json({ coupons });
  } catch (err) {
    next(err);
  }
});

router.post('/coupons', async (req, res, next) => {
  try {
    const schema = z.object({
      code: z.string().min(3).max(30),
      description: z.string().max(200).optional(),
      discountType: z.nativeEnum(DiscountType).default(DiscountType.PERCENT),
      discountValue: z.number().int().positive(),
      minOrderCents: z.number().int().min(0).default(0),
      maxUses: z.number().int().positive().default(500),
      paymentMethod: z.nativeEnum(PaymentMethod).optional().nullable(),
      offerType: z.enum(['PROMO', 'PAYMENT_OFFER', 'PROMOTIONAL']).default('PROMO'),
    });
    const data = schema.parse(req.body);
    const clientIp = getClientIp(req);
    const coupon = await prisma.coupon.create({
      data: {
        code: data.code.trim().toUpperCase(),
        description: data.description?.trim() || null,
        discountType: data.discountType,
        discountValue: data.discountValue,
        minOrderCents: data.minOrderCents,
        maxUses: data.maxUses,
        paymentMethod: data.paymentMethod ?? null,
        offerType: data.offerType,
        createdByRole: 'ADMIN',
        createdById: req.user!.id,
        createdByIp: clientIp,
        updatedById: req.user!.id,
        updatedByIp: clientIp,
      },
    });
    await auditFromRequest(req, {
      action: 'COUPON.CREATED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'Coupon',
      targetId: coupon.id,
      newValues: { code: coupon.code, discountType: coupon.discountType, discountValue: coupon.discountValue },
    });
    res.status(201).json({ coupon });
  } catch (err) {
    next(err);
  }
});

router.get('/couriers', async (_req, res, next) => {
  try {
    const couriers = await prisma.courierService.findMany({
      orderBy: { createdAt: 'desc' },
    });
    res.json({ couriers });
  } catch (err) {
    next(err);
  }
});

router.post('/couriers', async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(2).max(80),
      code: z.string().min(2).max(30),
      baseRateCents: z.number().int().min(0),
      estimatedDays: z.string().min(2).max(40).default('1-3 business days'),
      trackingUrlTemplate: z.string().max(250).optional().nullable(),
    });
    const data = schema.parse(req.body);
    const clientIp = getClientIp(req);
    const courier = await prisma.courierService.create({
      data: {
        name: data.name.trim(),
        code: data.code.trim().toUpperCase(),
        baseRateCents: data.baseRateCents,
        estimatedDays: data.estimatedDays.trim(),
        trackingUrlTemplate: data.trackingUrlTemplate?.trim() || null,
        createdById: req.user!.id,
        createdByIp: clientIp,
        updatedById: req.user!.id,
        updatedByIp: clientIp,
      },
    });
    await auditFromRequest(req, {
      action: 'COURIER.CREATED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'CourierService',
      targetId: courier.id,
      newValues: { name: courier.name, code: courier.code, baseRateCents: courier.baseRateCents },
    });
    res.status(201).json({ courier });
  } catch (err) {
    next(err);
  }
});

router.get('/pages', async (_req, res, next) => {
  try {
    const pages = await prisma.contentPage.findMany({ orderBy: { slug: 'asc' } });
    res.json({ pages });
  } catch (err) {
    next(err);
  }
});

router.put('/pages/:slug', async (req, res, next) => {
  try {
    const slug = String(req.params.slug).toLowerCase().trim();
    const data = z
      .object({
        title: z.string().min(2).max(120),
        body: z.string().min(2).max(10000),
        isPublished: z.boolean().default(true),
      })
      .parse(req.body);
    const clientIp = getClientIp(req);
    const page = await prisma.contentPage.upsert({
      where: { slug },
      update: {
        title: data.title.trim(),
        body: data.body.trim(),
        isPublished: data.isPublished,
        updatedById: req.user!.id,
        updatedByIp: clientIp,
        version: { increment: 1 },
      },
      create: {
        slug,
        title: data.title.trim(),
        body: data.body.trim(),
        isPublished: data.isPublished,
        createdById: req.user!.id,
        createdByIp: clientIp,
        updatedById: req.user!.id,
        updatedByIp: clientIp,
      },
    });
    await auditFromRequest(req, {
      action: 'CONTENT_PAGE.SAVED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'ContentPage',
      targetId: page.id,
      newValues: { slug: page.slug, title: page.title },
    });
    res.json({ page });
  } catch (err) {
    next(err);
  }
});

router.patch('/products/:id/approval', async (req, res, next) => {
  try {
    const { approvalStatus } = z
      .object({ approvalStatus: z.enum(['PENDING', 'APPROVED', 'HIDDEN']) })
      .parse(req.body);
    const product = await prisma.product.update({
      where: { id: String(req.params.id) },
      data: {
        approvalStatus,
        updatedById: req.user!.id,
        updatedByIp: getClientIp(req),
        version: { increment: 1 },
      },
    });
    await auditFromRequest(req, {
      action: 'PRODUCT.APPROVAL_UPDATED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'Product',
      targetId: product.id,
      newValues: { approvalStatus },
    });
    res.json({ product });
  } catch (err) {
    next(err);
  }
});

router.get('/finance', async (_req, res, next) => {
  try {
    const [stores, vendorOrders, vendorInvoices, partners, completedOrders, deliveryPayouts] =
      await Promise.all([
        prisma.vendorStore.findMany({
          where: { deletedAt: null },
          select: {
            id: true,
            name: true,
            commissionRateBps: true,
            monthlyFeeCents: true,
          },
        }),
        prisma.vendorOrder.findMany({
          where: { status: { not: 'CANCELLED' } },
          select: {
            storeId: true,
            subtotalCents: true,
            taxCents: true,
            platformFeeCents: true,
            tcsCents: true,
            tdsCents: true,
            vendorNetCents: true,
          },
        }),
        prisma.vendorInvoice.findMany({
          orderBy: { createdAt: 'desc' },
          include: { store: { select: { name: true } } },
        }),
        prisma.user.findMany({
          where: { role: UserRole.DELIVERY_PARTNER, deletedAt: null },
          select: {
            id: true,
            fullName: true,
            phone: true,
            deliveryProfile: true,
          },
        }),
        prisma.order.findMany({
          where: { status: 'COMPLETED', deliveryPartnerId: { not: null } },
          select: { deliveryPartnerId: true },
        }),
        prisma.deliveryPayout.findMany({
          orderBy: { createdAt: 'desc' },
          include: { partner: { select: { fullName: true, phone: true } } },
        }),
      ]);

    const storeLedgers = stores.map((s) => {
      const orders = vendorOrders.filter((vo) => vo.storeId === s.id);
      const grossSalesCents = orders.reduce((sum, o) => sum + o.subtotalCents, 0);
      const taxCents = orders.reduce((sum, o) => sum + o.taxCents, 0);
      const platformCommissionCents = orders.reduce((sum, o) => sum + o.platformFeeCents, 0);
      const tcsCents = orders.reduce((sum, o) => sum + o.tcsCents, 0);
      const tdsCents = orders.reduce((sum, o) => sum + o.tdsCents, 0);
      const vendorNetCents = orders.reduce((sum, o) => sum + o.vendorNetCents, 0);
      return {
        storeId: s.id,
        storeName: s.name,
        commissionRateBps: s.commissionRateBps,
        monthlyFeeCents: s.monthlyFeeCents,
        grossSalesCents,
        taxCents,
        platformCommissionCents,
        tcsCents,
        tdsCents,
        vendorNetCents,
      };
    });

    const partnerLedgers = partners.map((p) => {
      const deliveriesCount = completedOrders.filter((o) => o.deliveryPartnerId === p.id).length;
      const baseSalaryCents = p.deliveryProfile?.monthlyBaseSalaryCents ?? 40000;
      const perDeliveryFeeCents = p.deliveryProfile?.perDeliveryFeeCents ?? 300;
      const deliveryBonusCents = deliveriesCount * perDeliveryFeeCents;
      return {
        partnerId: p.id,
        fullName: p.fullName,
        phone: p.phone,
        baseSalaryCents,
        perDeliveryFeeCents,
        deliveriesCount,
        deliveryBonusCents,
        estimatedTotalSalaryCents: baseSalaryCents + deliveryBonusCents,
      };
    });

    res.json({ storeLedgers, vendorInvoices, partnerLedgers, deliveryPayouts });
  } catch (err) {
    next(err);
  }
});

router.post('/finance/vendor-invoice', async (req, res, next) => {
  try {
    const { storeId, periodLabel } = z
      .object({
        storeId: z.string().uuid(),
        periodLabel: z.string().min(2).max(40),
      })
      .parse(req.body);

    const store = await prisma.vendorStore.findUnique({ where: { id: storeId } });
    if (!store || store.deletedAt) throw new AppError(404, 'Store not found');

    const agg = await prisma.vendorOrder.aggregate({
      where: { storeId, status: { not: 'CANCELLED' } },
      _sum: { platformFeeCents: true },
    });

    const subscriptionFeeCents = store.monthlyFeeCents;
    const commissionFeeCents = agg._sum.platformFeeCents ?? 0;
    const totalDueCents = subscriptionFeeCents + commissionFeeCents;
    const clientIp = getClientIp(req);

    const invoice = await prisma.vendorInvoice.create({
      data: {
        storeId,
        periodLabel: periodLabel.trim(),
        subscriptionFeeCents,
        commissionFeeCents,
        totalDueCents,
        createdById: req.user!.id,
        createdByIp: clientIp,
        updatedById: req.user!.id,
        updatedByIp: clientIp,
      },
    });

    await auditFromRequest(req, {
      action: 'FINANCE.VENDOR_INVOICE_CREATED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'VendorInvoice',
      targetId: invoice.id,
      newValues: { storeId, periodLabel, totalDueCents },
    });

    res.status(201).json({ invoice });
  } catch (err) {
    next(err);
  }
});

router.patch('/finance/vendor-invoice/:id/pay', async (req, res, next) => {
  try {
    const { paymentRef } = z
      .object({ paymentRef: z.string().max(80).optional() })
      .parse(req.body);

    const invoice = await prisma.vendorInvoice.update({
      where: { id: String(req.params.id) },
      data: {
        status: SettlementStatus.PAID,
        paymentRef: paymentRef?.trim() || `INV-PAY-${Date.now().toString().slice(-6)}`,
        paidAt: new Date(),
        updatedById: req.user!.id,
        updatedByIp: getClientIp(req),
        version: { increment: 1 },
      },
    });
    await auditFromRequest(req, {
      action: 'FINANCE.VENDOR_INVOICE_PAID',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'VendorInvoice',
      targetId: invoice.id,
      newValues: { status: invoice.status, paymentRef: invoice.paymentRef },
    });
    res.json({ invoice });
  } catch (err) {
    next(err);
  }
});

router.post('/finance/delivery-payout', async (req, res, next) => {
  try {
    const { partnerId, periodLabel, payoutMethod } = z
      .object({
        partnerId: z.string().uuid(),
        periodLabel: z.string().min(2).max(40),
        payoutMethod: z.string().max(40).default('UPI_OR_BANK'),
      })
      .parse(req.body);

    const partner = await prisma.user.findUnique({
      where: { id: partnerId },
      include: { deliveryProfile: true },
    });
    if (!partner || partner.role !== UserRole.DELIVERY_PARTNER) {
      throw new AppError(404, 'Delivery partner not found');
    }

    const deliveriesCount = await prisma.order.count({
      where: { status: 'COMPLETED', deliveryPartnerId: partnerId },
    });
    const baseSalaryCents = partner.deliveryProfile?.monthlyBaseSalaryCents ?? 40000;
    const perDeliveryFeeCents = partner.deliveryProfile?.perDeliveryFeeCents ?? 300;
    const deliveryBonusCents = deliveriesCount * perDeliveryFeeCents;
    const totalPayoutCents = baseSalaryCents + deliveryBonusCents;
    const clientIp = getClientIp(req);

    const payout = await prisma.deliveryPayout.create({
      data: {
        partnerId,
        periodLabel: periodLabel.trim(),
        baseSalaryCents,
        deliveriesCount,
        deliveryBonusCents,
        totalPayoutCents,
        payoutMethod,
        createdById: req.user!.id,
        createdByIp: clientIp,
        updatedById: req.user!.id,
        updatedByIp: clientIp,
      },
    });

    await auditFromRequest(req, {
      action: 'FINANCE.DELIVERY_PAYOUT_CREATED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'DeliveryPayout',
      targetId: payout.id,
      newValues: { partnerId, periodLabel, totalPayoutCents },
    });

    res.status(201).json({ payout });
  } catch (err) {
    next(err);
  }
});

router.patch('/finance/delivery-payout/:id/pay', async (req, res, next) => {
  try {
    const { payoutRef } = z
      .object({ payoutRef: z.string().max(80).optional() })
      .parse(req.body);

    const payout = await prisma.deliveryPayout.update({
      where: { id: String(req.params.id) },
      data: {
        status: SettlementStatus.PAID,
        payoutRef: payoutRef?.trim() || `SAL-PAY-${Date.now().toString().slice(-6)}`,
        approvedById: req.user!.id,
        paidAt: new Date(),
        updatedById: req.user!.id,
        updatedByIp: getClientIp(req),
        version: { increment: 1 },
      },
    });
    await auditFromRequest(req, {
      action: 'FINANCE.DELIVERY_PAYOUT_PAID',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'DeliveryPayout',
      targetId: payout.id,
      newValues: { status: payout.status, payoutRef: payout.payoutRef },
    });
    res.json({ payout });
  } catch (err) {
    next(err);
  }
});

router.get('/audit-logs', async (req, res, next) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const action = (req.query.action as string | undefined)?.trim();

    const logs = await prisma.auditLog.findMany({
      where: action ? { action: { contains: action } } : undefined,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        actor: { select: { id: true, fullName: true, email: true, role: true } },
      },
    });

    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

export default router;
