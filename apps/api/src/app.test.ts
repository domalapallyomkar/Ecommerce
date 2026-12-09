import 'dotenv/config';
import request from 'supertest';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { initDatabase, prisma } from './lib/prisma';

const app = createApp();

describe('Local Market Enterprise API (Dynamic Admin-Configured)', () => {
  const ts = Date.now();
  let adminToken = '';
  let vendorToken = '';
  let customerToken = '';

  const vendorEmail = `vendor-${ts}@localmarket.com`;
  const provisionedEmail = `emp-${ts}@localmarket.com`;
  const registeredEmail = `cust-${ts}@localmarket.com`;
  const registeredPhone = `+1555${ts.toString().slice(-6)}`;
  const driverPhone = `+1666${ts.toString().slice(-6)}`;

  let categoryId = '';
  let storeId = '';
  let productId = '';
  let zoneId = '';
  let courierId = '';

  beforeAll(async () => {
    await initDatabase();

    // 1. Login as bootstrapped Admin
    const adminLogin = await request(app).post('/api/auth/login').send({
      identifier: 'admin@localmarket.com',
      password: 'Admin@123456',
    });
    adminToken = adminLogin.body.token;

    // 2. Admin configures PlatformConfig, VendorCategory, Category, Zone, Courier, Coupon
    await request(app)
      .patch('/api/admin/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        merchantUpiVpa: 'market@okaxis',
        defaultCommissionBps: 1000,
        defaultMonthlyFeeCents: 4900,
        defaultDeliveryRadiusKm: 10,
      });

    await request(app)
      .post('/api/admin/vendor-categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `Produce-${ts}` });

    const catRes = await request(app)
      .post('/api/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `Fresh-${ts}` });
    categoryId = catRes.body.category.id;

    const zoneRes = await request(app)
      .post('/api/admin/zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `Zone-${ts}`, postalCodes: '10001', feeCents: 350 });
    zoneId = zoneRes.body.zone.id;

    const courierRes = await request(app)
      .post('/api/admin/couriers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Express Carrier', code: `EXP${ts.toString().slice(-4)}`, baseRateCents: 500 });
    courierId = courierRes.body.courier.id;

    await request(app)
      .post('/api/admin/coupons')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: `PROMO${ts.toString().slice(-4)}`, discountType: 'PERCENT', discountValue: 10, minOrderCents: 500 });

    // 3. Admin provisions a Vendor with Shop + Product
    const vendRes = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: vendorEmail,
        fullName: 'Dynamic Vendor',
        role: 'VENDOR',
        temporaryPassword: 'VendorPass@123',
        mustChangePassword: false,
        storeName: `Dynamic Store ${ts}`,
        vendorCategory: `Produce-${ts}`,
      });
    storeId = vendRes.body.store.id;

    await request(app)
      .patch(`/api/admin/stores/${storeId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ latitude: 40.7128, longitude: -74.006, deliveryRadiusKm: 10 });

    const vendLogin = await request(app).post('/api/auth/login').send({
      identifier: vendorEmail,
      password: 'VendorPass@123',
    });
    vendorToken = vendLogin.body.token;

    const prodRes = await request(app)
      .post('/api/vendor/products')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({
        storeId,
        categoryId,
        sku: `SKU-${ts}`,
        name: 'Organic Apples',
        priceCents: 1000,
        unit: 'bag',
        stockQty: 50,
      });
    productId = prodRes.body.product.id;

    // 4. Register Customer
    const custReg = await request(app).post('/api/auth/register').send({
      email: registeredEmail,
      fullName: 'Dynamic Customer',
      password: 'CustomerPass@123',
    });
    customerToken = custReg.body.token;
  });

  afterAll(async () => {
    await prisma.order.deleteMany({
      where: {
        customer: {
          OR: [{ email: registeredEmail }, { phone: registeredPhone }],
        },
      },
    });
    await prisma.review.deleteMany({ where: { product: { store: { owner: { email: vendorEmail } } } } });
    await prisma.orderItem.deleteMany({ where: { product: { store: { owner: { email: vendorEmail } } } } });
    await prisma.product.deleteMany({ where: { store: { owner: { email: vendorEmail } } } });
    await prisma.vendorStore.deleteMany({ where: { owner: { email: vendorEmail } } });
    await prisma.coupon.deleteMany({ where: { code: { startsWith: 'PROMO' } } });
    await prisma.user.deleteMany({
      where: {
        OR: [
          { email: { in: [vendorEmail, provisionedEmail, registeredEmail] } },
          { phone: { in: [registeredPhone, driverPhone] } },
        ],
      },
    });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.deliveryZone.deleteMany({ where: { id: zoneId } });
    await prisma.courierService.deleteMany({ where: { id: courierId } });
    await prisma.$disconnect();
  });

  it('responds healthy on /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('blocks non-admin from /api/admin/users', async () => {
    const res = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(res.status).toBe(403);
  });

  it('allows admin to provision user with mustChangePassword and enforces password change', async () => {
    const createRes = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: provisionedEmail,
        fullName: 'Test Provisioned Buyer',
        role: 'CUSTOMER',
        department: 'Finance',
        temporaryPassword: 'TempPass@123',
        mustChangePassword: true,
      });
    expect(createRes.status).toBe(201);

    const loginRes = await request(app).post('/api/auth/login').send({
      identifier: provisionedEmail,
      password: 'TempPass@123',
    });
    const tok = loginRes.body.token;

    const blockedRes = await request(app)
      .get('/api/market/catalog')
      .set('Authorization', `Bearer ${tok}`);
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.body.code).toBe('MUST_CHANGE_PASSWORD');

    const changeRes = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${tok}`)
      .send({ currentPassword: 'TempPass@123', newPassword: 'PersonalPass@456' });
    expect(changeRes.status).toBe(200);
  });

  it('rejects order when requested quantity exceeds stock atomically', async () => {
    const res = await request(app)
      .post('/api/market/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        fulfillmentType: 'DELIVERY',
        paymentMethod: 'CASH_ON_DELIVERY',
        zoneId,
        deliveryAddress: '100 Enterprise Way',
        items: [{ productId, quantity: 499 }],
      });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('INSUFFICIENT_STOCK');
  });

  it('supports mobile-number registration, SMS OTP verification, UPI payment, and Admin config', async () => {
    const mobileReg = await request(app).post('/api/auth/register').send({
      phone: registeredPhone,
      authProvider: 'LOCAL_PHONE',
      fullName: 'Mobile Buyer',
      password: 'MobilePass@123',
    });
    expect(mobileReg.status).toBe(201);
    const mobToken = mobileReg.body.token;

    const sendOtp = await request(app)
      .post('/api/auth/verification/send')
      .set('Authorization', `Bearer ${mobToken}`)
      .send({ channel: 'SMS_OTP' });
    expect(sendOtp.status).toBe(200);

    const verifyOtp = await request(app)
      .post('/api/auth/verification/verify')
      .set('Authorization', `Bearer ${mobToken}`)
      .send({ channel: 'SMS_OTP', code: sendOtp.body.devPreviewCode });
    expect(verifyOtp.status).toBe(200);

    const orderRes = await request(app)
      .post('/api/market/orders')
      .set('Authorization', `Bearer ${mobToken}`)
      .send({
        fulfillmentType: 'DELIVERY',
        paymentMethod: 'UPI',
        upiVpa: 'buyer@okaxis',
        zoneId,
        deliveryAddress: '42 Market St',
        items: [{ productId, quantity: 1 }],
      });
    expect(orderRes.status).toBe(201);
    expect(orderRes.body.order.payments[0].upiDeepLink).toContain('market%40okaxis');

    await prisma.order.delete({ where: { id: orderRes.body.order.id } });
  });

  it('supports delivery partner registration, customer delivery OTP, return policy, radius, and finance', async () => {
    // 1. Minimal registration (no vehicle fields upfront)
    const driverReg = await request(app).post('/api/auth/register-delivery-partner').send({
      phone: driverPhone,
      fullName: 'Dynamic Rider',
      password: 'RiderPass@123',
    });
    expect(driverReg.status).toBe(201);
    const driverToken = driverReg.body.token;

    // 2. Blocked from capturing details before OTP verification
    const blockedProfile = await request(app)
      .post('/api/delivery/profile')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ vehicleType: 'SCOOTER', vehicleNumber: 'LM-999' });
    expect(blockedProfile.status).toBe(403);
    expect(blockedProfile.body.code).toBe('OTP_VERIFICATION_REQUIRED');

    // 3. Verify SMS OTP first
    const sendDriverOtp = await request(app)
      .post('/api/auth/verification/send')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ channel: 'SMS_OTP' });
    expect(sendDriverOtp.status).toBe(200);

    const verifyDriverOtp = await request(app)
      .post('/api/auth/verification/verify')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ channel: 'SMS_OTP', code: sendDriverOtp.body.devPreviewCode });
    expect(verifyDriverOtp.status).toBe(200);

    // 4. Now capture vehicle details after OTP verification
    const profileRes = await request(app)
      .post('/api/delivery/profile')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        vehicleType: 'SCOOTER',
        vehicleNumber: 'LM-999',
      });
    expect(profileRes.status).toBe(201);
    expect(profileRes.body.profile.vehicleNumber).toBe('LM-999');

    // Out-of-radius check
    const farRes = await request(app)
      .post('/api/market/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        fulfillmentType: 'DELIVERY',
        paymentMethod: 'CASH_ON_DELIVERY',
        zoneId,
        deliveryAddress: '999 Far Blvd',
        customerLat: 41.5,
        customerLng: -74.9,
        items: [{ productId, quantity: 1 }],
      });
    expect(farRes.status).toBe(400);
    expect(farRes.body.code).toBe('OUT_OF_DELIVERY_RADIUS');

    // In-radius order
    const orderRes = await request(app)
      .post('/api/market/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        fulfillmentType: 'DELIVERY',
        paymentMethod: 'CASH_ON_DELIVERY',
        zoneId,
        deliveryAddress: '789 Oak Ave',
        customerLat: 40.713,
        customerLng: -74.005,
        items: [{ productId, quantity: 2 }],
      });
    expect(orderRes.status).toBe(201);
    const orderId = orderRes.body.order.id;

    const myOrders = await request(app)
      .get('/api/market/orders/mine')
      .set('Authorization', `Bearer ${customerToken}`);
    const placed = myOrders.body.orders.find((o: { id: string }) => o.id === orderId);
    expect(placed.deliveryOtpCode).toMatch(/^\d{6}$/);

    await request(app)
      .post(`/api/delivery/orders/${orderId}/claim`)
      .set('Authorization', `Bearer ${driverToken}`);

    const completeRes = await request(app)
      .post(`/api/delivery/orders/${orderId}/complete`)
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ otpCode: placed.deliveryOtpCode });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.order.status).toBe('COMPLETED');

    // Return request
    const retRes = await request(app)
      .post(`/api/market/orders/${orderId}/returns`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ vendorOrderId: placed.vendorOrders[0].id, reason: 'QUALITY_ISSUE' });
    expect(retRes.status).toBe(201);

    // Finance invoice & payout
    const invRes = await request(app)
      .post('/api/admin/finance/vendor-invoice')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ storeId, periodLabel: '2026-12' });
    expect(invRes.status).toBe(201);

    await prisma.vendorInvoice.delete({ where: { id: invRes.body.invoice.id } });
    await prisma.order.delete({ where: { id: orderId } });
  });

  it('supports made-to-order tiffins (no stock required), AI image generation, and image magic-byte validation', async () => {
    // 1. AI image generation
    const aiRes = await request(app)
      .post('/api/vendor/products/generate-image')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({ productName: 'Masala Dosa Tiffin', categoryName: 'Tiffins' });
    expect(aiRes.status).toBe(201);
    expect(aiRes.body.imageUrl).toContain('/uploads/products/');

    // 2. Reject spoofed non-PNG bytes
    const badUpload = await request(app)
      .post('/api/vendor/products/upload-image')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({
        mimeType: 'image/png',
        dataBase64: Buffer.from('<script>alert(1)</script>').toString('base64'),
      });
    expect(badUpload.status).toBe(400);
    expect(badUpload.body.code).toBe('INVALID_IMAGE_FILE');

    // 3. Create Made-to-Order Tiffin (trackInventory: false, stockQty: 0) and order it
    const tiffinRes = await request(app)
      .post('/api/vendor/products')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({
        storeId,
        categoryId,
        sku: `TIFFIN-${ts}`,
        name: 'Masala Dosa',
        priceCents: 600,
        unit: 'plate',
        trackInventory: false,
        imageUrl: aiRes.body.imageUrl,
      });
    expect(tiffinRes.status).toBe(201);
    expect(tiffinRes.body.product.trackInventory).toBe(false);

    const orderRes = await request(app)
      .post('/api/market/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        fulfillmentType: 'PICKUP',
        paymentMethod: 'PAY_AT_PICKUP',
        items: [{ productId: tiffinRes.body.product.id, quantity: 3 }],
      });
    expect(orderRes.status).toBe(201);

    // 4. Vendor cannot order their own store product
    const selfOrderRes = await request(app)
      .post('/api/market/orders')
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({
        fulfillmentType: 'PICKUP',
        paymentMethod: 'PAY_AT_PICKUP',
        items: [{ productId: tiffinRes.body.product.id, quantity: 1 }],
      });
    expect(selfOrderRes.status).toBe(403);
    expect(selfOrderRes.body.code).toBe('SELF_PURCHASE_FORBIDDEN');

    await prisma.order.delete({ where: { id: orderRes.body.order.id } });
    await prisma.product.delete({ where: { id: tiffinRes.body.product.id } });
  });

  it('supports Phase A Vendor KYC, GST/TCS/TDS tax breakup, and Legal CMS pages', async () => {
    // 1. Vendor submits KYC
    const submitKyc = await request(app)
      .patch(`/api/vendor/stores/${storeId}/kyc`)
      .set('Authorization', `Bearer ${vendorToken}`)
      .send({
        legalName: 'Dynamic Foods Pvt Ltd',
        gstin: '36ABCDE1234F1Z5',
        fssaiNumber: '13624011000999',
        bankAccountLast4: '4321',
        ifscCode: 'HDFC0001234',
      });
    expect(submitKyc.status).toBe(200);
    expect(submitKyc.body.store.kycStatus).toBe('PENDING');

    // 2. Admin verifies KYC
    const verifyKyc = await request(app)
      .patch(`/api/admin/stores/${storeId}/kyc`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ kycStatus: 'VERIFIED' });
    expect(verifyKyc.status).toBe(200);
    expect(verifyKyc.body.store.kycStatus).toBe('VERIFIED');

    // 3. Order calculates GST, TCS (0.5%), TDS (0.1%), and Invoice #
    const orderRes = await request(app)
      .post('/api/market/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        fulfillmentType: 'PICKUP',
        paymentMethod: 'PAY_AT_PICKUP',
        items: [{ productId, quantity: 2 }],
      });
    expect(orderRes.status).toBe(201);
    expect(orderRes.body.order.invoiceNumber).toContain('INV-');
    expect(orderRes.body.order.taxCents).toBeGreaterThan(0);
    expect(orderRes.body.order.vendorOrders[0].tcsCents).toBe(10); // 0.5% of 2000 = 10
    expect(orderRes.body.order.vendorOrders[0].tdsCents).toBe(2); // 0.1% of 2000 = 2

    // 4. Legal & Grievance CMS page
    const pageRes = await request(app)
      .put('/api/admin/pages/grievance-officer')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Grievance Officer',
        body: 'Contact grievance@localmarket.com; 48h acknowledgement.',
      });
    expect(pageRes.status).toBe(200);

    const pubPages = await request(app)
      .get('/api/market/pages')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(pubPages.status).toBe(200);
    expect(pubPages.body.pages.some((p: { slug: string }) => p.slug === 'grievance-officer')).toBe(
      true,
    );

    await prisma.order.delete({ where: { id: orderRes.body.order.id } });
  });

  it('supports Phase B-D modules: Wallet checkout, Saved Address, Delivery Slot, Banner, Notifications, and Support Tickets', async () => {
    // 1. Admin creates Banner and Delivery Slot
    const bannerRes = await request(app)
      .post('/api/modules/banners')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Harvest Promo', subtitle: 'Fresh deals', ctaText: 'Shop' });
    expect(bannerRes.status).toBe(201);

    const slotRes = await request(app)
      .post('/api/modules/slots')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ label: 'Evening Slot', startTime: '17:00', endTime: '20:00', capacity: 10 });
    expect(slotRes.status).toBe(201);
    const slotId = slotRes.body.slot.id;

    // 2. Customer saves an address and tops up wallet
    const addrRes = await request(app)
      .post('/api/modules/addresses')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ label: 'Home', line: '100 Main St', pincode: '500001', isDefault: true });
    expect(addrRes.status).toBe(201);

    const topupRes = await request(app)
      .post('/api/modules/wallet/topup')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ amountCents: 10000, reference: 'TEST-TOPUP' });
    expect(topupRes.status).toBe(201);
    expect(topupRes.body.balanceCents).toBeGreaterThanOrEqual(10000);

    // 3. Customer places order using WALLET and slotId
    const walletOrder = await request(app)
      .post('/api/market/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        fulfillmentType: 'DELIVERY',
        paymentMethod: 'WALLET',
        zoneId,
        slotId,
        deliveryAddress: '100 Main St',
        items: [{ productId, quantity: 1 }],
      });
    expect(walletOrder.status).toBe(201);
    expect(walletOrder.body.order.payments[0].status).toBe('CAPTURED');

    // 4. Customer receives notification
    const notifRes = await request(app)
      .get('/api/modules/notifications')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.notifications.length).toBeGreaterThanOrEqual(1);

    // 5. Support Ticket lifecycle
    const ticketRes = await request(app)
      .post('/api/modules/tickets')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        orderId: walletOrder.body.order.id,
        subject: 'Need receipt copy',
        category: 'ORDER_ISSUE',
        message: 'Please share GST invoice copy.',
      });
    expect(ticketRes.status).toBe(201);
    const ticketId = ticketRes.body.ticket.id;

    const replyRes = await request(app)
      .post(`/api/modules/tickets/${ticketId}/messages`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ message: 'Invoice attached to your order page.' });
    expect(replyRes.status).toBe(201);

    const resolveRes = await request(app)
      .patch(`/api/modules/tickets/${ticketId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'RESOLVED' });
    expect(resolveRes.status).toBe(200);
    expect(resolveRes.body.ticket.status).toBe('RESOLVED');

    // Cleanup
    await prisma.supportTicket.delete({ where: { id: ticketId } });
    await prisma.order.delete({ where: { id: walletOrder.body.order.id } });
    await prisma.customerAddress.delete({ where: { id: addrRes.body.address.id } });
    await prisma.banner.delete({ where: { id: bannerRes.body.banner.id } });
    await prisma.deliverySlot.delete({ where: { id: slotId } });
  });
});
