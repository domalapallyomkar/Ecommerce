import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import {
  AuditOutcome,
  CourierShipmentStatus,
  DiscountType,
  FulfillmentType,
  OrderStatus,
  PaymentGateway,
  PaymentMethod,
  PaymentStatus,
  ReturnReason,
  ReturnStatus,
  UserRole,
  VendorOrderStatus,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { getPlatformConfig } from '../lib/config';
import { auditFromRequest } from '../lib/audit';
import { haversineKm } from '../lib/geo';
import { getClientIp } from '../middleware/security';
import {
  requireAuth,
  requirePasswordChanged,
  requireRoles,
} from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

const router = Router();

router.use(requireAuth, requirePasswordChanged);

const placeOrderSchema = z.object({
  fulfillmentType: z.nativeEnum(FulfillmentType),
  paymentMethod: z.nativeEnum(PaymentMethod),
  zoneId: z.string().uuid().optional().nullable(),
  slotId: z.string().uuid().optional().nullable(),
  scheduledFor: z.string().optional().nullable(),
  courierServiceId: z.string().uuid().optional().nullable(),
  deliveryAddress: z.string().max(300).optional().nullable(),
  customerLat: z.number().min(-90).max(90).optional().nullable(),
  customerLng: z.number().min(-180).max(180).optional().nullable(),
  notes: z.string().max(300).optional().nullable(),
  upiVpa: z.string().max(80).optional().nullable(),
  couponCode: z.string().max(40).optional().nullable(),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.number().int().positive().max(500),
      }),
    )
    .min(1, 'Cart cannot be empty'),
});

router.get('/catalog', async (req, res, next) => {
  try {
    const categoryId = req.query.categoryId as string | undefined;
    const storeId = req.query.storeId as string | undefined;
    const search = (req.query.search as string | undefined)?.trim();
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : null;
    const lng = req.query.lng !== undefined ? Number(req.query.lng) : null;
    const hasCoords =
      lat !== null && lng !== null && Number.isFinite(lat) && Number.isFinite(lng);

    const [categories, vendorCategories, stores, zones, courierServices, banners, slots, products, reviewStats, wishlistRows, config] = await Promise.all([
      prisma.category.findMany({ orderBy: { sortOrder: 'asc' } }),
      prisma.vendorCategory.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
      }),
      prisma.vendorStore.findMany({
        where: {
          isActive: true,
          deletedAt: null,
          ...(req.user!.role === UserRole.VENDOR ? { ownerId: req.user!.id } : {}),
        },
        select: {
          id: true,
          name: true,
          slug: true,
          vendorCategory: true,
          businessType: true,
          openingHours: true,
          prepTimeMinutes: true,
          deliveryMode: true,
          deliveryRadiusKm: true,
          latitude: true,
          longitude: true,
          stallNumber: true,
          description: true,
        },
        orderBy: { name: 'asc' },
      }),
      prisma.deliveryZone.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
      }),
      prisma.courierService.findMany({
        where: { isActive: true },
        orderBy: { baseRateCents: 'asc' },
      }),
      prisma.banner.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.deliverySlot.findMany({
        where: { isActive: true },
        orderBy: { startTime: 'asc' },
      }),
      prisma.product.findMany({
        where: {
          approvalStatus: 'APPROVED',
          deletedAt: null,
          store: {
            isActive: true,
            deletedAt: null,
            ...(req.user!.role === UserRole.VENDOR ? { ownerId: req.user!.id } : {}),
          },
          ...(categoryId ? { categoryId } : {}),
          ...(storeId ? { storeId } : {}),
          ...(search
            ? {
                OR: [
                  { name: { contains: search } },
                  { description: { contains: search } },
                  { sku: { contains: search } },
                ],
              }
            : {}),
        },
        include: {
          category: { select: { id: true, name: true, slug: true } },
          store: {
            select: {
              id: true,
              name: true,
              ownerId: true,
              vendorCategory: true,
              deliveryMode: true,
              deliveryRadiusKm: true,
              latitude: true,
              longitude: true,
              stallNumber: true,
            },
          },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.review.groupBy({
        by: ['productId'],
        _avg: { rating: true },
        _count: { _all: true },
      }),
      prisma.wishlistItem.findMany({
        where: { customerId: req.user!.id },
        select: { productId: true },
      }),
      getPlatformConfig(),
    ]);

    const ratingMap = new Map(
      reviewStats.map((r) => [
        r.productId,
        {
          avgRating: r._avg.rating ? Number(r._avg.rating.toFixed(1)) : 0,
          reviewCount: r._count._all,
        },
      ]),
    );
    const wishlistSet = new Set(wishlistRows.map((w) => w.productId));

    const enrichedStores = stores.map((s) => {
      const distanceKm =
        hasCoords && s.latitude !== null && s.longitude !== null
          ? haversineKm(lat!, lng!, s.latitude, s.longitude)
          : null;
      return {
        ...s,
        distanceKm,
        withinRadius: distanceKm !== null ? distanceKm <= s.deliveryRadiusKm : true,
      };
    });
    const storeMetaMap = new Map(enrichedStores.map((s) => [s.id, s]));

    const enrichedProducts = products.map((p) => {
      const stats = ratingMap.get(p.id) ?? { avgRating: 0, reviewCount: 0 };
      const storeMeta = storeMetaMap.get(p.storeId);
      return {
        ...p,
        ...stats,
        isWishlisted: wishlistSet.has(p.id),
        isOwnStore: p.store.ownerId === req.user!.id,
        distanceKm: storeMeta?.distanceKm ?? null,
        withinRadius: storeMeta?.withinRadius ?? true,
      };
    });

    const availableCouponsRaw = await prisma.coupon.findMany({
      where: {
        isActive: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { createdAt: 'desc' },
    });
    const coupons = availableCouponsRaw.filter((c) => c.usedCount < c.maxUses);

    res.json({
      categories,
      vendorCategories,
      stores: enrichedStores,
      zones,
      courierServices,
      banners,
      slots,
      coupons,
      products: enrichedProducts,
      config,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/orders', async (req, res, next) => {
  try {
    if (req.user!.role === UserRole.VENDOR) {
      throw new AppError(
        403,
        'Vendor accounts cannot place customer orders. Please sign in with a customer account.',
        'SELF_PURCHASE_FORBIDDEN',
      );
    }
    const data = placeOrderSchema.parse(req.body);

    if (
      (data.fulfillmentType === FulfillmentType.DELIVERY ||
        data.fulfillmentType === FulfillmentType.COURIER) &&
      !data.deliveryAddress?.trim()
    ) {
      throw new AppError(400, 'Delivery address is required for delivery or courier orders');
    }

    // Merge duplicate productIds if sent by client
    const qtyByProduct = new Map<string, number>();
    for (const item of data.items) {
      qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) ?? 0) + item.quantity);
    }

    const order = await prisma.$transaction(async (tx) => {
      let zoneNameSnapshot: string | null = 'Market Pickup Hub';
      let deliveryFeeCents = 0;
      let selectedCourier: { id: string; code: string; name: string } | null = null;

      if (data.fulfillmentType === FulfillmentType.DELIVERY) {
        if (!data.zoneId) {
          throw new AppError(400, 'Delivery zone is required for delivery orders');
        }
        const zone = await tx.deliveryZone.findUnique({ where: { id: data.zoneId } });
        if (!zone || !zone.isActive) {
          throw new AppError(400, 'Selected delivery zone is unavailable');
        }
        zoneNameSnapshot = zone.name;
        deliveryFeeCents = zone.feeCents;
      } else if (data.fulfillmentType === FulfillmentType.COURIER) {
        if (!data.courierServiceId) {
          throw new AppError(400, 'Courier service selection is required');
        }
        const courier = await tx.courierService.findUnique({
          where: { id: data.courierServiceId },
        });
        if (!courier || !courier.isActive) {
          throw new AppError(400, 'Selected courier service is unavailable');
        }
        selectedCourier = courier;
        zoneNameSnapshot = `Courier: ${courier.name}`;
        deliveryFeeCents = courier.baseRateCents;
      }

      const productIds = Array.from(qtyByProduct.keys());
      const products = await tx.product.findMany({
        where: {
          id: { in: productIds },
          isActive: true,
          deletedAt: null,
          store: { isActive: true, deletedAt: null },
        },
        include: {
          store: {
            select: {
              id: true,
              name: true,
              ownerId: true,
              deliveryMode: true,
              deliveryRadiusKm: true,
              commissionRateBps: true,
              latitude: true,
              longitude: true,
            },
          },
        },
      });

      if (products.length !== productIds.length) {
        throw new AppError(400, 'One or more products are unavailable or inactive');
      }

      // Prevent vendors from placing orders on their own store products
      for (const p of products) {
        if (p.store.ownerId === req.user!.id) {
          throw new AppError(
            403,
            `You cannot place an order for "${p.name}" from your own store`,
            'SELF_PURCHASE_FORBIDDEN',
          );
        }
      }

      // Enforce Vendor Delivery Mode & Radius Configuration for DELIVERY orders
      if (data.fulfillmentType === FulfillmentType.DELIVERY) {
        const checkedStores = new Set<string>();
        for (const p of products) {
          if (checkedStores.has(p.store.id)) continue;
          checkedStores.add(p.store.id);

          if (p.store.deliveryMode === 'PICKUP_ONLY') {
            throw new AppError(
              400,
              `"${p.store.name}" only supports Market Hub Pickup`,
              'PICKUP_ONLY_STORE',
            );
          }

          if (
            data.customerLat != null &&
            data.customerLng != null &&
            p.store.latitude != null &&
            p.store.longitude != null
          ) {
            const distKm = haversineKm(
              data.customerLat,
              data.customerLng,
              p.store.latitude,
              p.store.longitude,
            );
            if (distKm > p.store.deliveryRadiusKm) {
              throw new AppError(
                400,
                `"${p.store.name}" delivers within ${p.store.deliveryRadiusKm} km (your location is ${distKm} km away). Choose Pickup or Courier instead.`,
                'OUT_OF_DELIVERY_RADIUS',
              );
            }
          }
        }
      }

      // Enforce vendor max order quantity limit + atomic stock decrement
      for (const product of products) {
        const reqQty = qtyByProduct.get(product.id)!;
        if (product.maxOrderQty != null && reqQty > product.maxOrderQty) {
          throw new AppError(
            400,
            `Maximum order limit for "${product.name}" is ${product.maxOrderQty} ${product.unit}`,
            'MAX_ORDER_QTY_EXCEEDED',
          );
        }
        if (!product.trackInventory) continue;
        const updated = await tx.product.updateMany({
          where: {
            id: product.id,
            stockQty: { gte: reqQty },
            isActive: true,
            deletedAt: null,
          },
          data: {
            stockQty: { decrement: reqQty },
          },
        });

        if (updated.count === 0) {
          throw new AppError(
            409,
            `Insufficient stock for "${product.name}". Available: ${product.stockQty}`,
            'INSUFFICIENT_STOCK',
          );
        }
        await tx.stockMovement.create({
          data: {
            productId: product.id,
            delta: -reqQty,
            reason: 'ORDER_CHECKOUT',
            actorId: req.user!.id,
          },
        });
      }

      // Group items by storeId to create per-vendor sub-orders with commission split
      const storeCommissionBps = new Map<string, number>();
      for (const p of products) {
        storeCommissionBps.set(p.store.id, p.store.commissionRateBps);
      }
      const itemsByStore = new Map<
        string,
        Array<{
          productId: string;
          skuSnapshot: string;
          productNameSnapshot: string;
          unitSnapshot: string;
          unitPriceCents: number;
          quantity: number;
          hsnSnapshot: string | null;
          taxRateBps: number;
          taxCents: number;
          lineTotalCents: number;
        }>
      >();

      let subtotalCents = 0;
      let totalTaxCents = 0;
      for (const product of products) {
        const quantity = qtyByProduct.get(product.id)!;
        const lineTotalCents = product.priceCents * quantity;
        const taxRateBps = product.taxRateBps ?? 500;
        const lineTaxCents = Math.round((lineTotalCents * taxRateBps) / 10000);
        subtotalCents += lineTotalCents;
        totalTaxCents += lineTaxCents;

        const list = itemsByStore.get(product.storeId) ?? [];
        list.push({
          productId: product.id,
          skuSnapshot: product.sku,
          productNameSnapshot: product.name,
          unitSnapshot: product.unit,
          unitPriceCents: product.priceCents,
          quantity,
          hsnSnapshot: product.hsnCode ?? null,
          taxRateBps,
          taxCents: lineTaxCents,
          lineTotalCents,
        });
        itemsByStore.set(product.storeId, list);
      }

      let discountCents = 0;
      let appliedCouponCode: string | null = null;
      if (data.couponCode?.trim()) {
        const codeUpper = data.couponCode.trim().toUpperCase();
        const coupon = await tx.coupon.findUnique({ where: { code: codeUpper } });
        if (
          !coupon ||
          !coupon.isActive ||
          (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) ||
          coupon.usedCount >= coupon.maxUses
        ) {
          throw new AppError(400, 'Promo code is invalid or expired');
        }
        if (coupon.paymentMethod && coupon.paymentMethod !== data.paymentMethod) {
          throw new AppError(
            400,
            `${codeUpper} is valid only on ${coupon.paymentMethod.replace(/_/g, ' ')} payments`,
          );
        }
        if (coupon.storeId && !itemsByStore.has(coupon.storeId)) {
          throw new AppError(400, `${codeUpper} is valid only for items from its issuing store`);
        }
        if (subtotalCents < coupon.minOrderCents) {
          throw new AppError(
            400,
            `Minimum order of $${(coupon.minOrderCents / 100).toFixed(2)} required for ${codeUpper}`,
          );
        }
        discountCents =
          coupon.discountType === DiscountType.PERCENT
            ? Math.round((subtotalCents * coupon.discountValue) / 100)
            : Math.min(subtotalCents, coupon.discountValue);
        appliedCouponCode = coupon.code;
        await tx.coupon.update({
          where: { id: coupon.id },
          data: { usedCount: { increment: 1 } },
        });
      }

      const totalCents = Math.max(0, subtotalCents - discountCents) + totalTaxCents + deliveryFeeCents;
      const orderNumber = `LM-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
      const invoiceNumber = `INV-${orderNumber}`;

      const clientIp = getClientIp(req);
      const deliveryOtpCode =
        data.fulfillmentType === FulfillmentType.DELIVERY
          ? String(crypto.randomInt(100000, 999999))
          : null;
      const deliveryOtpHash = deliveryOtpCode
        ? await bcrypt.hash(deliveryOtpCode, 8)
        : null;

      if (data.slotId) {
        const slotBooked = await tx.deliverySlot.updateMany({
          where: { id: data.slotId, isActive: true },
          data: { bookedCount: { increment: 1 } },
        });
        if (slotBooked.count === 0) {
          throw new AppError(400, 'Selected delivery slot is unavailable');
        }
      }

      const createdOrder = await tx.order.create({
        data: {
          orderNumber,
          customerId: req.user!.id,
          zoneId: data.zoneId ?? null,
          slotId: data.slotId ?? null,
          scheduledFor: data.scheduledFor ? new Date(data.scheduledFor) : null,
          zoneNameSnapshot,
          fulfillmentType: data.fulfillmentType,
          paymentMethod: data.paymentMethod,
          subtotalCents,
          discountCents,
          taxCents: totalTaxCents,
          couponCode: appliedCouponCode,
          invoiceNumber,
          deliveryFeeCents,
          totalCents,
          status: OrderStatus.PENDING,
          deliveryAddress: data.deliveryAddress?.trim() ?? null,
          customerLat: data.customerLat ?? null,
          customerLng: data.customerLng ?? null,
          notes: data.notes?.trim() ?? null,
          deliveryOtpCode,
          deliveryOtpHash,
          createdById: req.user!.id,
          createdByIp: clientIp,
          updatedById: req.user!.id,
          updatedByIp: clientIp,
          vendorOrders: {
            create: Array.from(itemsByStore.entries()).map(([storeId, items]) => {
              const voSubtotal = items.reduce((sum, i) => sum + i.lineTotalCents, 0);
              const voTaxCents = items.reduce((sum, i) => sum + i.taxCents, 0);
              const bps = storeCommissionBps.get(storeId) ?? 1000;
              const platformFeeCents = Math.round((voSubtotal * bps) / 10000);
              const tcsCents = Math.round((voSubtotal * 50) / 10000); // 0.5% GST TCS
              const tdsCents = Math.round((voSubtotal * 10) / 10000); // 0.1% Income Tax TDS
              const vendorNetCents = Math.max(
                0,
                voSubtotal - platformFeeCents - tcsCents - tdsCents,
              );
              return {
                storeId,
                status: VendorOrderStatus.PENDING,
                subtotalCents: voSubtotal,
                taxCents: voTaxCents,
                platformFeeCents,
                tcsCents,
                tdsCents,
                vendorNetCents,
                createdById: req.user!.id,
                createdByIp: clientIp,
                updatedById: req.user!.id,
                updatedByIp: clientIp,
                items: {
                  create: items.map((item) => ({
                    ...item,
                    createdById: req.user!.id,
                    createdByIp: clientIp,
                  })),
                },
              };
            }),
          },
        },
        include: {
          payments: true,
          courierShipment: {
            include: { courierService: true },
          },
          vendorOrders: {
            include: {
              store: { select: { id: true, name: true, stallNumber: true } },
              items: true,
            },
          },
        },
      });

      if (selectedCourier) {
        const trackingNumber = `TRK-${selectedCourier.code.slice(0, 4)}-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
        const shipment = await tx.courierShipment.create({
          data: {
            orderId: createdOrder.id,
            courierServiceId: selectedCourier.id,
            trackingNumber,
            status: CourierShipmentStatus.LABEL_CREATED,
            lastLocation: 'LocalMarket Dispatch Hub',
            createdById: req.user!.id,
            createdByIp: clientIp,
            updatedById: req.user!.id,
            updatedByIp: clientIp,
          },
          include: { courierService: true },
        });
        (createdOrder as typeof createdOrder & { courierShipment: typeof shipment }).courierShipment =
          shipment;
      }

      const gateway: PaymentGateway =
        data.paymentMethod === PaymentMethod.UPI
          ? PaymentGateway.UPI_INTENT
          : data.paymentMethod === PaymentMethod.CARD ||
              data.paymentMethod === PaymentMethod.NET_BANKING
            ? PaymentGateway.RAZORPAY
            : PaymentGateway.OFFLINE;

      const cfg = await getPlatformConfig();
      const amountDecimal = (totalCents / 100).toFixed(2);
      const upiDeepLink =
        data.paymentMethod === PaymentMethod.UPI && cfg.merchantUpiVpa
          ? `upi://pay?pa=${encodeURIComponent(cfg.merchantUpiVpa)}&pn=${encodeURIComponent(cfg.marketName)}&am=${amountDecimal}&tr=${orderNumber}&cu=${encodeURIComponent(cfg.currency)}`
          : null;

      let initialPaymentStatus: PaymentStatus =
        gateway === PaymentGateway.OFFLINE
          ? PaymentStatus.PENDING
          : PaymentStatus.INITIATED;

      if (data.paymentMethod === PaymentMethod.WALLET) {
        const debited = await tx.user.updateMany({
          where: {
            id: req.user!.id,
            walletBalanceCents: { gte: totalCents },
          },
          data: { walletBalanceCents: { decrement: totalCents } },
        });
        if (debited.count === 0) {
          throw new AppError(400, 'Insufficient wallet balance', 'INSUFFICIENT_WALLET');
        }
        await tx.walletTransaction.create({
          data: {
            userId: req.user!.id,
            amountCents: -totalCents,
            kind: 'DEBIT',
            reference: orderNumber,
            createdById: req.user!.id,
            createdByIp: clientIp,
          },
        });
        initialPaymentStatus = PaymentStatus.CAPTURED;
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId: createdOrder.id,
          fromStatus: null,
          toStatus: OrderStatus.PENDING,
          actorId: req.user!.id,
          note: 'Order created',
        },
      });

      await tx.notification.create({
        data: {
          userId: req.user!.id,
          title: `Order Placed (${orderNumber})`,
          message: `Your order ${orderNumber} has been placed and sent to the store for acceptance.`,
          channel: 'IN_APP',
        },
      });

      const notifiedOwnerIds = new Set<string>();
      for (const p of products) {
        if (notifiedOwnerIds.has(p.store.ownerId)) continue;
        notifiedOwnerIds.add(p.store.ownerId);
        await tx.notification.create({
          data: {
            userId: p.store.ownerId,
            title: `New Order ${orderNumber} — Action Required`,
            message: `New order ${orderNumber} for ${p.store.name}. Open Vendor Portal → Store Orders to accept.`,
            channel: 'IN_APP',
          },
        });
      }

      const paymentTx = await tx.paymentTransaction.create({
        data: {
          orderId: createdOrder.id,
          gateway,
          method: data.paymentMethod,
          amountCents: totalCents,
          currency: cfg.currency,
          status: initialPaymentStatus,
          upiVpa: data.upiVpa?.trim() || null,
          upiDeepLink,
          gatewayOrderId: `GW-${orderNumber}`,
          idempotencyKey: `IDEMP-${createdOrder.id}`,
          createdById: req.user!.id,
          createdByIp: clientIp,
          updatedById: req.user!.id,
          updatedByIp: clientIp,
        },
      });

      await auditFromRequest(
        req,
        {
          action: 'ORDER.PLACED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'Order',
          targetId: createdOrder.id,
          newValues: {
            orderNumber: createdOrder.orderNumber,
            totalCents: createdOrder.totalCents,
            fulfillmentType: createdOrder.fulfillmentType,
            paymentMethod: createdOrder.paymentMethod,
            gateway: paymentTx.gateway,
          },
          metadata: {
            vendorCount: createdOrder.vendorOrders.length,
            paymentTransactionId: paymentTx.id,
          },
        },
        tx,
      );

      return { ...createdOrder, payments: [paymentTx] };
    });

    res.status(201).json({ order });
  } catch (err) {
    next(err);
  }
});

router.get('/products/:productId/reviews', async (req, res, next) => {
  try {
    const reviews = await prisma.review.findMany({
      where: { productId: req.params.productId },
      orderBy: { updatedAt: 'desc' },
      include: {
        customer: { select: { id: true, fullName: true } },
      },
    });
    res.json({ reviews });
  } catch (err) {
    next(err);
  }
});

router.post('/products/:productId/reviews', async (req, res, next) => {
  try {
    if (req.user!.role !== UserRole.CUSTOMER) {
      throw new AppError(403, 'Only customers can submit product ratings and reviews');
    }
    const schema = z.object({
      rating: z.number().int().min(1).max(5),
      comment: z.string().max(600).optional().nullable(),
    });
    const data = schema.parse(req.body);

    const product = await prisma.product.findUnique({
      where: { id: req.params.productId },
      select: { id: true, storeId: true, name: true, deletedAt: true },
    });
    if (!product || product.deletedAt) {
      throw new AppError(404, 'Product not found');
    }

    const review = await prisma.$transaction(async (tx) => {
      const existing = await tx.review.findUnique({
        where: {
          productId_customerId: {
            productId: product.id,
            customerId: req.user!.id,
          },
        },
      });

      const saved = existing
        ? await tx.review.update({
            where: { id: existing.id },
            data: {
              rating: data.rating,
              comment: data.comment?.trim() || null,
              updatedById: req.user!.id,
              updatedByIp: getClientIp(req),
              version: { increment: 1 },
            },
            include: { customer: { select: { id: true, fullName: true } } },
          })
        : await tx.review.create({
            data: {
              productId: product.id,
              storeId: product.storeId,
              customerId: req.user!.id,
              rating: data.rating,
              comment: data.comment?.trim() || null,
              createdById: req.user!.id,
              createdByIp: getClientIp(req),
              updatedById: req.user!.id,
              updatedByIp: getClientIp(req),
            },
            include: { customer: { select: { id: true, fullName: true } } },
          });

      await auditFromRequest(
        req,
        {
          action: 'REVIEW.SUBMITTED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'Review',
          targetId: saved.id,
          previousValues: existing
            ? { rating: existing.rating, comment: existing.comment }
            : null,
          newValues: { rating: saved.rating, comment: saved.comment, productId: product.id },
        },
        tx,
      );

      return saved;
    });

    res.status(201).json({ review });
  } catch (err) {
    next(err);
  }
});

router.post('/orders/:orderId/cancel', async (req, res, next) => {
  try {
    const order = await prisma.order.findUnique({
      where: { id: req.params.orderId },
      include: {
        vendorOrders: {
          include: { items: true },
        },
      },
    });

    if (!order) {
      throw new AppError(404, 'Order not found');
    }
    if (order.customerId !== req.user!.id && req.user!.role !== UserRole.ADMIN) {
      throw new AppError(403, 'You cannot cancel this order');
    }
    if (order.status !== OrderStatus.PENDING) {
      throw new AppError(400, 'Only pending orders can be cancelled');
    }

    const cancelled = await prisma.$transaction(async (tx) => {
      for (const vo of order.vendorOrders) {
        for (const item of vo.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stockQty: { increment: item.quantity } },
          });
        }
      }

      await tx.vendorOrder.updateMany({
        where: { orderId: order.id },
        data: {
          status: VendorOrderStatus.CANCELLED,
          updatedById: req.user!.id,
          updatedByIp: getClientIp(req),
        },
      });

      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.CANCELLED,
          updatedById: req.user!.id,
          updatedByIp: getClientIp(req),
          version: { increment: 1 },
        },
      });

      await auditFromRequest(
        req,
        {
          action: 'ORDER.CANCELLED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'Order',
          targetId: order.id,
          previousValues: { status: order.status },
          newValues: { status: OrderStatus.CANCELLED },
        },
        tx,
      );

      return updatedOrder;
    });

    res.json({ order: cancelled });
  } catch (err) {
    next(err);
  }
});

router.post('/payments/confirm', async (req, res, next) => {
  try {
    const schema = z.object({
      transactionId: z.string().uuid(),
      gatewayPaymentId: z.string().max(120).optional(),
      upiVpa: z.string().max(80).optional().nullable(),
    });
    const data = schema.parse(req.body);

    const existing = await prisma.paymentTransaction.findUnique({
      where: { id: data.transactionId },
      include: { order: { select: { id: true, customerId: true, orderNumber: true } } },
    });

    if (!existing) {
      throw new AppError(404, 'Payment transaction not found');
    }
    if (existing.order.customerId !== req.user!.id && req.user!.role !== UserRole.ADMIN) {
      throw new AppError(403, 'Unauthorized payment confirmation');
    }
    if (existing.status === PaymentStatus.CAPTURED) {
      res.json({ payment: existing });
      return;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const payment = await tx.paymentTransaction.update({
        where: { id: existing.id },
        data: {
          status: PaymentStatus.CAPTURED,
          gatewayPaymentId:
            data.gatewayPaymentId?.trim() || `PAY-${Date.now().toString().slice(-8)}`,
          ...(data.upiVpa ? { upiVpa: data.upiVpa.trim() } : {}),
          updatedById: req.user!.id,
          updatedByIp: getClientIp(req),
          version: { increment: 1 },
        },
      });

      await auditFromRequest(
        req,
        {
          action: 'PAYMENT.CAPTURED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'PaymentTransaction',
          targetId: payment.id,
          previousValues: { status: existing.status },
          newValues: {
            status: payment.status,
            gateway: payment.gateway,
            gatewayPaymentId: payment.gatewayPaymentId,
          },
          metadata: { orderNumber: existing.order.orderNumber },
        },
        tx,
      );

      return payment;
    });

    res.json({ payment: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/orders/mine', async (req, res, next) => {
  try {
    const orders = await prisma.order.findMany({
      where: { customerId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      include: {
        payments: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
        substitutions: true,
        courierShipment: {
          include: { courierService: true },
        },
        deliveryPartner: {
          select: {
            fullName: true,
            phone: true,
            deliveryProfile: { select: { vehicleType: true, vehicleNumber: true } },
          },
        },
        vendorOrders: {
          include: {
            store: { select: { id: true, name: true, stallNumber: true } },
            items: true,
            returnRequest: true,
          },
        },
      },
    });
    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

router.post('/wishlist/:productId/toggle', async (req, res, next) => {
  try {
    if (req.user!.role === UserRole.VENDOR) {
      throw new AppError(403, 'Vendor accounts cannot use customer wishlist');
    }
    const productId = String(req.params.productId);
    const existing = await prisma.wishlistItem.findUnique({
      where: {
        customerId_productId: {
          customerId: req.user!.id,
          productId,
        },
      },
    });

    if (existing) {
      await prisma.wishlistItem.delete({ where: { id: existing.id } });
      res.json({ saved: false });
      return;
    }

    await prisma.wishlistItem.create({
      data: {
        customerId: req.user!.id,
        productId,
        createdByIp: getClientIp(req),
      },
    });
    res.json({ saved: true });
  } catch (err) {
    next(err);
  }
});

router.post('/coupons/validate', async (req, res, next) => {
  try {
    const { code, subtotalCents, paymentMethod, storeIds } = z
      .object({
        code: z.string().min(2).max(40),
        subtotalCents: z.number().int().min(0),
        paymentMethod: z.nativeEnum(PaymentMethod).optional().nullable(),
        storeIds: z.array(z.string().uuid()).optional(),
      })
      .parse(req.body);

    const upper = code.trim().toUpperCase();
    const coupon = await prisma.coupon.findUnique({ where: { code: upper } });
    if (
      !coupon ||
      !coupon.isActive ||
      (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) ||
      coupon.usedCount >= coupon.maxUses
    ) {
      throw new AppError(400, 'Promo code is invalid or expired');
    }
    if (coupon.paymentMethod && paymentMethod && coupon.paymentMethod !== paymentMethod) {
      throw new AppError(
        400,
        `${upper} is valid only for ${coupon.paymentMethod.replace(/_/g, ' ')} payments`,
      );
    }
    if (coupon.storeId && storeIds && !storeIds.includes(coupon.storeId)) {
      throw new AppError(400, `${upper} applies only to items from its issuing store`);
    }
    if (subtotalCents < coupon.minOrderCents) {
      throw new AppError(
        400,
        `Minimum order of $${(coupon.minOrderCents / 100).toFixed(2)} required`,
      );
    }

    const discountCents =
      coupon.discountType === DiscountType.PERCENT
        ? Math.round((subtotalCents * coupon.discountValue) / 100)
        : Math.min(subtotalCents, coupon.discountValue);

    res.json({
      valid: true,
      code: coupon.code,
      description: coupon.description,
      discountCents,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/return-policy', async (_req, res, next) => {
  try {
    const cfg = await getPlatformConfig();
    res.json({
      policy: {
        title: `${cfg.marketName} Return & Freshness Policy`,
        perishableWindowHours: cfg.perishableReturnHours,
        nonPerishableWindowDays: cfg.nonPerishableReturnDays,
        summary: cfg.returnPolicySummary,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/pages', async (_req, res, next) => {
  try {
    const pages = await prisma.contentPage.findMany({
      where: { isPublished: true },
      orderBy: { slug: 'asc' },
    });
    res.json({ pages });
  } catch (err) {
    next(err);
  }
});

router.post('/orders/:orderId/returns', async (req, res, next) => {
  try {
    const schema = z.object({
      vendorOrderId: z.string().uuid(),
      reason: z.nativeEnum(ReturnReason),
      description: z.string().max(600).optional().nullable(),
      refundAmountCents: z.number().int().positive().optional(),
    });
    const data = schema.parse(req.body);
    const orderId = String(req.params.orderId);

    const vendorOrder = await prisma.vendorOrder.findUnique({
      where: { id: data.vendorOrderId },
      include: {
        order: true,
        returnRequest: true,
      },
    });

    if (!vendorOrder || vendorOrder.orderId !== orderId) {
      throw new AppError(404, 'Vendor order not found');
    }
    if (vendorOrder.order.customerId !== req.user!.id && req.user!.role !== UserRole.ADMIN) {
      throw new AppError(403, 'Unauthorized return request');
    }
    if (
      vendorOrder.status !== VendorOrderStatus.DELIVERED &&
      vendorOrder.order.status !== OrderStatus.COMPLETED
    ) {
      throw new AppError(400, 'Returns can only be requested after delivery is completed');
    }
    if (vendorOrder.returnRequest) {
      throw new AppError(409, 'A return request already exists for this stall order');
    }

    const refundAmountCents = Math.min(
      data.refundAmountCents ?? vendorOrder.subtotalCents,
      vendorOrder.subtotalCents,
    );
    const clientIp = getClientIp(req);

    const created = await prisma.$transaction(async (tx) => {
      const rr = await tx.returnRequest.create({
        data: {
          orderId,
          vendorOrderId: vendorOrder.id,
          storeId: vendorOrder.storeId,
          customerId: req.user!.id,
          reason: data.reason,
          description: data.description?.trim() || null,
          refundAmountCents,
          status: ReturnStatus.REQUESTED,
          createdById: req.user!.id,
          createdByIp: clientIp,
          updatedById: req.user!.id,
          updatedByIp: clientIp,
        },
      });

      await auditFromRequest(
        req,
        {
          action: 'RETURN.REQUESTED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'ReturnRequest',
          targetId: rr.id,
          newValues: {
            reason: rr.reason,
            refundAmountCents: rr.refundAmountCents,
            vendorOrderId: rr.vendorOrderId,
          },
        },
        tx,
      );

      return rr;
    });

    res.status(201).json({ returnRequest: created });
  } catch (err) {
    next(err);
  }
});

router.get(
  '/orders/fulfillment',
  requireRoles(UserRole.STAFF, UserRole.ADMIN),
  async (_req, res, next) => {
    try {
      const orders = await prisma.order.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: {
          customer: { select: { fullName: true, email: true, phone: true } },
          courierShipment: { include: { courierService: true } },
          vendorOrders: {
            include: {
              store: { select: { id: true, name: true, stallNumber: true } },
              items: true,
            },
          },
        },
      });
      res.json({ orders });
    } catch (err) {
      next(err);
    }
  },
);

export default router;
