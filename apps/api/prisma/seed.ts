import 'dotenv/config';
import { PrismaClient, UserRole, UserStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  await prisma.$executeRawUnsafe('PRAGMA foreign_keys = ON;');

  const adminHash = await bcrypt.hash('Admin@123456', 10);
  await prisma.user.upsert({
    where: { email: 'admin@localmarket.com' },
    update: { emailVerified: true },
    create: {
      email: 'admin@localmarket.com',
      fullName: 'Market Administrator',
      passwordHash: adminHash,
      role: UserRole.ADMIN,
      status: UserStatus.ACTIVE,
      emailVerified: true,
      mustChangePassword: false,
      department: 'Market Operations',
    },
  });

  const vendorHash = await bcrypt.hash('Vendor@123456', 10);
  const vendorUser = await prisma.user.upsert({
    where: { email: 'vendor@localmarket.com' },
    update: { emailVerified: true },
    create: {
      email: 'vendor@localmarket.com',
      fullName: 'Kaimo Demo Vendor',
      passwordHash: vendorHash,
      role: UserRole.VENDOR,
      status: UserStatus.ACTIVE,
      emailVerified: true,
      mustChangePassword: false,
      department: 'Merchant Partner',
    },
  });

  await prisma.vendorStore.upsert({
    where: { slug: 'kaimo-fresh-mart' },
    update: {},
    create: {
      name: 'Kaimo Fresh Mart',
      slug: 'kaimo-fresh-mart',
      vendorCategory: 'Groceries & Tiffins',
      ownerId: vendorUser.id,
    },
  });

  await prisma.platformConfig.upsert({
    where: { id: 'default' },
    update: {},
    create: {
      id: 'default',
      marketName: 'Kaimo Commerce',
      currency: 'INR',
      merchantUpiVpa: '',
      defaultCommissionBps: 1000,
      defaultMonthlyFeeCents: 4900,
      defaultBaseSalaryCents: 40000,
      defaultPerDeliveryCents: 300,
      defaultDeliveryRadiusKm: 10,
      perishableReturnHours: 24,
      nonPerishableReturnDays: 7,
      returnPolicySummary:
        'Perishable foods & fresh produce are eligible for return/refund within 24 hours; packaged & non-perishable goods within 7 days.',
    },
  });

  const standardPolicies = [
    {
      slug: 'return-refund-policy',
      title: 'Return & Refund Policy',
      body: `1. Fresh & Perishable Items (Tiffins, Produce, Dairy, Bakery): Eligible for return or instant refund within 24 hours of delivery if damaged, spoiled, missing, or incorrect.\n2. Non-Perishable & Packaged Goods: Eligible for return within 7 days of delivery in original unopened packaging.\n3. Refund Processing: Approved refunds are credited directly to your Kaimo Wallet or original payment method within 2-5 business days.\n4. How to Request: Open My Orders and click "Request Return" on any delivered item.`,
    },
    {
      slug: 'privacy-policy',
      title: 'Privacy Policy',
      body: `1. Data We Collect: Name, email/mobile number, delivery addresses, and order history solely to fulfill orders and provide customer support.\n2. Location Privacy: GPS coordinates are used only to show nearby serviceable shops and accurate delivery handover.\n3. Security: Passwords are encrypted, deliveries are secured with 6-digit OTPs, and we never sell personal data to third parties.`,
    },
    {
      slug: 'terms-of-service',
      title: 'Terms & Conditions',
      body: `1. Marketplace Role: Kaimo connects customers with verified neighborhood merchants and delivery partners.\n2. Order Limits & Pricing: Merchants may set per-order quantity limits. All prices include applicable taxes/GST shown at checkout.\n3. Account Integrity: Vendors cannot place orders on their own store or submit product ratings.`,
    },
    {
      slug: 'shipping-cancellation-policy',
      title: 'Shipping & Cancellation Policy',
      body: `1. Express & Scheduled Delivery: Orders can be placed for immediate Express delivery or scheduled for a preferred future date and slot.\n2. Handover Verification: Doorstep deliveries are verified with a 6-digit Customer Delivery OTP.\n3. Cancellation: Orders in PENDING status can be cancelled directly from My Orders with automatic stock restoration and wallet refund if prepaid.`,
    },
    {
      slug: 'grievance-officer',
      title: 'Grievance & Consumer Protection',
      body: `In accordance with Consumer Protection (E-Commerce) Rules:\n- Grievance Support Desk: Available 24/7 via Support Desk (/support)\n- Acknowledgement SLA: Within 48 hours of ticket submission\n- Resolution SLA: Within 30 days of ticket submission`,
    },
  ];

  for (const page of standardPolicies) {
    await prisma.contentPage.upsert({
      where: { slug: page.slug },
      update: {},
      create: {
        slug: page.slug,
        title: page.title,
        body: page.body,
        isPublished: true,
      },
    });
  }

  console.log('Seeded Admin account, PlatformConfig, and standard Legal/Return Policies.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
