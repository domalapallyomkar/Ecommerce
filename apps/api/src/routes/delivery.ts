import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  AuditOutcome,
  CourierShipmentStatus,
  FulfillmentType,
  OrderStatus,
  PaymentStatus,
  UserRole,
  VehicleType,
  VendorOrderStatus,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { getPlatformConfig } from '../lib/config';
import { auditFromRequest } from '../lib/audit';
import {
  requireAuth,
  requirePasswordChanged,
  requireRoles,
} from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { authRateLimiter, getClientIp } from '../middleware/security';

const router = Router();

router.use(
  requireAuth,
  requirePasswordChanged,
  requireRoles(UserRole.DELIVERY_PARTNER, UserRole.ADMIN, UserRole.STAFF),
);

const SAFE_ORDER_SELECT = {
  id: true,
  orderNumber: true,
  fulfillmentType: true,
  paymentMethod: true,
  subtotalCents: true,
  deliveryFeeCents: true,
  totalCents: true,
  status: true,
  deliveryAddress: true,
  zoneNameSnapshot: true,
  notes: true,
  deliveryPartnerId: true,
  assignedAt: true,
  deliveryOtpVerifiedAt: true,
  createdAt: true,
  customer: { select: { fullName: true, phone: true, email: true } },
  deliveryPartner: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      deliveryProfile: { select: { vehicleType: true, vehicleNumber: true } },
    },
  },
  vendorOrders: {
    include: {
      store: { select: { name: true, stallNumber: true } },
      items: { select: { productNameSnapshot: true, quantity: true, unitSnapshot: true } },
    },
  },
} as const;

router.get('/orders', async (req, res, next) => {
  try {
    const isAdminOrStaff =
      req.user!.role === UserRole.ADMIN || req.user!.role === UserRole.STAFF;

    const [availableOrders, myDeliveries, profile] = await Promise.all([
      prisma.order.findMany({
        where: {
          fulfillmentType: FulfillmentType.DELIVERY,
          deliveryPartnerId: null,
          status: { in: [OrderStatus.PENDING, OrderStatus.IN_PROGRESS] },
          vendorOrders: {
            some: {
              store: {
                deliveryMode: { in: ['PLATFORM_FLEET', 'BOTH'] },
              },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
        select: SAFE_ORDER_SELECT,
      }),
      prisma.order.findMany({
        where: isAdminOrStaff
          ? { fulfillmentType: FulfillmentType.DELIVERY, deliveryPartnerId: { not: null } }
          : { fulfillmentType: FulfillmentType.DELIVERY, deliveryPartnerId: req.user!.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: SAFE_ORDER_SELECT,
      }),
      req.user!.role === UserRole.DELIVERY_PARTNER
        ? prisma.deliveryPartnerProfile.findUnique({ where: { userId: req.user!.id } })
        : Promise.resolve(null),
    ]);

    res.json({ availableOrders, myDeliveries, profile });
  } catch (err) {
    next(err);
  }
});

router.post('/profile', async (req, res, next) => {
  try {
    const userRecord = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { emailVerified: true, phoneVerified: true, authProvider: true },
    });
    if (
      userRecord &&
      userRecord.authProvider !== 'ADMIN_PROVISIONED' &&
      !userRecord.emailVerified &&
      !userRecord.phoneVerified &&
      req.user!.role !== UserRole.ADMIN
    ) {
      throw new AppError(
        403,
        'Verify your OTP before submitting delivery partner details',
        'OTP_VERIFICATION_REQUIRED',
      );
    }

    const data = z
      .object({
        vehicleType: z.nativeEnum(VehicleType),
        vehicleNumber: z.string().min(2).max(30),
        licenseNumber: z.string().max(40).optional().nullable(),
      })
      .parse(req.body);

    const cfg = await getPlatformConfig();
    const clientIp = getClientIp(req);

    const profile = await prisma.deliveryPartnerProfile.upsert({
      where: { userId: req.user!.id },
      update: {
        vehicleType: data.vehicleType,
        vehicleNumber: data.vehicleNumber.trim().toUpperCase(),
        licenseNumber: data.licenseNumber?.trim() || null,
        updatedById: req.user!.id,
        updatedByIp: clientIp,
        version: { increment: 1 },
      },
      create: {
        userId: req.user!.id,
        vehicleType: data.vehicleType,
        vehicleNumber: data.vehicleNumber.trim().toUpperCase(),
        licenseNumber: data.licenseNumber?.trim() || null,
        monthlyBaseSalaryCents: cfg.defaultBaseSalaryCents,
        perDeliveryFeeCents: cfg.defaultPerDeliveryCents,
        isAvailable: true,
        isVerified: false,
        createdById: req.user!.id,
        createdByIp: clientIp,
        updatedById: req.user!.id,
        updatedByIp: clientIp,
      },
    });

    await auditFromRequest(req, {
      action: 'DELIVERY_PARTNER.PROFILE_COMPLETED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'DeliveryPartnerProfile',
      targetId: profile.id,
      newValues: {
        vehicleType: profile.vehicleType,
        vehicleNumber: profile.vehicleNumber,
      },
    });

    res.status(201).json({ profile });
  } catch (err) {
    next(err);
  }
});

router.patch('/availability', async (req, res, next) => {
  try {
    const { isAvailable } = z.object({ isAvailable: z.boolean() }).parse(req.body);
    const profile = await prisma.deliveryPartnerProfile.update({
      where: { userId: req.user!.id },
      data: {
        isAvailable,
        updatedById: req.user!.id,
        updatedByIp: getClientIp(req),
        version: { increment: 1 },
      },
    });
    res.json({ profile });
  } catch (err) {
    next(err);
  }
});

router.post('/orders/:orderId/claim', async (req, res, next) => {
  try {
    const orderId = String(req.params.orderId);
    const clientIp = getClientIp(req);
    const order = await prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: {
          id: orderId,
          fulfillmentType: FulfillmentType.DELIVERY,
          deliveryPartnerId: null,
          status: { in: [OrderStatus.PENDING, OrderStatus.IN_PROGRESS] },
        },
        data: {
          deliveryPartnerId: req.user!.id,
          assignedAt: new Date(),
          status: OrderStatus.IN_PROGRESS,
          updatedById: req.user!.id,
          updatedByIp: clientIp,
          version: { increment: 1 },
        },
      });

      if (claimed.count === 0) {
        throw new AppError(409, 'Order is no longer available to claim');
      }

      const [updated, custRef] = await Promise.all([
        tx.order.findUnique({
          where: { id: orderId },
          select: SAFE_ORDER_SELECT,
        }),
        tx.order.findUnique({
          where: { id: orderId },
          select: { customerId: true, orderNumber: true },
        }),
      ]);

      if (custRef) {
        await tx.notification.create({
          data: {
            userId: custRef.customerId,
            title: `Out for Delivery (${custRef.orderNumber})`,
            message: `Your order ${custRef.orderNumber} has been picked up and is out for delivery.`,
            channel: 'IN_APP',
          },
        });
      }

      await auditFromRequest(
        req,
        {
          action: 'DELIVERY.ORDER_CLAIMED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'Order',
          targetId: orderId,
          newValues: { deliveryPartnerId: req.user!.id },
        },
        tx,
      );

      return updated;
    });

    res.json({ order });
  } catch (err) {
    next(err);
  }
});

router.post('/orders/:orderId/complete', authRateLimiter, async (req, res, next) => {
  try {
    const orderId = String(req.params.orderId);
    const { otpCode } = z
      .object({
        otpCode: z.string().regex(/^\d{6}$/, 'Enter the 6-digit customer delivery OTP'),
      })
      .parse(req.body);

    const order = await prisma.order.findUnique({
      where: { id: orderId },
    });

    if (!order) {
      throw new AppError(404, 'Order not found');
    }
    if (order.fulfillmentType !== FulfillmentType.DELIVERY) {
      throw new AppError(400, 'Pickup orders do not use delivery partner OTP');
    }
    if (
      req.user!.role === UserRole.DELIVERY_PARTNER &&
      order.deliveryPartnerId !== req.user!.id
    ) {
      throw new AppError(403, 'This delivery is not assigned to you');
    }
    if (order.status === OrderStatus.COMPLETED) {
      throw new AppError(400, 'Order is already completed');
    }
    if (!order.deliveryOtpHash) {
      throw new AppError(400, 'No delivery OTP found for this order');
    }
    if (order.deliveryOtpAttempts >= 5) {
      throw new AppError(429, 'Maximum delivery OTP attempts exceeded. Contact support.');
    }

    const valid = await bcrypt.compare(otpCode, order.deliveryOtpHash);
    if (!valid) {
      await prisma.order.update({
        where: { id: order.id },
        data: { deliveryOtpAttempts: { increment: 1 } },
      });
      await auditFromRequest(req, {
        action: 'DELIVERY.OTP_FAILED',
        outcome: AuditOutcome.FAILURE,
        targetType: 'Order',
        targetId: order.id,
        metadata: { attempts: order.deliveryOtpAttempts + 1 },
      });
      throw new AppError(400, 'Invalid customer delivery OTP');
    }

    const clientIp = getClientIp(req);
    const completed = await prisma.$transaction(async (tx) => {
      await tx.vendorOrder.updateMany({
        where: {
          orderId: order.id,
          status: { not: VendorOrderStatus.CANCELLED },
        },
        data: {
          status: VendorOrderStatus.DELIVERED,
          updatedById: req.user!.id,
          updatedByIp: clientIp,
        },
      });

      await tx.paymentTransaction.updateMany({
        where: {
          orderId: order.id,
          status: PaymentStatus.PENDING,
        },
        data: {
          status: PaymentStatus.CAPTURED,
          updatedById: req.user!.id,
          updatedByIp: clientIp,
        },
      });

      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.COMPLETED,
          deliveryOtpVerifiedAt: new Date(),
          updatedById: req.user!.id,
          updatedByIp: clientIp,
          version: { increment: 1 },
        },
        select: SAFE_ORDER_SELECT,
      });

      await auditFromRequest(
        req,
        {
          action: 'DELIVERY.OTP_VERIFIED_COMPLETED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'Order',
          targetId: order.id,
          previousValues: { status: order.status },
          newValues: { status: OrderStatus.COMPLETED, deliveryOtpVerified: true },
        },
        tx,
      );

      await tx.notification.create({
        data: {
          userId: order.customerId,
          title: 'Order Delivered — Rate Your Items!',
          message: `Your order ${order.orderNumber} has been delivered. Tap My Orders to rate your items!`,
          channel: 'IN_APP',
        },
      });

      return updatedOrder;
    });

    res.json({ order: completed });
  } catch (err) {
    next(err);
  }
});

router.get('/shipments', async (_req, res, next) => {
  try {
    const shipments = await prisma.courierShipment.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        courierService: true,
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            deliveryAddress: true,
            totalCents: true,
            customer: { select: { fullName: true, phone: true } },
          },
        },
      },
    });
    res.json({ shipments });
  } catch (err) {
    next(err);
  }
});

router.patch('/shipments/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const data = z
      .object({
        status: z.nativeEnum(CourierShipmentStatus),
        lastLocation: z.string().max(120).optional().nullable(),
        notes: z.string().max(300).optional().nullable(),
      })
      .parse(req.body);

    const existing = await prisma.courierShipment.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'Courier shipment not found');

    const clientIp = getClientIp(req);
    const updated = await prisma.$transaction(async (tx) => {
      const shipment = await tx.courierShipment.update({
        where: { id },
        data: {
          status: data.status,
          ...(data.lastLocation !== undefined ? { lastLocation: data.lastLocation } : {}),
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
          ...(data.status === CourierShipmentStatus.PICKED_UP && !existing.shippedAt
            ? { shippedAt: new Date() }
            : {}),
          ...(data.status === CourierShipmentStatus.DELIVERED
            ? { deliveredAt: new Date() }
            : {}),
          updatedById: req.user!.id,
          updatedByIp: clientIp,
          version: { increment: 1 },
        },
        include: { courierService: true },
      });

      if (data.status === CourierShipmentStatus.DELIVERED) {
        await tx.vendorOrder.updateMany({
          where: {
            orderId: existing.orderId,
            status: { not: VendorOrderStatus.CANCELLED },
          },
          data: {
            status: VendorOrderStatus.DELIVERED,
            updatedById: req.user!.id,
            updatedByIp: clientIp,
          },
        });
        await tx.paymentTransaction.updateMany({
          where: { orderId: existing.orderId, status: PaymentStatus.PENDING },
          data: {
            status: PaymentStatus.CAPTURED,
            updatedById: req.user!.id,
            updatedByIp: clientIp,
          },
        });
        const completedOrder = await tx.order.update({
          where: { id: existing.orderId },
          data: {
            status: OrderStatus.COMPLETED,
            updatedById: req.user!.id,
            updatedByIp: clientIp,
            version: { increment: 1 },
          },
          select: { customerId: true, orderNumber: true },
        });
        await tx.notification.create({
          data: {
            userId: completedOrder.customerId,
            title: 'Order Delivered — Rate Your Items!',
            message: `Your order ${completedOrder.orderNumber} has been delivered. Tap My Orders to rate your items!`,
            channel: 'IN_APP',
          },
        });
      } else if (data.status !== CourierShipmentStatus.LABEL_CREATED) {
        await tx.order.update({
          where: { id: existing.orderId },
          data: {
            status: OrderStatus.IN_PROGRESS,
            updatedById: req.user!.id,
            updatedByIp: clientIp,
          },
        });
      }

      await auditFromRequest(
        req,
        {
          action: 'COURIER.SHIPMENT_UPDATED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'CourierShipment',
          targetId: shipment.id,
          previousValues: { status: existing.status, lastLocation: existing.lastLocation },
          newValues: { status: shipment.status, lastLocation: shipment.lastLocation },
        },
        tx,
      );

      return shipment;
    });

    res.json({ shipment: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
