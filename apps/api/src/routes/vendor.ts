import express, { Router } from 'express';
import { z } from 'zod';
import {
  AuditOutcome,
  DiscountType,
  KycStatus,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ReturnStatus,
  UserRole,
  VendorDeliveryMode,
  VendorOrderStatus,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { getPlatformConfig } from '../lib/config';
import { auditFromRequest } from '../lib/audit';
import { generateAiProductImage, saveValidatedProductImage } from '../lib/imageTools';
import { getClientIp } from '../middleware/security';
import {
  requireAuth,
  requirePasswordChanged,
  requireRoles,
} from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

const router = Router();

router.use(
  requireAuth,
  requirePasswordChanged,
  requireRoles(UserRole.VENDOR, UserRole.ADMIN),
);

const createShopSchema = z.object({
  name: z.string().min(2).max(100),
  vendorCategory: z.string().min(2).max(60),
  deliveryMode: z.nativeEnum(VendorDeliveryMode).default(VendorDeliveryMode.BOTH),
  deliveryRadiusKm: z.number().min(0.5).max(200).default(10),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  description: z.string().max(400).optional().nullable(),
  stallNumber: z.string().max(30).optional().nullable(),
  contactPhone: z.string().max(30).optional().nullable(),
});

const updateShopSchema = createShopSchema.partial();

const slugify = (input: string) =>
  input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

const createProductSchema = z.object({
  storeId: z.string().uuid(),
  categoryId: z.string().uuid(),
  sku: z.string().max(40).optional(),
  name: z.string().min(2).max(120),
  description: z.string().max(500).optional().nullable(),
  priceCents: z.number().int().positive(),
  unit: z.string().min(1).max(30).default('unit'),
  trackInventory: z.boolean().default(true),
  stockQty: z.number().int().min(0).default(0),
  lowStockThreshold: z.number().int().min(0).default(5),
  maxOrderQty: z.number().int().positive().max(500).optional().nullable(),
  hsnCode: z.string().max(20).optional().nullable(),
  taxRateBps: z.number().int().min(0).max(2800).default(500),
  originCountry: z.string().max(60).default('India'),
  imageUrl: z.string().max(300).optional().nullable(),
});

const updateProductSchema = createProductSchema
  .omit({ storeId: true, sku: true })
  .partial()
  .extend({
    isActive: z.boolean().optional(),
  });

async function assertStoreAccess(storeId: string, userId: string, role: UserRole) {
  const store = await prisma.vendorStore.findUnique({ where: { id: storeId } });
  if (!store || store.deletedAt) {
    throw new AppError(404, 'Vendor store not found');
  }
  if (role !== UserRole.ADMIN && store.ownerId !== userId) {
    throw new AppError(403, 'You do not own this store');
  }
  return store;
}

router.get('/stores', async (req, res, next) => {
  try {
    const stores = await prisma.vendorStore.findMany({
      where: {
        deletedAt: null,
        ...(req.user!.role === UserRole.ADMIN ? {} : { ownerId: req.user!.id }),
      },
      include: {
        _count: { select: { products: true, vendorOrders: true } },
      },
      orderBy: { name: 'asc' },
    });
    res.json({ stores });
  } catch (err) {
    next(err);
  }
});

router.post('/stores', async (req, res, next) => {
  try {
    const data = createShopSchema.parse(req.body);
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
          deliveryMode: data.deliveryMode,
          deliveryRadiusKm: data.deliveryRadiusKm ?? cfg.defaultDeliveryRadiusKm,
          commissionRateBps: cfg.defaultCommissionBps,
          monthlyFeeCents: cfg.defaultMonthlyFeeCents,
          latitude: data.latitude ?? null,
          longitude: data.longitude ?? null,
          description: data.description ?? null,
          stallNumber: data.stallNumber ?? null,
          contactPhone: data.contactPhone ?? null,
          ownerId: req.user!.id,
          createdById: req.user!.id,
          createdByIp: clientIp,
          updatedById: req.user!.id,
          updatedByIp: clientIp,
        },
        include: {
          _count: { select: { products: true, vendorOrders: true } },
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
            vendorCategory: created.vendorCategory,
            stallNumber: created.stallNumber,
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
    const data = updateShopSchema.parse(req.body);
    const existing = await assertStoreAccess(req.params.id, req.user!.id, req.user!.role);

    const store = await prisma.$transaction(async (tx) => {
      const updated = await tx.vendorStore.update({
        where: { id: existing.id },
        data: {
          ...(data.name ? { name: data.name.trim() } : {}),
          ...(data.vendorCategory ? { vendorCategory: data.vendorCategory.trim() } : {}),
          ...(data.deliveryMode !== undefined ? { deliveryMode: data.deliveryMode } : {}),
          ...(data.deliveryRadiusKm !== undefined
            ? { deliveryRadiusKm: data.deliveryRadiusKm }
            : {}),
          ...(data.latitude !== undefined ? { latitude: data.latitude } : {}),
          ...(data.longitude !== undefined ? { longitude: data.longitude } : {}),
          ...(data.description !== undefined ? { description: data.description } : {}),
          ...(data.stallNumber !== undefined ? { stallNumber: data.stallNumber } : {}),
          ...(data.contactPhone !== undefined ? { contactPhone: data.contactPhone } : {}),
          updatedById: req.user!.id,
          updatedByIp: getClientIp(req),
          version: { increment: 1 },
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
            vendorCategory: existing.vendorCategory,
            deliveryMode: existing.deliveryMode,
            deliveryRadiusKm: existing.deliveryRadiusKm,
            stallNumber: existing.stallNumber,
          },
          newValues: {
            name: updated.name,
            vendorCategory: updated.vendorCategory,
            deliveryMode: updated.deliveryMode,
            deliveryRadiusKm: updated.deliveryRadiusKm,
            stallNumber: updated.stallNumber,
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
    const schema = z.object({
      legalName: z.string().min(2).max(120),
      gstin: z.string().max(20).optional().nullable(),
      panNumber: z.string().max(20).optional().nullable(),
      fssaiNumber: z.string().max(25).optional().nullable(),
      bankAccountLast4: z.string().max(8).optional().nullable(),
      ifscCode: z.string().max(20).optional().nullable(),
    });
    const data = schema.parse(req.body);
    const existing = await assertStoreAccess(String(req.params.id), req.user!.id, req.user!.role);

    const store = await prisma.vendorStore.update({
      where: { id: existing.id },
      data: {
        legalName: data.legalName.trim(),
        gstin: data.gstin?.trim().toUpperCase() || null,
        panNumber: data.panNumber?.trim().toUpperCase() || null,
        fssaiNumber: data.fssaiNumber?.trim() || null,
        bankAccountLast4: data.bankAccountLast4?.trim() || null,
        ifscCode: data.ifscCode?.trim().toUpperCase() || null,
        kycStatus: KycStatus.PENDING,
        updatedById: req.user!.id,
        updatedByIp: getClientIp(req),
        version: { increment: 1 },
      },
    });

    await auditFromRequest(req, {
      action: 'STORE.KYC_SUBMITTED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'VendorStore',
      targetId: store.id,
      newValues: { legalName: store.legalName, gstin: store.gstin, fssaiNumber: store.fssaiNumber },
    });

    res.json({ store });
  } catch (err) {
    next(err);
  }
});

router.get('/products', async (req, res, next) => {
  try {
    const storeId = req.query.storeId as string | undefined;

    const products = await prisma.product.findMany({
      where: {
        deletedAt: null,
        ...(storeId ? { storeId } : {}),
        ...(req.user!.role === UserRole.ADMIN
          ? {}
          : { store: { ownerId: req.user!.id, deletedAt: null } }),
      },
      include: {
        category: { select: { id: true, name: true } },
        store: { select: { id: true, name: true, stallNumber: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    res.json({ products });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/products/upload-image',
  express.json({ limit: '4mb' }),
  async (req, res, next) => {
    try {
      const schema = z.object({
        mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
        dataBase64: z.string().min(16),
      });
      const data = schema.parse(req.body);
      const saved = saveValidatedProductImage(data.dataBase64, data.mimeType);

      await auditFromRequest(req, {
        action: 'PRODUCT.IMAGE_UPLOADED',
        outcome: AuditOutcome.SUCCESS,
        targetType: 'ProductImage',
        newValues: { imageUrl: saved.imageUrl, sizeBytes: saved.sizeBytes },
      });

      res.status(201).json(saved);
    } catch (err) {
      next(err);
    }
  },
);

router.post('/products/generate-image', async (req, res, next) => {
  try {
    const schema = z.object({
      productName: z.string().min(2).max(120),
      categoryName: z.string().max(80).optional(),
    });
    const data = schema.parse(req.body);
    const generated = await generateAiProductImage(data.productName, data.categoryName);

    await auditFromRequest(req, {
      action: 'PRODUCT.IMAGE_GENERATED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'ProductImage',
      newValues: { imageUrl: generated.imageUrl, productName: data.productName },
    });

    res.status(201).json(generated);
  } catch (err) {
    next(err);
  }
});

router.post('/products', async (req, res, next) => {
  try {
    const data = createProductSchema.parse(req.body);
    await assertStoreAccess(data.storeId, req.user!.id, req.user!.role);

    const autoSku =
      data.sku?.trim() ||
      `${data.name
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 4)
        .toUpperCase() || 'PRD'}-${Date.now().toString().slice(-5)}`;

    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          storeId: data.storeId,
          categoryId: data.categoryId,
          sku: autoSku.toUpperCase(),
          name: data.name.trim(),
          description: data.description ?? null,
          priceCents: data.priceCents,
          unit: data.unit.trim(),
          trackInventory: data.trackInventory,
          stockQty: data.trackInventory ? data.stockQty : 0,
          lowStockThreshold: z.number().int().min(0).default(5).parse(data.lowStockThreshold),
          maxOrderQty: data.maxOrderQty ?? null,
          hsnCode: data.hsnCode?.trim() || null,
          taxRateBps: data.taxRateBps,
          originCountry: data.originCountry.trim(),
          imageUrl: data.imageUrl ?? null,
          createdById: req.user!.id,
          updatedById: req.user!.id,
        },
        include: {
          category: { select: { id: true, name: true } },
          store: { select: { id: true, name: true } },
        },
      });

      await auditFromRequest(
        req,
        {
          action: 'PRODUCT.CREATED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'Product',
          targetId: created.id,
          newValues: {
            sku: created.sku,
            name: created.name,
            priceCents: created.priceCents,
            stockQty: created.stockQty,
          },
        },
        tx,
      );

      return created;
    });

    res.status(201).json({ product });
  } catch (err) {
    next(err);
  }
});

router.patch('/products/:id', async (req, res, next) => {
  try {
    const data = updateProductSchema.parse(req.body);
    const existing = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: { store: true },
    });
    if (!existing || existing.deletedAt) {
      throw new AppError(404, 'Product not found');
    }
    if (req.user!.role !== UserRole.ADMIN && existing.store.ownerId !== req.user!.id) {
      throw new AppError(403, 'You cannot modify products from another store');
    }

    const product = await prisma.$transaction(async (tx) => {
      const updated = await tx.product.update({
        where: { id: existing.id },
        data: {
          ...data,
          updatedById: req.user!.id,
          updatedByIp: getClientIp(req),
          version: { increment: 1 },
        },
        include: {
          category: { select: { id: true, name: true } },
          store: { select: { id: true, name: true } },
        },
      });

      await auditFromRequest(
        req,
        {
          action: 'PRODUCT.UPDATED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'Product',
          targetId: updated.id,
          previousValues: {
            name: existing.name,
            priceCents: existing.priceCents,
            stockQty: existing.stockQty,
            isActive: existing.isActive,
          },
          newValues: {
            name: updated.name,
            priceCents: updated.priceCents,
            stockQty: updated.stockQty,
            isActive: updated.isActive,
          },
        },
        tx,
      );

      return updated;
    });

    res.json({ product });
  } catch (err) {
    next(err);
  }
});

router.get('/orders', async (req, res, next) => {
  try {
    const vendorOrders = await prisma.vendorOrder.findMany({
      where:
        req.user!.role === UserRole.ADMIN
          ? undefined
          : { store: { ownerId: req.user!.id } },
      orderBy: { createdAt: 'desc' },
      include: {
        store: {
          select: {
            id: true,
            name: true,
            stallNumber: true,
            latitude: true,
            longitude: true,
            deliveryRadiusKm: true,
          },
        },
        order: {
          select: {
            id: true,
            orderNumber: true,
            fulfillmentType: true,
            paymentMethod: true,
            deliveryAddress: true,
            customerLat: true,
            customerLng: true,
            zoneNameSnapshot: true,
            notes: true,
            createdAt: true,
            customer: { select: { fullName: true, email: true, phone: true } },
          },
        },
        items: true,
      },
    });

    res.json({ vendorOrders });
  } catch (err) {
    next(err);
  }
});

router.patch('/orders/:vendorOrderId/status', async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.nativeEnum(VendorOrderStatus),
    });
    const { status } = schema.parse(req.body);

    const vendorOrder = await prisma.vendorOrder.findUnique({
      where: { id: req.params.vendorOrderId },
      include: { store: true, order: true },
    });

    if (!vendorOrder) {
      throw new AppError(404, 'Vendor order not found');
    }
    if (req.user!.role !== UserRole.ADMIN && vendorOrder.store.ownerId !== req.user!.id) {
      throw new AppError(403, 'You cannot update orders for another store');
    }

    if (
      status === VendorOrderStatus.CONFIRMED &&
      vendorOrder.order.fulfillmentType === 'DELIVERY' &&
      vendorOrder.order.customerLat != null &&
      vendorOrder.order.customerLng != null &&
      vendorOrder.store.latitude != null &&
      vendorOrder.store.longitude != null
    ) {
      const toRad = (d: number) => (d * Math.PI) / 180;
      const dLat = toRad(vendorOrder.order.customerLat - vendorOrder.store.latitude);
      const dLng = toRad(vendorOrder.order.customerLng - vendorOrder.store.longitude);
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(vendorOrder.store.latitude)) *
          Math.cos(toRad(vendorOrder.order.customerLat)) *
          Math.sin(dLng / 2) ** 2;
      const distKm = Math.round(6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 100) / 100;
      if (distKm > vendorOrder.store.deliveryRadiusKm) {
        throw new AppError(
          400,
          `Cannot accept order: customer is ${distKm} km away (outside your ${vendorOrder.store.deliveryRadiusKm} km delivery radius).`,
          'OUT_OF_DELIVERY_RADIUS',
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const vo = await tx.vendorOrder.update({
        where: { id: vendorOrder.id },
        data: {
          status,
          updatedById: req.user!.id,
          updatedByIp: getClientIp(req),
          version: { increment: 1 },
        },
      });

      const siblings = await tx.vendorOrder.findMany({
        where: { orderId: vendorOrder.orderId },
        select: { status: true },
      });

      let parentStatus: OrderStatus = OrderStatus.IN_PROGRESS;
      if (siblings.every((s) => s.status === VendorOrderStatus.DELIVERED)) {
        parentStatus = OrderStatus.COMPLETED;
      } else if (siblings.every((s) => s.status === VendorOrderStatus.CANCELLED)) {
        parentStatus = OrderStatus.CANCELLED;
      } else if (siblings.every((s) => s.status === VendorOrderStatus.PENDING)) {
        parentStatus = OrderStatus.PENDING;
      }

      const parentOrder = await tx.order.update({
        where: { id: vendorOrder.orderId },
        data: {
          status: parentStatus,
          updatedById: req.user!.id,
          updatedByIp: getClientIp(req),
          version: { increment: 1 },
        },
        select: { customerId: true, orderNumber: true },
      });

      if (parentStatus === OrderStatus.COMPLETED) {
        await tx.notification.create({
          data: {
            userId: parentOrder.customerId,
            title: 'Order Delivered — Rate Your Items!',
            message: `Your order ${parentOrder.orderNumber} has been delivered. Tap My Orders to rate your items!`,
            channel: 'IN_APP',
          },
        });
      } else if (
        status === VendorOrderStatus.CONFIRMED ||
        status === VendorOrderStatus.PACKING ||
        status === VendorOrderStatus.READY
      ) {
        const statusTitle =
          status === VendorOrderStatus.CONFIRMED
            ? `Order Accepted (${parentOrder.orderNumber})`
            : status === VendorOrderStatus.PACKING
              ? `Preparing Your Order (${parentOrder.orderNumber})`
              : `Out for Delivery / Ready (${parentOrder.orderNumber})`;
        const statusMsg =
          status === VendorOrderStatus.CONFIRMED
            ? `${vendorOrder.store.name} accepted your order and is preparing it now.`
            : status === VendorOrderStatus.PACKING
              ? `${vendorOrder.store.name} is preparing and packing your items.`
              : `${vendorOrder.store.name} marked your order ready / out for delivery!`;
        await tx.notification.create({
          data: {
            userId: parentOrder.customerId,
            title: statusTitle,
            message: statusMsg,
            channel: 'IN_APP',
          },
        });
      }

      await auditFromRequest(
        req,
        {
          action: 'VENDOR_ORDER.STATUS_UPDATED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'VendorOrder',
          targetId: vo.id,
          previousValues: { status: vendorOrder.status },
          newValues: { status, parentStatus },
        },
        tx,
      );

      return vo;
    });

    res.json({ vendorOrder: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/returns', async (req, res, next) => {
  try {
    const returns = await prisma.returnRequest.findMany({
      where:
        req.user!.role === UserRole.ADMIN
          ? undefined
          : { store: { ownerId: req.user!.id } },
      orderBy: { createdAt: 'desc' },
      include: {
        store: { select: { id: true, name: true } },
        customer: { select: { fullName: true, email: true, phone: true } },
        order: { select: { orderNumber: true } },
      },
    });
    res.json({ returns });
  } catch (err) {
    next(err);
  }
});

router.patch('/returns/:id', async (req, res, next) => {
  try {
    const schema = z.object({
      status: z.nativeEnum(ReturnStatus),
      resolutionNotes: z.string().max(400).optional().nullable(),
    });
    const data = schema.parse(req.body);
    const id = String(req.params.id);

    const existing = await prisma.returnRequest.findUnique({
      where: { id },
      include: { store: true },
    });
    if (!existing) {
      throw new AppError(404, 'Return request not found');
    }
    if (req.user!.role !== UserRole.ADMIN && existing.store.ownerId !== req.user!.id) {
      throw new AppError(403, 'Unauthorized to manage this return request');
    }

    const clientIp = getClientIp(req);
    const updated = await prisma.$transaction(async (tx) => {
      const rr = await tx.returnRequest.update({
        where: { id },
        data: {
          status: data.status,
          resolutionNotes: data.resolutionNotes?.trim() || null,
          resolvedById: req.user!.id,
          resolvedAt: new Date(),
          updatedById: req.user!.id,
          updatedByIp: clientIp,
          version: { increment: 1 },
        },
      });

      if (data.status === ReturnStatus.REFUNDED) {
        await tx.paymentTransaction.updateMany({
          where: {
            orderId: existing.orderId,
            status: PaymentStatus.CAPTURED,
          },
          data: {
            status: PaymentStatus.REFUNDED,
            updatedById: req.user!.id,
            updatedByIp: clientIp,
          },
        });
      }

      await auditFromRequest(
        req,
        {
          action: 'RETURN.STATUS_UPDATED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'ReturnRequest',
          targetId: rr.id,
          previousValues: { status: existing.status },
          newValues: { status: rr.status, resolutionNotes: rr.resolutionNotes },
        },
        tx,
      );

      return rr;
    });

    res.json({ returnRequest: updated });
  } catch (err) {
    next(err);
  }
});

router.patch('/reviews/:id/reply', async (req, res, next) => {
  try {
    const { vendorReply } = z.object({ vendorReply: z.string().min(1).max(500) }).parse(req.body);
    const review = await prisma.review.findUnique({
      where: { id: String(req.params.id) },
      include: { store: true },
    });
    if (!review) throw new AppError(404, 'Review not found');
    if (req.user!.role !== UserRole.ADMIN && review.store.ownerId !== req.user!.id) {
      throw new AppError(403, 'Unauthorized');
    }
    const updated = await prisma.review.update({
      where: { id: review.id },
      data: {
        vendorReply: vendorReply.trim(),
        repliedAt: new Date(),
        updatedById: req.user!.id,
        updatedByIp: getClientIp(req),
      },
    });
    res.json({ review: updated });
  } catch (err) {
    next(err);
  }
});

// Vendor Store Promo Codes & Offers
router.get('/coupons', async (req, res, next) => {
  try {
    const ownedStores = await prisma.vendorStore.findMany({
      where: { ownerId: req.user!.id, deletedAt: null },
      select: { id: true },
    });
    const storeIds = ownedStores.map((s) => s.id);
    const coupons = await prisma.coupon.findMany({
      where: req.user!.role === UserRole.ADMIN ? undefined : { storeId: { in: storeIds } },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ coupons });
  } catch (err) {
    next(err);
  }
});

router.post('/coupons', async (req, res, next) => {
  try {
    const schema = z.object({
      storeId: z.string().uuid(),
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
    const store = await prisma.vendorStore.findUnique({ where: { id: data.storeId } });
    if (!store || store.deletedAt) throw new AppError(404, 'Store not found');
    if (req.user!.role !== UserRole.ADMIN && store.ownerId !== req.user!.id) {
      throw new AppError(403, 'Unauthorized to create coupons for this store');
    }

    const clientIp = getClientIp(req);
    const coupon = await prisma.coupon.create({
      data: {
        code: data.code.trim().toUpperCase(),
        description: data.description?.trim() || `${store.name} Store Offer`,
        discountType: data.discountType,
        discountValue: data.discountValue,
        minOrderCents: data.minOrderCents,
        maxUses: data.maxUses,
        storeId: store.id,
        paymentMethod: data.paymentMethod ?? null,
        offerType: data.offerType,
        createdByRole: req.user!.role,
        createdById: req.user!.id,
        createdByIp: clientIp,
        updatedById: req.user!.id,
        updatedByIp: clientIp,
      },
    });
    res.status(201).json({ coupon });
  } catch (err) {
    next(err);
  }
});

export default router;
