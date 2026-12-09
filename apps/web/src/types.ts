export type UserRole = 'ADMIN' | 'VENDOR' | 'STAFF' | 'DELIVERY_PARTNER' | 'CUSTOMER' | 'SUPPORT';
export type VehicleType = 'BICYCLE' | 'SCOOTER' | 'MOTORCYCLE' | 'CAR' | 'VAN';
export type VendorDeliveryMode = 'PLATFORM_FLEET' | 'VENDOR_SELF' | 'BOTH' | 'PICKUP_ONLY';
export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
export type FulfillmentType = 'DELIVERY' | 'PICKUP' | 'COURIER';
export type PaymentMethod =
  | 'CASH_ON_DELIVERY'
  | 'PAY_AT_PICKUP'
  | 'CORPORATE_INVOICE'
  | 'UPI'
  | 'CARD'
  | 'NET_BANKING'
  | 'WALLET';
export type VendorOrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'PACKING'
  | 'READY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface VendorCategory {
  id: string;
  name: string;
  isActive: boolean;
}

export interface PlatformConfig {
  id: string;
  marketName: string;
  currency: string;
  merchantUpiVpa: string;
  defaultCommissionBps: number;
  defaultMonthlyFeeCents: number;
  defaultBaseSalaryCents: number;
  defaultPerDeliveryCents: number;
  defaultDeliveryRadiusKm: number;
  perishableReturnHours: number;
  nonPerishableReturnDays: number;
  returnPolicySummary: string;
}

export interface OwnedStoreSummary {
  id: string;
  name: string;
  slug: string;
  vendorCategory?: string;
  stallNumber: string | null;
  isActive: boolean;
}

export interface DeliveryPartnerProfile {
  id: string;
  vehicleType: VehicleType;
  vehicleNumber: string;
  licenseNumber: string | null;
  isAvailable: boolean;
  isVerified: boolean;
}

export interface AuthUser {
  id: string;
  email: string | null;
  fullName: string;
  phone: string | null;
  authProvider?: string;
  role: UserRole;
  status: UserStatus;
  department: string | null;
  mustChangePassword: boolean;
  emailVerified?: boolean;
  phoneVerified?: boolean;
  deliveryProfile?: DeliveryPartnerProfile | null;
  ownedStores?: OwnedStoreSummary[];
}

export interface Category {
  id: string;
  name: string;
  slug: string;
}

export interface DeliveryZone {
  id: string;
  name: string;
  postalCodes: string;
  feeCents: number;
  pickupAvailable: boolean;
  isActive: boolean;
}

export interface Product {
  id: string;
  storeId: string;
  categoryId: string;
  sku: string;
  name: string;
  description: string | null;
  priceCents: number;
  mrpCents?: number | null;
  unit: string;
  trackInventory?: boolean;
  stockQty: number;
  lowStockThreshold: number;
  maxOrderQty?: number | null;
  hsnCode?: string | null;
  taxRateBps?: number;
  originCountry?: string;
  imageUrl?: string | null;
  isActive: boolean;
  avgRating?: number;
  reviewCount?: number;
  isWishlisted?: boolean;
  isOwnStore?: boolean;
  distanceKm?: number | null;
  withinRadius?: boolean;
  category: { id: string; name: string; slug?: string };
  store: {
    id: string;
    name: string;
    vendorCategory?: string;
    deliveryMode?: VendorDeliveryMode;
    deliveryRadiusKm?: number;
    stallNumber: string | null;
  };
}

export interface ProductReview {
  id: string;
  productId: string;
  rating: number;
  comment: string | null;
  vendorReply?: string | null;
  createdAt: string;
  updatedAt: string;
  customer: { id: string; fullName: string };
}

export interface OrderItem {
  id: string;
  productId: string;
  skuSnapshot: string;
  productNameSnapshot: string;
  unitSnapshot: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
}

export interface ReturnRequest {
  id: string;
  reason: string;
  description: string | null;
  refundAmountCents: number;
  status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'REFUNDED';
  resolutionNotes: string | null;
  createdAt: string;
}

export interface VendorOrder {
  id: string;
  orderId: string;
  storeId: string;
  status: VendorOrderStatus;
  subtotalCents: number;
  createdAt: string;
  store: { id: string; name: string; stallNumber: string | null };
  items: OrderItem[];
  returnRequest?: ReturnRequest | null;
  order?: {
    id: string;
    orderNumber: string;
    fulfillmentType: FulfillmentType;
    paymentMethod: PaymentMethod;
    deliveryAddress: string | null;
    zoneNameSnapshot: string | null;
    notes: string | null;
    createdAt: string;
    customer: { fullName: string; email: string; phone: string | null };
  };
}

export interface PaymentTransaction {
  id: string;
  gateway: string;
  method: PaymentMethod;
  amountCents: number;
  currency: string;
  status: string;
  upiVpa: string | null;
  upiDeepLink: string | null;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
}

export interface CourierService {
  id: string;
  name: string;
  code: string;
  baseRateCents: number;
  estimatedDays: string;
  isActive: boolean;
}

export interface CourierShipment {
  id: string;
  trackingNumber: string;
  status: string;
  lastLocation: string | null;
  courierService: CourierService;
}

export interface Order {
  id: string;
  orderNumber: string;
  fulfillmentType: FulfillmentType;
  paymentMethod: PaymentMethod;
  subtotalCents: number;
  discountCents?: number;
  taxCents?: number;
  couponCode?: string | null;
  invoiceNumber?: string | null;
  scheduledFor?: string | null;
  deliveryFeeCents: number;
  totalCents: number;
  status: string;
  deliveryAddress: string | null;
  zoneNameSnapshot: string | null;
  deliveryOtpCode?: string | null;
  deliveryOtpVerifiedAt?: string | null;
  deliveryPartner?: {
    fullName: string;
    phone: string | null;
    deliveryProfile?: { vehicleType: VehicleType; vehicleNumber: string } | null;
  } | null;
  createdAt: string;
  payments?: PaymentTransaction[];
  courierShipment?: CourierShipment | null;
  vendorOrders: VendorOrder[];
}

export const COUNTRY_CURRENCIES = [
  { country: 'India', currency: 'INR', locale: 'en-IN', symbol: '₹', rateFromUsd: 84.5 },
  { country: 'United States', currency: 'USD', locale: 'en-US', symbol: '$', rateFromUsd: 1 },
  { country: 'United Kingdom', currency: 'GBP', locale: 'en-GB', symbol: '£', rateFromUsd: 0.79 },
  { country: 'European Union', currency: 'EUR', locale: 'de-DE', symbol: '€', rateFromUsd: 0.92 },
  { country: 'United Arab Emirates', currency: 'AED', locale: 'en-AE', symbol: 'AED', rateFromUsd: 3.67 },
  { country: 'Canada', currency: 'CAD', locale: 'en-CA', symbol: 'CA$', rateFromUsd: 1.4 },
  { country: 'Australia', currency: 'AUD', locale: 'en-AU', symbol: 'A$', rateFromUsd: 1.54 },
  { country: 'Singapore', currency: 'SGD', locale: 'en-SG', symbol: 'S$', rateFromUsd: 1.34 },
  { country: 'Japan', currency: 'JPY', locale: 'ja-JP', symbol: '¥', rateFromUsd: 150 },
] as const;

let baseCurrencyCode = localStorage.getItem('lm_base_currency') || 'USD';
let activeCurrencyCode = localStorage.getItem('lm_currency') || baseCurrencyCode;

export function getBaseCurrency(): string {
  return baseCurrencyCode;
}

export function setBaseCurrency(code: string): void {
  baseCurrencyCode = code.toUpperCase();
  localStorage.setItem('lm_base_currency', baseCurrencyCode);
  window.dispatchEvent(new CustomEvent('lm-currency-change', { detail: activeCurrencyCode }));
}

export function getActiveCurrency(): string {
  return activeCurrencyCode;
}

export function getCurrencySymbol(currencyOverride?: string): string {
  const code = (currencyOverride || activeCurrencyCode || 'USD').toUpperCase();
  const match = COUNTRY_CURRENCIES.find((c) => c.currency === code);
  return match?.symbol || code;
}

export function setActiveCurrency(code: string): void {
  activeCurrencyCode = code.toUpperCase();
  localStorage.setItem('lm_currency', activeCurrencyCode);
  window.dispatchEvent(new CustomEvent('lm-currency-change', { detail: activeCurrencyCode }));
}

export function getExchangeRate(fromCode: string, toCode: string): number {
  const from = COUNTRY_CURRENCIES.find((c) => c.currency === fromCode.toUpperCase());
  const to = COUNTRY_CURRENCIES.find((c) => c.currency === toCode.toUpperCase());
  if (!from || !to) return 1;
  return to.rateFromUsd / from.rateFromUsd;
}

export function convertCents(
  cents: number,
  fromCode = baseCurrencyCode,
  toCode = activeCurrencyCode,
): number {
  if (fromCode.toUpperCase() === toCode.toUpperCase()) return cents;
  return Math.round(cents * getExchangeRate(fromCode, toCode));
}

export function formatMoney(cents: number, currencyOverride?: string): string {
  const code = (currencyOverride || activeCurrencyCode || 'USD').toUpperCase();
  const convertedCents = currencyOverride
    ? cents
    : convertCents(cents, baseCurrencyCode, code);
  const match = COUNTRY_CURRENCIES.find((c) => c.currency === code);
  const locale = match?.locale || 'en-US';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: code === 'JPY' ? 0 : 2,
      maximumFractionDigits: code === 'JPY' ? 0 : 2,
    }).format(convertedCents / 100);
  } catch {
    return `${code} ${(convertedCents / 100).toFixed(2)}`;
  }
}

export interface AvailableCoupon {
  id: string;
  code: string;
  description: string | null;
  discountType: 'PERCENT' | 'FLAT_CENTS';
  discountValue: number;
  minOrderCents: number;
  storeId: string | null;
  paymentMethod: PaymentMethod | null;
  offerType: string;
  createdByRole: string;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  ctaText: string | null;
  targetUrl: string | null;
  isActive: boolean;
  sortOrder: number;
}

export interface DeliverySlot {
  id: string;
  label: string;
  startTime: string;
  endTime: string;
  capacity: number;
  bookedCount: number;
  isActive: boolean;
}

export interface CustomerAddress {
  id: string;
  userId: string;
  label: string;
  line: string;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  isDefault: boolean;
  createdAt: string;
}

export interface WalletTransaction {
  id: string;
  userId: string;
  type: string;
  amountCents: number;
  balanceAfterCents: number;
  reference: string | null;
  note: string | null;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export interface TicketMessage {
  id: string;
  ticketId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  message: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  userId: string;
  orderId: string | null;
  assignedToId: string | null;
  subject: string;
  category: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  priority: string;
  createdAt: string;
  updatedAt: string;
  user?: { fullName: string; email: string | null; role: UserRole };
  assignedTo?: { fullName: string; email: string | null } | null;
  messages?: TicketMessage[];
}
