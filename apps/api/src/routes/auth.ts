import crypto from 'crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import {
  AuthProvider,
  AuditOutcome,
  UserRole,
  UserStatus,
  VehicleType,
  VerificationChannel,
} from '@prisma/client';
import { prisma } from '../lib/prisma';
import { getPlatformConfig } from '../lib/config';
import { auditFromRequest } from '../lib/audit';
import { requireAuth, signAuthToken } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { authRateLimiter, getClientIp, normalizePhone } from '../middleware/security';

const router = Router();

const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/[0-9]/, 'Password must include at least one number');

const loginSchema = z
  .object({
    identifier: z.string().min(3).optional(),
    email: z.string().min(3).optional(),
    password: z.string().min(1),
  })
  .refine((d) => Boolean(d.identifier || d.email), {
    message: 'Email or mobile number is required',
  });

const registerSchema = z
  .object({
    email: z.string().email().optional().nullable(),
    phone: z.string().min(7).max(30).optional().nullable(),
    authProvider: z
      .enum(['LOCAL_EMAIL', 'LOCAL_PHONE', 'GOOGLE', 'APPLE'])
      .optional(),
    externalId: z.string().max(120).optional().nullable(),
    fullName: z.string().min(2).max(100),
    department: z.string().max(80).optional().nullable(),
    password: strongPasswordSchema,
  })
  .refine((d) => Boolean(d.email?.trim() || d.phone?.trim()), {
    message: 'Provide either an email address or a mobile number to register',
  });

const registerDeliverySchema = z.object({
  email: z.string().email().optional().nullable(),
  phone: z.string().min(7).max(30),
  fullName: z.string().min(2).max(100),
  password: strongPasswordSchema,
  vehicleType: z.nativeEnum(VehicleType).optional(),
  vehicleNumber: z.string().min(2).max(30).optional(),
  licenseNumber: z.string().max(40).optional().nullable(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: strongPasswordSchema,
});

router.post('/register', authRateLimiter, async (req, res, next) => {
  try {
    const data = registerSchema.parse(req.body);
    const normalizedEmail = data.email?.trim() ? data.email.trim().toLowerCase() : null;
    const normalizedPhone = data.phone?.trim() ? normalizePhone(data.phone) : null;
    const clientIp = getClientIp(req);

    if (normalizedPhone && normalizedPhone.replace(/\D/g, '').length < 7) {
      throw new AppError(400, 'Please enter a valid mobile number');
    }

    const provider: AuthProvider =
      data.authProvider ??
      (normalizedPhone && !normalizedEmail
        ? AuthProvider.LOCAL_PHONE
        : AuthProvider.LOCAL_EMAIL);

    const passwordHash = await bcrypt.hash(data.password, 10);
    const cfg = await getPlatformConfig();

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: normalizedEmail,
          phone: normalizedPhone,
          authProvider: provider,
          externalId: data.externalId?.trim() || null,
          fullName: data.fullName.trim(),
          department: data.department?.trim() || null,
          passwordHash,
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          mustChangePassword: false,
          createdByIp: clientIp,
          updatedByIp: clientIp,
        },
        select: {
          id: true,
          email: true,
          phone: true,
          authProvider: true,
          fullName: true,
          role: true,
          status: true,
          department: true,
          mustChangePassword: true,
          emailVerified: true,
          phoneVerified: true,
        },
      });

      await auditFromRequest(
        req,
        {
          actorId: created.id,
          actorEmailSnapshot: created.email || created.phone,
          actorRoleSnapshot: created.role,
          action: 'AUTH.CUSTOMER_REGISTERED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'User',
          targetId: created.id,
          newValues: {
            email: created.email,
            phone: created.phone,
            authProvider: created.authProvider,
            role: created.role,
          },
        },
        tx,
      );

      return created;
    });

    const token = signAuthToken(user.id, user.role);
    res.status(201).json({
      token,
      user: { ...user, ownedStores: [] },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/register-delivery-partner', authRateLimiter, async (req, res, next) => {
  try {
    const data = registerDeliverySchema.parse(req.body);
    const normalizedEmail = data.email?.trim() ? data.email.trim().toLowerCase() : null;
    const normalizedPhone = normalizePhone(data.phone);
    const clientIp = getClientIp(req);

    if (normalizedPhone.replace(/\D/g, '').length < 7) {
      throw new AppError(400, 'Please enter a valid mobile number');
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const cfg = await getPlatformConfig();

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: normalizedEmail,
          phone: normalizedPhone,
          authProvider: AuthProvider.LOCAL_PHONE,
          fullName: data.fullName.trim(),
          department: 'Fleet Delivery',
          passwordHash,
          role: UserRole.DELIVERY_PARTNER,
          status: UserStatus.ACTIVE,
          mustChangePassword: false,
          createdByIp: clientIp,
          updatedByIp: clientIp,
          ...(data.vehicleNumber
            ? {
                deliveryProfile: {
                  create: {
                    vehicleType: data.vehicleType ?? VehicleType.SCOOTER,
                    vehicleNumber: data.vehicleNumber.trim().toUpperCase(),
                    licenseNumber: data.licenseNumber?.trim() || null,
                    monthlyBaseSalaryCents: cfg.defaultBaseSalaryCents,
                    perDeliveryFeeCents: cfg.defaultPerDeliveryCents,
                    isAvailable: true,
                    isVerified: false,
                    createdByIp: clientIp,
                    updatedByIp: clientIp,
                  },
                },
              }
            : {}),
        },
        select: {
          id: true,
          email: true,
          phone: true,
          authProvider: true,
          fullName: true,
          role: true,
          status: true,
          department: true,
          mustChangePassword: true,
          emailVerified: true,
          phoneVerified: true,
          deliveryProfile: true,
        },
      });

      await auditFromRequest(
        req,
        {
          actorId: created.id,
          actorEmailSnapshot: created.email || created.phone,
          actorRoleSnapshot: created.role,
          action: 'AUTH.DELIVERY_PARTNER_REGISTERED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'User',
          targetId: created.id,
          newValues: {
            phone: created.phone,
            vehicleType: data.vehicleType ?? null,
            vehicleNumber: data.vehicleNumber ?? null,
          },
        },
        tx,
      );

      return created;
    });

    const token = signAuthToken(user.id, user.role);
    res.status(201).json({
      token,
      user: { ...user, ownedStores: [] },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', authRateLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const rawIdentifier = (parsed.identifier || parsed.email || '').trim();
    const isEmail = rawIdentifier.includes('@');
    const normalizedIdentifier = isEmail
      ? rawIdentifier.toLowerCase()
      : normalizePhone(rawIdentifier);

    const user = await prisma.user.findFirst({
      where: isEmail
        ? { email: normalizedIdentifier }
        : { phone: normalizedIdentifier },
      include: {
        deliveryProfile: true,
        ownedStores: {
          where: { deletedAt: null },
          select: {
            id: true,
            name: true,
            slug: true,
            vendorCategory: true,
            stallNumber: true,
            isActive: true,
          },
        },
      },
    });

    if (!user || user.deletedAt) {
      await auditFromRequest(req, {
        actorId: null,
        actorEmailSnapshot: normalizedIdentifier,
        actorRoleSnapshot: null,
        action: 'AUTH.LOGIN_FAILED',
        outcome: AuditOutcome.FAILURE,
        targetType: 'User',
        metadata: { reason: 'UNKNOWN_OR_DELETED_ACCOUNT' },
      });
      throw new AppError(401, 'Invalid credentials');
    }

    if (user.status !== UserStatus.ACTIVE) {
      await auditFromRequest(req, {
        actorId: user.id,
        actorEmailSnapshot: user.email || user.phone,
        actorRoleSnapshot: user.role,
        action: 'AUTH.LOGIN_DENIED',
        outcome: AuditOutcome.DENIED,
        targetType: 'User',
        targetId: user.id,
        metadata: { status: user.status },
      });
      throw new AppError(403, `Account is ${user.status.toLowerCase()}. Contact your administrator.`);
    }

    const valid = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!valid) {
      await auditFromRequest(req, {
        actorId: user.id,
        actorEmailSnapshot: user.email || user.phone,
        actorRoleSnapshot: user.role,
        action: 'AUTH.LOGIN_FAILED',
        outcome: AuditOutcome.FAILURE,
        targetType: 'User',
        targetId: user.id,
        metadata: { reason: 'INVALID_PASSWORD' },
      });
      throw new AppError(401, 'Invalid credentials');
    }

    const [token, cfg] = await Promise.all([
      Promise.resolve(signAuthToken(user.id, user.role)),
      prisma.platformConfig.findUnique({ where: { id: 'default' }, select: { currency: true, marketName: true } }),
    ]);

    await auditFromRequest(req, {
      actorId: user.id,
      actorEmailSnapshot: user.email || user.phone,
      actorRoleSnapshot: user.role,
      action: 'AUTH.LOGIN_SUCCESS',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'User',
      targetId: user.id,
    });

    res.json({
      token,
      platform: cfg ?? { currency: 'USD', marketName: 'LocalMarket Enterprise' },
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        authProvider: user.authProvider,
        fullName: user.fullName,
        role: user.role,
        status: user.status,
        department: user.department,
        mustChangePassword: user.mustChangePassword,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        deliveryProfile: user.deliveryProfile,
        ownedStores: user.ownedStores,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Google SSO Sign-In / Sign-Up (supports Google ID Token or Local Sandbox Google Chooser)
router.post('/google', authRateLimiter, async (req, res, next) => {
  try {
    const schema = z
      .object({
        idToken: z.string().min(10).optional(),
        email: z.string().email().optional(),
        fullName: z.string().min(1).max(100).optional(),
      })
      .refine((d) => Boolean(d.idToken || d.email), {
        message: 'Google ID token or email is required',
      });
    const parsed = schema.parse(req.body);

    let googleEmail = parsed.email?.toLowerCase().trim() || '';
    let googleName = parsed.fullName?.trim() || '';
    let googleSub: string | null = null;

    if (parsed.idToken) {
      const resp = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(parsed.idToken)}`,
      );
      if (!resp.ok) {
        throw new AppError(401, 'Invalid Google ID token');
      }
      const info = (await resp.json()) as {
        email?: string;
        email_verified?: string;
        name?: string;
        sub?: string;
      };
      if (!info.email) {
        throw new AppError(400, 'Google account did not provide an email address');
      }
      googleEmail = info.email.toLowerCase().trim();
      googleName = info.name?.trim() || googleEmail.split('@')[0];
      googleSub = info.sub || null;
    }

    if (!googleName) {
      googleName = googleEmail.split('@')[0] || 'Google User';
    }

    let user = await prisma.user.findUnique({
      where: { email: googleEmail },
      include: {
        deliveryProfile: true,
        ownedStores: {
          where: { deletedAt: null },
          select: { id: true, name: true, slug: true, stallNumber: true, isActive: true },
        },
      },
    });

    if (!user) {
      const randomSecret = crypto.randomBytes(24).toString('hex');
      const passwordHash = await bcrypt.hash(randomSecret, 10);
      const clientIp = getClientIp(req);
      user = await prisma.user.create({
        data: {
          email: googleEmail,
          fullName: googleName,
          authProvider: AuthProvider.GOOGLE,
          externalId: googleSub || `google-${googleEmail}`,
          role: UserRole.CUSTOMER,
          status: UserStatus.ACTIVE,
          passwordHash,
          mustChangePassword: false,
          emailVerified: true,
          createdByIp: clientIp,
          updatedByIp: clientIp,
        },
        include: {
          deliveryProfile: true,
          ownedStores: {
            where: { deletedAt: null },
            select: { id: true, name: true, slug: true, stallNumber: true, isActive: true },
          },
        },
      });
    } else if (user.status !== UserStatus.ACTIVE) {
      throw new AppError(403, `Account is ${user.status.toLowerCase()}. Contact your administrator.`);
    }

    const [token, cfg] = await Promise.all([
      Promise.resolve(signAuthToken(user.id, user.role)),
      prisma.platformConfig.findUnique({
        where: { id: 'default' },
        select: { currency: true, marketName: true },
      }),
    ]);

    await auditFromRequest(req, {
      actorId: user.id,
      actorEmailSnapshot: user.email,
      actorRoleSnapshot: user.role,
      action: 'AUTH.GOOGLE_SSO',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'User',
      targetId: user.id,
    });

    res.json({
      token,
      platform: cfg ?? { currency: 'USD', marketName: 'Kaimo Commerce' },
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        authProvider: user.authProvider,
        fullName: user.fullName,
        role: user.role,
        status: user.status,
        department: user.department,
        mustChangePassword: user.mustChangePassword,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        deliveryProfile: user.deliveryProfile,
        ownedStores: user.ownedStores,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        email: true,
        phone: true,
        authProvider: true,
        fullName: true,
        role: true,
        status: true,
        department: true,
        mustChangePassword: true,
        emailVerified: true,
        phoneVerified: true,
        deliveryProfile: true,
        createdAt: true,
        ownedStores: {
          where: { deletedAt: null },
          select: {
            id: true,
            name: true,
            slug: true,
            vendorCategory: true,
            stallNumber: true,
            isActive: true,
          },
        },
      },
    });

    if (!user) {
      throw new AppError(404, 'User not found');
    }

    const cfg = await prisma.platformConfig.findUnique({
      where: { id: 'default' },
      select: { currency: true, marketName: true },
    });

    res.json({
      user,
      platform: cfg ?? { currency: 'USD', marketName: 'LocalMarket Enterprise' },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
    const clientIp = getClientIp(req);

    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
    });

    if (!user) {
      throw new AppError(404, 'User not found');
    }

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw new AppError(400, 'Current password is incorrect');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          mustChangePassword: false,
          updatedById: user.id,
          updatedByIp: clientIp,
          version: { increment: 1 },
        },
      });

      await auditFromRequest(
        req,
        {
          action: 'AUTH.PASSWORD_CHANGED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'User',
          targetId: user.id,
          previousValues: { mustChangePassword: user.mustChangePassword },
          newValues: { mustChangePassword: false },
        },
        tx,
      );
    });

    res.json({ message: 'Password updated successfully', mustChangePassword: false });
  } catch (err) {
    next(err);
  }
});

router.post('/verification/send', requireAuth, authRateLimiter, async (req, res, next) => {
  try {
    const schema = z.object({
      channel: z.nativeEnum(VerificationChannel),
    });
    const { channel } = schema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { id: true, email: true, phone: true },
    });
    if (!user) throw new AppError(404, 'User not found');

    const target = channel === VerificationChannel.EMAIL ? user.email : user.phone;
    if (!target) {
      throw new AppError(
        400,
        channel === VerificationChannel.EMAIL
          ? 'No email address is registered on your account'
          : 'No mobile number is registered on your account',
      );
    }

    const code = String(crypto.randomInt(100000, 999999));
    const codeHash = await bcrypt.hash(code, 8);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await prisma.$transaction(async (tx) => {
      await tx.verificationToken.create({
        data: {
          userId: user.id,
          channel,
          target,
          codeHash,
          expiresAt,
          createdByIp: getClientIp(req),
        },
      });

      await auditFromRequest(
        req,
        {
          action: 'AUTH.VERIFICATION_SENT',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'User',
          targetId: user.id,
          metadata: { channel, target },
        },
        tx,
      );
    });

    res.json({
      message:
        channel === VerificationChannel.EMAIL
          ? `Verification code sent to ${target}`
          : `6-digit SMS OTP sent to ${target}`,
      channel,
      target,
      expiresInSeconds: 600,
      ...(process.env.NODE_ENV !== 'production' ? { devPreviewCode: code } : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/verification/verify', requireAuth, authRateLimiter, async (req, res, next) => {
  try {
    const schema = z.object({
      channel: z.nativeEnum(VerificationChannel),
      code: z.string().regex(/^\d{6}$/, 'Enter a 6-digit verification code'),
    });
    const { channel, code } = schema.parse(req.body);

    const tokenRecord = await prisma.verificationToken.findFirst({
      where: {
        userId: req.user!.id,
        channel,
        verifiedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!tokenRecord) {
      throw new AppError(400, 'No pending verification code found. Please request a new one.');
    }
    if (tokenRecord.expiresAt.getTime() < Date.now()) {
      throw new AppError(400, 'Verification code has expired. Please request a new one.');
    }
    if (tokenRecord.attempts >= 5) {
      throw new AppError(429, 'Maximum verification attempts exceeded. Request a new code.');
    }

    const valid = await bcrypt.compare(code, tokenRecord.codeHash);
    if (!valid) {
      await prisma.verificationToken.update({
        where: { id: tokenRecord.id },
        data: { attempts: { increment: 1 } },
      });
      await auditFromRequest(req, {
        action: 'AUTH.VERIFICATION_FAILED',
        outcome: AuditOutcome.FAILURE,
        targetType: 'User',
        targetId: req.user!.id,
        metadata: { channel, attempts: tokenRecord.attempts + 1 },
      });
      throw new AppError(400, 'Invalid verification code');
    }

    await prisma.$transaction(async (tx) => {
      await tx.verificationToken.update({
        where: { id: tokenRecord.id },
        data: { verifiedAt: new Date() },
      });

      await tx.user.update({
        where: { id: req.user!.id },
        data: {
          ...(channel === VerificationChannel.EMAIL
            ? { emailVerified: true }
            : { phoneVerified: true }),
          updatedById: req.user!.id,
          updatedByIp: getClientIp(req),
          version: { increment: 1 },
        },
      });

      await auditFromRequest(
        req,
        {
          action: 'AUTH.VERIFICATION_COMPLETED',
          outcome: AuditOutcome.SUCCESS,
          targetType: 'User',
          targetId: req.user!.id,
          newValues: {
            channel,
            verified: true,
          },
        },
        tx,
      );
    });

    res.json({ message: `${channel} verified successfully`, verified: true });
  } catch (err) {
    next(err);
  }
});

router.patch('/profile', requireAuth, async (req, res, next) => {
  try {
    const schema = z.object({
      fullName: z.string().min(2).max(100).optional(),
      department: z.string().max(80).optional().nullable(),
    });
    const data = schema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: { id: true, emailVerified: true, phoneVerified: true, authProvider: true },
    });
    if (!user) throw new AppError(404, 'User not found');

    if (
      user.authProvider !== AuthProvider.ADMIN_PROVISIONED &&
      !user.emailVerified &&
      !user.phoneVerified
    ) {
      throw new AppError(
        403,
        'Complete OTP verification before updating profile details',
        'OTP_VERIFICATION_REQUIRED',
      );
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(data.fullName ? { fullName: data.fullName.trim() } : {}),
        ...(data.department !== undefined ? { department: data.department?.trim() || null } : {}),
        updatedById: user.id,
        updatedByIp: getClientIp(req),
        version: { increment: 1 },
      },
      select: { id: true, fullName: true, department: true },
    });

    await auditFromRequest(req, {
      action: 'AUTH.PROFILE_UPDATED',
      outcome: AuditOutcome.SUCCESS,
      targetType: 'User',
      targetId: user.id,
      newValues: updated,
    });

    res.json({ user: updated });
  } catch (err) {
    next(err);
  }
});

export default router;
