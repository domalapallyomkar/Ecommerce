import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bike,
  CheckCircle2,
  Download,
  KeyRound,
  Layers,
  MapPin,
  Plus,
  Search,
  Settings,
  Shield,
  Store,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../api/client';
import {
  Category,
  COUNTRY_CURRENCIES,
  CourierService,
  DeliveryZone,
  formatMoney,
  PlatformConfig,
  setActiveCurrency,
  setBaseCurrency,
  UserRole,
  UserStatus,
  VendorCategory,
} from '../../types';

interface AdminOverview {
  metrics: {
    usersByRole: Record<string, number>;
    activeStores: number;
    totalProducts: number;
    lowStockCount: number;
    totalOrders: number;
    grossRevenueCents: number;
  };
  recentAuditLogs: AuditLogRow[];
}

interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  status: UserStatus;
  mustChangePassword: boolean;
  department: string | null;
  createdAt: string;
  ownedStores: Array<{ id: string; name: string; stallNumber: string | null }>;
  _count: { orders: number };
}

interface AdminStoreRow {
  id: string;
  name: string;
  slug: string;
  vendorCategory: string;
  stallNumber: string | null;
  isActive: boolean;
  legalName?: string | null;
  gstin?: string | null;
  fssaiNumber?: string | null;
  kycStatus?: 'PENDING' | 'VERIFIED' | 'REJECTED';
  owner: { id: string; fullName: string; email: string };
  _count: { products: number; vendorOrders: number };
}

interface AuditLogRow {
  id: string;
  correlationId: string | null;
  action: string;
  outcome: 'SUCCESS' | 'FAILURE' | 'DENIED';
  targetType: string;
  targetId: string | null;
  actorEmailSnapshot: string | null;
  actorRoleSnapshot: string | null;
  previousValues: string | null;
  newValues: string | null;
  metadata: string | null;
  ipAddress: string | null;
  createdAt: string;
  actor: { fullName: string; email: string; role: string } | null;
}

interface AdminReports {
  dailyRevenue: Array<{ date: string; revenueCents: number; orderCount: number }>;
  revenueByStore: Array<{
    storeId: string;
    storeName: string;
    vendorCategory: string;
    revenueCents: number;
    orderCount: number;
  }>;
  ordersByPaymentMethod: Array<{ method: string; count: number; totalCents: number }>;
  ordersByFulfillment: Array<{ type: string; count: number; totalCents: number }>;
  topProducts: Array<{
    productId: string;
    sku: string;
    name: string;
    unitsSold: number;
    revenueCents: number;
  }>;
  lowStockProducts: Array<{
    id: string;
    sku: string;
    name: string;
    stockQty: number;
    lowStockThreshold: number;
    store: { name: string };
  }>;
  detailedOrders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    paymentMethod: string;
    fulfillmentType: string;
    totalCents: number;
    createdAt: string;
    customer: { fullName: string; email: string | null; phone: string | null };
    payments: Array<{ gateway: string; status: string; gatewayPaymentId: string | null }>;
  }>;
}

interface AdminPartnerRow {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  status: UserStatus;
  deliveryProfile: {
    id: string;
    vehicleType: string;
    vehicleNumber: string;
    licenseNumber: string | null;
    isAvailable: boolean;
    isVerified: boolean;
  } | null;
  _count: { deliveries: number };
}

interface AdminFinance {
  storeLedgers: Array<{
    storeId: string;
    storeName: string;
    commissionRateBps: number;
    monthlyFeeCents: number;
    grossSalesCents: number;
    taxCents?: number;
    platformCommissionCents: number;
    tcsCents?: number;
    tdsCents?: number;
    vendorNetCents: number;
  }>;
  vendorInvoices: Array<{
    id: string;
    periodLabel: string;
    subscriptionFeeCents: number;
    commissionFeeCents: number;
    totalDueCents: number;
    status: 'PENDING' | 'PAID';
    paymentRef: string | null;
    store: { name: string };
  }>;
  partnerLedgers: Array<{
    partnerId: string;
    fullName: string;
    phone: string | null;
    baseSalaryCents: number;
    perDeliveryFeeCents: number;
    deliveriesCount: number;
    deliveryBonusCents: number;
    estimatedTotalSalaryCents: number;
  }>;
  deliveryPayouts: Array<{
    id: string;
    periodLabel: string;
    baseSalaryCents: number;
    deliveriesCount: number;
    deliveryBonusCents: number;
    totalPayoutCents: number;
    status: 'PENDING' | 'PAID';
    payoutRef: string | null;
    partner: { fullName: string; phone: string | null };
  }>;
}

type TabKey =
  | 'overview'
  | 'reports'
  | 'finance'
  | 'config'
  | 'users'
  | 'stores'
  | 'partners'
  | 'taxonomy'
  | 'audit';

export function AdminDashboardPage() {
  const [tab, setTab] = useState<TabKey>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [stores, setStores] = useState<AdminStoreRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [reports, setReports] = useState<AdminReports | null>(null);
  const [partners, setPartners] = useState<AdminPartnerRow[]>([]);
  const [finance, setFinance] = useState<AdminFinance | null>(null);
  const [config, setConfig] = useState<PlatformConfig | null>(null);
  const [vendorCategories, setVendorCategories] = useState<VendorCategory[]>([]);
  const [couriers, setCouriers] = useState<CourierService[]>([]);
  const [newVendorCatName, setNewVendorCatName] = useState('');
  const [courierName, setCourierName] = useState('');
  const [courierCode, setCourierCode] = useState('');
  const [courierRateDollars, setCourierRateDollars] = useState('5.00');
  const [courierDays, setCourierDays] = useState('1-3 business days');
  const [promoTitle, setPromoTitle] = useState('');
  const [promoSubtitle, setPromoSubtitle] = useState('');
  const [promoCta, setPromoCta] = useState('Shop Now');
  const [legalSlug, setLegalSlug] = useState('privacy-policy');
  const [legalTitle, setLegalTitle] = useState('');
  const [legalContent, setLegalContent] = useState('');
  const [slotLabel, setSlotLabel] = useState('');
  const [slotStart, setSlotStart] = useState('09:00');
  const [slotEnd, setSlotEnd] = useState('12:00');
  const [adminCouponCode, setAdminCouponCode] = useState('');
  const [adminCouponDesc, setAdminCouponDesc] = useState('');
  const [adminCouponType, setAdminCouponType] = useState<'PERCENT' | 'FLAT_CENTS'>('PERCENT');
  const [adminCouponValue, setAdminCouponValue] = useState('10');
  const [adminCouponPayMethod, setAdminCouponPayMethod] = useState('');
  const [search, setSearch] = useState('');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Provision User Modal State
  const [showProvisionModal, setShowProvisionModal] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('CUSTOMER');
  const [newDepartment, setNewDepartment] = useState('');
  const [tempPassword, setTempPassword] = useState('Welcome@2026');
  const [mustChange, setMustChange] = useState(true);
  const [newStoreName, setNewStoreName] = useState('');
  const [newVendorCategory, setNewVendorCategory] = useState<string>('');
  const [newStallNumber, setNewStallNumber] = useState('');

  // Create Store Modal State
  const [showStoreModal, setShowStoreModal] = useState(false);
  const [storeName, setStoreName] = useState('');
  const [storeCategory, setStoreCategory] = useState<string>('');
  const [storeStall, setStoreStall] = useState('');
  const [storeOwnerId, setStoreOwnerId] = useState('');

  // Category & Zone quick-create state
  const [catName, setCatName] = useState('');
  const [zoneName, setZoneName] = useState('');
  const [zonePostals, setZonePostals] = useState('');
  const [zoneFeeDollars, setZoneFeeDollars] = useState('4.00');

  const loadData = async () => {
    try {
      const [ov, us, st, au, catRes, repRes, partRes, finRes, cfgRes, courRes] = await Promise.all([
        apiFetch<AdminOverview>('/api/admin/overview'),
        apiFetch<{ users: AdminUserRow[] }>(`/api/admin/users?search=${encodeURIComponent(search)}`),
        apiFetch<{ stores: AdminStoreRow[] }>('/api/admin/stores'),
        apiFetch<{ logs: AuditLogRow[] }>('/api/admin/audit-logs?limit=60'),
        apiFetch<{ categories: Category[]; zones: DeliveryZone[] }>('/api/market/catalog'),
        apiFetch<AdminReports>('/api/admin/reports'),
        apiFetch<{ partners: AdminPartnerRow[] }>('/api/admin/delivery-partners'),
        apiFetch<AdminFinance>('/api/admin/finance'),
        apiFetch<{ config: PlatformConfig; vendorCategories: VendorCategory[] }>('/api/admin/config'),
        apiFetch<{ couriers: CourierService[] }>('/api/admin/couriers'),
      ]);
      setOverview(ov);
      setUsers(us.users);
      setStores(st.stores);
      setLogs(au.logs);
      setCategories(catRes.categories);
      setZones(catRes.zones);
      setReports(repRes);
      setPartners(partRes.partners);
      setFinance(finRes);
      setConfig(cfgRes.config);
      setVendorCategories(cfgRes.vendorCategories);
      setCouriers(courRes.couriers);
      if (cfgRes.vendorCategories[0]) {
        if (!newVendorCategory) setNewVendorCategory(cfgRes.vendorCategories[0].name);
        if (!storeCategory) setStoreCategory(cfgRes.vendorCategories[0].name);
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to load admin data',
      });
    }
  };

  useEffect(() => {
    loadData();
  }, [search]);

  const handleProvisionUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          email: newEmail,
          fullName: newFullName,
          phone: newPhone || null,
          role: newRole,
          department: newDepartment || null,
          temporaryPassword: tempPassword,
          mustChangePassword: mustChange,
          ...(newRole === 'VENDOR' && newStoreName.trim()
            ? {
                storeName: newStoreName.trim(),
                vendorCategory: newVendorCategory,
                stallNumber: newStallNumber.trim() || undefined,
              }
            : {}),
        }),
      });
      setShowProvisionModal(false);
      setNewEmail('');
      setNewFullName('');
      setNewPhone('');
      setNewDepartment('');
      setNewStoreName('');
      setNewStallNumber('');
      setBanner({
        type: 'ok',
        text: `Provisioned ${newEmail} (${newRole}). Share temporary password: ${tempPassword}`,
      });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to create user',
      });
    }
  };

  const handleToggleUserStatus = async (u: AdminUserRow) => {
    const nextStatus: UserStatus = u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await apiFetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setBanner({ type: 'ok', text: `${u.email} status changed to ${nextStatus}` });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Status update failed',
      });
    }
  };

  const handleResetPassword = async (u: AdminUserRow) => {
    const resetPassword = `Reset@${Math.floor(1000 + Math.random() * 9000)}`;
    try {
      await apiFetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ resetPassword }),
      });
      setBanner({
        type: 'ok',
        text: `Temporary password for ${u.email} reset to: ${resetPassword} (must change on login)`,
      });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Password reset failed',
      });
    }
  };

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/stores', {
        method: 'POST',
        body: JSON.stringify({
          name: storeName,
          vendorCategory: storeCategory,
          stallNumber: storeStall || null,
          ownerId: storeOwnerId,
        }),
      });
      setShowStoreModal(false);
      setStoreName('');
      setStoreStall('');
      setBanner({ type: 'ok', text: `Created vendor store "${storeName}"` });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to create store',
      });
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name: catName }),
      });
      setCatName('');
      setBanner({ type: 'ok', text: `Created category "${catName}"` });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to create category',
      });
    }
  };

  const handleCreateZone = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/zones', {
        method: 'POST',
        body: JSON.stringify({
          name: zoneName,
          postalCodes: zonePostals,
          feeCents: Math.round(Number(zoneFeeDollars) * 100),
        }),
      });
      setZoneName('');
      setZonePostals('');
      setBanner({ type: 'ok', text: `Created delivery zone "${zoneName}"` });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to create zone',
      });
    }
  };

  const downloadCsv = (filename: string, headers: string[], rows: Array<Array<string | number>>) => {
    const csvContent = [headers, ...rows]
      .map((row) =>
        row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','),
      )
      .join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleTogglePartnerVerify = async (partner: AdminPartnerRow) => {
    if (!partner.deliveryProfile) return;
    try {
      await apiFetch(`/api/admin/delivery-partners/${partner.id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({ isVerified: !partner.deliveryProfile.isVerified }),
      });
      setBanner({
        type: 'ok',
        text: `Updated verification for ${partner.fullName}`,
      });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to update partner',
      });
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    await apiFetch('/api/admin/config', {
      method: 'PATCH',
      body: JSON.stringify({
        marketName: config.marketName,
        currency: config.currency,
        merchantUpiVpa: config.merchantUpiVpa,
        defaultCommissionBps: Number(config.defaultCommissionBps),
        defaultMonthlyFeeCents: Number(config.defaultMonthlyFeeCents),
        defaultBaseSalaryCents: Number(config.defaultBaseSalaryCents),
        defaultPerDeliveryCents: Number(config.defaultPerDeliveryCents),
        defaultDeliveryRadiusKm: Number(config.defaultDeliveryRadiusKm),
        perishableReturnHours: Number(config.perishableReturnHours),
        nonPerishableReturnDays: Number(config.nonPerishableReturnDays),
        returnPolicySummary: config.returnPolicySummary,
      }),
    });
    setBanner({ type: 'ok', text: 'Platform configuration saved!' });
    setBaseCurrency(config.currency);
    setActiveCurrency(config.currency);
    await loadData();
  };

  const handleAddVendorCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/admin/vendor-categories', {
      method: 'POST',
      body: JSON.stringify({ name: newVendorCatName }),
    });
    setNewVendorCatName('');
    setBanner({ type: 'ok', text: `Added vendor category "${newVendorCatName}"` });
    await loadData();
  };

  const handleCreateCourier = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/admin/couriers', {
      method: 'POST',
      body: JSON.stringify({
        name: courierName,
        code: courierCode,
        baseRateCents: Math.round(Number(courierRateDollars) * 100),
        estimatedDays: courierDays,
      }),
    });
    setCourierName('');
    setCourierCode('');
    setBanner({ type: 'ok', text: `Added courier carrier "${courierName}"` });
    await loadData();
  };

  const handleVerifyStoreKyc = async (
    storeId: string,
    kycStatus: 'VERIFIED' | 'REJECTED',
  ) => {
    await apiFetch(`/api/admin/stores/${storeId}/kyc`, {
      method: 'PATCH',
      body: JSON.stringify({ kycStatus }),
    });
    setBanner({ type: 'ok', text: `Store KYC updated to ${kycStatus}` });
    await loadData();
  };

  const handleGenerateVendorInvoice = async (storeId: string) => {
    const periodLabel = new Date().toISOString().slice(0, 7);
    await apiFetch('/api/admin/finance/vendor-invoice', {
      method: 'POST',
      body: JSON.stringify({ storeId, periodLabel }),
    });
    setBanner({ type: 'ok', text: `Generated vendor billing invoice for ${periodLabel}` });
    await loadData();
  };

  const handlePayVendorInvoice = async (invoiceId: string) => {
    await apiFetch(`/api/admin/finance/vendor-invoice/${invoiceId}/pay`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
    setBanner({ type: 'ok', text: 'Vendor invoice marked as PAID' });
    await loadData();
  };

  const handleGenerateDeliveryPayout = async (partnerId: string) => {
    const periodLabel = new Date().toISOString().slice(0, 7);
    await apiFetch('/api/admin/finance/delivery-payout', {
      method: 'POST',
      body: JSON.stringify({ partnerId, periodLabel }),
    });
    setBanner({ type: 'ok', text: `Generated salary payout for ${periodLabel}` });
    await loadData();
  };

  const handlePayDeliveryPayout = async (payoutId: string) => {
    await apiFetch(`/api/admin/finance/delivery-payout/${payoutId}/pay`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
    setBanner({ type: 'ok', text: 'Delivery partner salary marked as PAID' });
    await loadData();
  };

  const vendorUsers = users.filter((u) => u.role === 'VENDOR' || u.role === 'ADMIN');
  const totalUsers = overview
    ? Object.values(overview.metrics.usersByRole).reduce((a, b) => a + b, 0)
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            onClick={() => setShowProvisionModal(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
          >
            <UserPlus className="h-4 w-4" />
            Provision User
          </button>
          <button
            onClick={() => {
              setStoreOwnerId(vendorUsers[0]?.id ?? '');
              setShowStoreModal(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" />
            New Store
          </button>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-3 text-sm ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{banner.text}</span>
          </div>
          <button onClick={() => setBanner(null)} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="flex gap-1.5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
        {(
          [
            { key: 'overview', label: 'Overview', icon: Activity },
            { key: 'reports', label: 'Stats & Reports', icon: BarChart3 },
            { key: 'finance', label: 'Finance & Payroll', icon: Wallet },
            { key: 'config', label: 'System Config', icon: Settings },
            { key: 'users', label: `Users (${users.length})`, icon: Users },
            { key: 'stores', label: `Stores (${stores.length})`, icon: Store },
            { key: 'partners', label: `Partners (${partners.length})`, icon: Bike },
            { key: 'taxonomy', label: 'Categories & Zones', icon: Layers },
            { key: 'audit', label: 'Audit Logs', icon: Shield },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-zinc-600 hover:bg-indigo-50 hover:text-indigo-700'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-emerald-200/70 bg-gradient-to-br from-white to-emerald-50/70 p-5 shadow-sm">
              <div className="text-xs font-semibold uppercase text-emerald-700">
                Provisioned Users
              </div>
              <div className="mt-2 text-3xl font-bold text-slate-900">{totalUsers}</div>
              <div className="mt-1 text-xs text-slate-500">
                Vendors: {overview.metrics.usersByRole.VENDOR ?? 0} · Customers:{' '}
                {overview.metrics.usersByRole.CUSTOMER ?? 0}
              </div>
            </div>
            <div className="rounded-xl border border-sky-200/70 bg-gradient-to-br from-white to-sky-50/70 p-5 shadow-sm">
              <div className="text-xs font-semibold uppercase text-sky-700">Active Stores</div>
              <div className="mt-2 text-3xl font-bold text-slate-900">
                {overview.metrics.activeStores}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {overview.metrics.totalProducts} active catalog SKUs
              </div>
            </div>
            <div className="rounded-xl border border-teal-200/70 bg-gradient-to-br from-white to-teal-50/70 p-5 shadow-sm">
              <div className="text-xs font-semibold uppercase text-teal-700">
                Gross Market Volume
              </div>
              <div className="mt-2 text-3xl font-bold text-emerald-700">
                {formatMoney(overview.metrics.grossRevenueCents)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {overview.metrics.totalOrders} total orders placed
              </div>
            </div>
            <div className="rounded-xl border border-amber-200/70 bg-gradient-to-br from-white to-amber-50/70 p-5 shadow-sm">
              <div className="text-xs font-semibold uppercase text-amber-700">
                Low Stock Alerts
              </div>
              <div className="mt-2 flex items-center gap-2 text-3xl font-bold text-amber-600">
                {overview.metrics.lowStockCount}
                {overview.metrics.lowStockCount > 0 && <AlertTriangle className="h-6 w-6" />}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Items at or below safety threshold
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-base font-bold text-slate-900">Recent Enterprise Activity</h2>
            <div className="divide-y divide-slate-100">
              {overview.recentAuditLogs.map((log) => (
                <div key={log.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                      {log.action}
                    </span>{' '}
                    <span className="text-slate-700">
                      by <strong>{log.actor?.fullName ?? 'System'}</strong>
                    </span>
                  </div>
                  <span className="text-xs text-slate-400">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'reports' && reports && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Marketplace Analytics &amp; Detailed Reports
              </h2>
              <p className="text-xs text-slate-500">
                7-day sales trend, vendor store performance, payment split, and CSV exports.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() =>
                  downloadCsv(
                    'local-market-sales-report.csv',
                    [
                      'Order Number',
                      'Date',
                      'Customer',
                      'Fulfillment',
                      'Payment Method',
                      'Gateway',
                      'Payment Status',
                      'Order Status',
                      'Total ($)',
                    ],
                    reports.detailedOrders.map((o) => [
                      o.orderNumber,
                      new Date(o.createdAt).toISOString(),
                      o.customer.fullName,
                      o.fulfillmentType,
                      o.paymentMethod,
                      o.payments[0]?.gateway ?? 'OFFLINE',
                      o.payments[0]?.status ?? 'PENDING',
                      o.status,
                      (o.totalCents / 100).toFixed(2),
                    ]),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Download className="h-3.5 w-3.5" />
                Export Sales CSV
              </button>
              <button
                onClick={() =>
                  downloadCsv(
                    'local-market-audit-logs.csv',
                    ['Timestamp', 'Outcome', 'Action', 'Actor', 'Role', 'Target', 'IP Address'],
                    logs.map((l) => [
                      new Date(l.createdAt).toISOString(),
                      l.outcome,
                      l.action,
                      l.actorEmailSnapshot || 'System',
                      l.actorRoleSnapshot || 'SYSTEM',
                      `${l.targetType}:${l.targetId ?? ''}`,
                      l.ipAddress ?? '',
                    ]),
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Export Audit CSV
              </button>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* 7-Day Revenue SVG Bar Chart */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-4 text-sm font-bold text-slate-900">
                7-Day Revenue Trend
              </h3>
              {(() => {
                const maxRev = Math.max(
                  ...reports.dailyRevenue.map((d) => d.revenueCents),
                  100,
                );
                return (
                  <div className="space-y-2">
                    <svg viewBox="0 0 420 150" className="w-full h-40 overflow-visible">
                      {reports.dailyRevenue.map((d, idx) => {
                        const barHeight = Math.max(6, Math.round((d.revenueCents / maxRev) * 110));
                        const x = idx * 58 + 14;
                        const y = 120 - barHeight;
                        return (
                          <g key={d.date}>
                            <rect
                              x={x}
                              y={y}
                              width="34"
                              height={barHeight}
                              rx="6"
                              className="fill-emerald-500"
                            />
                            <text
                              x={x + 17}
                              y={y - 5}
                              textAnchor="middle"
                              className="fill-slate-600 text-[9px] font-semibold"
                            >
                              {formatMoney(d.revenueCents)}
                            </text>
                            <text
                              x={x + 17}
                              y={138}
                              textAnchor="middle"
                              className="fill-slate-400 text-[9px]"
                            >
                              {d.date.slice(5)}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                );
              })()}
            </div>

            {/* Revenue by Vendor Store */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-4 text-sm font-bold text-slate-900">
                Revenue by Vendor Store
              </h3>
              {reports.revenueByStore.length === 0 ? (
                <p className="text-xs text-slate-500">No store orders recorded yet.</p>
              ) : (
                <div className="space-y-3">
                  {(() => {
                    const maxStoreRev = Math.max(
                      ...reports.revenueByStore.map((s) => s.revenueCents),
                      100,
                    );
                    return reports.revenueByStore.map((s) => (
                      <div key={s.storeId} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-semibold text-slate-800">
                            {s.storeName}{' '}
                            <span className="text-slate-400">({s.vendorCategory})</span>
                          </span>
                          <span className="font-bold text-emerald-700">
                            {formatMoney(s.revenueCents)} ({s.orderCount} orders)
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-slate-100">
                          <div
                            className="h-2.5 rounded-full bg-emerald-500"
                            style={{
                              width: `${Math.max(4, (s.revenueCents / maxStoreRev) * 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    ));
                  })()}
                </div>
              )}
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 text-sm font-bold text-slate-900">Payment Methods</h3>
              {reports.ordersByPaymentMethod.length === 0 ? (
                <p className="text-xs text-slate-500">No payments yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {reports.ordersByPaymentMethod.map((pm) => (
                    <div key={pm.method} className="flex justify-between">
                      <span className="font-medium text-slate-700">
                        {pm.method.replace(/_/g, ' ')}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {pm.count} · {formatMoney(pm.totalCents)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 text-sm font-bold text-slate-900">Top Selling Products</h3>
              {reports.topProducts.length === 0 ? (
                <p className="text-xs text-slate-500">No product sales yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {reports.topProducts.map((tp) => (
                    <div key={tp.productId} className="flex justify-between">
                      <span className="font-medium text-slate-700 truncate max-w-[160px]">
                        {tp.name} ({tp.unitsSold})
                      </span>
                      <span className="font-semibold text-emerald-700">
                        {formatMoney(tp.revenueCents)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 text-sm font-bold text-slate-900">Low Stock Watchlist</h3>
              {reports.lowStockProducts.length === 0 ? (
                <p className="text-xs text-emerald-700">All inventory levels healthy.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {reports.lowStockProducts.map((lp) => (
                    <div key={lp.id} className="flex justify-between">
                      <span className="font-medium text-slate-700">
                        {lp.name} ({lp.store.name})
                      </span>
                      <span className="font-bold text-amber-700">{lp.stockQty} left</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900">
              Detailed Order &amp; Payment Settlement Report
            </div>
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Order #</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Method / Gateway</th>
                  <th className="px-4 py-3">Payment Status</th>
                  <th className="px-4 py-3">Order Status</th>
                  <th className="px-4 py-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reports.detailedOrders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">
                      {o.orderNumber}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{o.customer.fullName}</td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {o.paymentMethod} ({o.payments[0]?.gateway ?? 'OFFLINE'})
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-700">
                      {o.payments[0]?.status ?? 'PENDING'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{o.status}</td>
                    <td className="px-4 py-2.5 text-right font-bold text-emerald-700">
                      {formatMoney(o.totalCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'finance' && finance && (
        <div className="space-y-6">
          {/* Vendor Commission & Subscription Billing */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Vendor Billing (Platform Commission &amp; Monthly Stall Fee)
              </h2>
              <p className="text-xs text-slate-500">
                Collect platform commission per order plus monthly subscription fee from vendors.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Store</th>
                    <th className="px-3 py-2.5">Rate</th>
                    <th className="px-3 py-2.5">Monthly Fee</th>
                    <th className="px-3 py-2.5">Gross Sales</th>
                    <th className="px-3 py-2.5">GST Tax</th>
                    <th className="px-3 py-2.5">Commission</th>
                    <th className="px-3 py-2.5">TCS + TDS</th>
                    <th className="px-3 py-2.5">Vendor Net</th>
                    <th className="px-3 py-2.5 text-right">Invoice</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {finance.storeLedgers.map((s) => (
                    <tr key={s.storeId}>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">{s.storeName}</td>
                      <td className="px-3 py-2.5">{(s.commissionRateBps / 100).toFixed(1)}%</td>
                      <td className="px-3 py-2.5">{formatMoney(s.monthlyFeeCents)}</td>
                      <td className="px-3 py-2.5">{formatMoney(s.grossSalesCents)}</td>
                      <td className="px-3 py-2.5">{formatMoney(s.taxCents ?? 0)}</td>
                      <td className="px-3 py-2.5 font-bold text-emerald-700">
                        {formatMoney(s.platformCommissionCents)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {formatMoney((s.tcsCents ?? 0) + (s.tdsCents ?? 0))}
                      </td>
                      <td className="px-3 py-2.5">{formatMoney(s.vendorNetCents)}</td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          onClick={() => handleGenerateVendorInvoice(s.storeId)}
                          className="rounded bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                        >
                          Generate Invoice
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {finance.vendorInvoices.length > 0 && (
              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="text-xs font-bold uppercase text-slate-500">Vendor Invoices</div>
                {finance.vendorInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span>
                      <strong>{inv.store.name}</strong> ({inv.periodLabel}) · Sub{' '}
                      {formatMoney(inv.subscriptionFeeCents)} + Comm{' '}
                      {formatMoney(inv.commissionFeeCents)} ={' '}
                      <strong>{formatMoney(inv.totalDueCents)}</strong>
                    </span>
                    {inv.status === 'PAID' ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-700">
                        PAID ({inv.paymentRef})
                      </span>
                    ) : (
                      <button
                        onClick={() => handlePayVendorInvoice(inv.id)}
                        className="rounded border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
                      >
                        Mark Paid
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Delivery Partner Salary & Payouts */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Delivery Partner Payroll (Base Salary + Per-Delivery Bonus)
              </h2>
              <p className="text-xs text-slate-500">
                Calculate and disburse monthly base salary plus per-delivery earnings.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Partner</th>
                    <th className="px-3 py-2.5">Base Salary</th>
                    <th className="px-3 py-2.5">Per Delivery</th>
                    <th className="px-3 py-2.5">Completed</th>
                    <th className="px-3 py-2.5">Delivery Bonus</th>
                    <th className="px-3 py-2.5">Total Due</th>
                    <th className="px-3 py-2.5 text-right">Payroll</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {finance.partnerLedgers.map((p) => (
                    <tr key={p.partnerId}>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">{p.fullName}</td>
                      <td className="px-3 py-2.5">{formatMoney(p.baseSalaryCents)}</td>
                      <td className="px-3 py-2.5">{formatMoney(p.perDeliveryFeeCents)}</td>
                      <td className="px-3 py-2.5">{p.deliveriesCount}</td>
                      <td className="px-3 py-2.5">{formatMoney(p.deliveryBonusCents)}</td>
                      <td className="px-3 py-2.5 font-bold text-emerald-700">
                        {formatMoney(p.estimatedTotalSalaryCents)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          onClick={() => handleGenerateDeliveryPayout(p.partnerId)}
                          className="rounded bg-slate-900 px-2.5 py-1 font-semibold text-white hover:bg-slate-800"
                        >
                          Generate Payout
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {finance.deliveryPayouts.length > 0 && (
              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="text-xs font-bold uppercase text-slate-500">Salary Payouts</div>
                {finance.deliveryPayouts.map((pay) => (
                  <div
                    key={pay.id}
                    className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span>
                      <strong>{pay.partner.fullName}</strong> ({pay.periodLabel}) · Base{' '}
                      {formatMoney(pay.baseSalaryCents)} + {pay.deliveriesCount} deliveries (
                      {formatMoney(pay.deliveryBonusCents)}) ={' '}
                      <strong>{formatMoney(pay.totalPayoutCents)}</strong>
                    </span>
                    {pay.status === 'PAID' ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-700">
                        PAID ({pay.payoutRef})
                      </span>
                    ) : (
                      <button
                        onClick={() => handlePayDeliveryPayout(pay.id)}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Mark Paid
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'config' && config && (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleSaveConfig}
            className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
          >
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Master Platform Configuration
              </h2>
              <p className="text-xs text-slate-500">
                Configure market identity, UPI handle, commission/fees, driver salaries, radius,
                and return policy windows.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Market Name
                </label>
                <input
                  value={config.marketName}
                  onChange={(e) => setConfig({ ...config, marketName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Country &amp; Currency
                </label>
                <select
                  value={config.currency}
                  onChange={(e) => setConfig({ ...config, currency: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {COUNTRY_CURRENCIES.map((c) => (
                    <option key={c.currency} value={c.currency}>
                      {c.country} — {c.currency} ({c.symbol})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Merchant UPI VPA
                </label>
                <input
                  value={config.merchantUpiVpa}
                  onChange={(e) => setConfig({ ...config, merchantUpiVpa: e.target.value })}
                  placeholder="market@okaxis"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Default Commission (bps, 1000=10%)
                </label>
                <input
                  type="number"
                  value={config.defaultCommissionBps}
                  onChange={(e) =>
                    setConfig({ ...config, defaultCommissionBps: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Monthly Vendor Fee (cents)
                </label>
                <input
                  type="number"
                  value={config.defaultMonthlyFeeCents}
                  onChange={(e) =>
                    setConfig({ ...config, defaultMonthlyFeeCents: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Default Delivery Radius (km)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={config.defaultDeliveryRadiusKm}
                  onChange={(e) =>
                    setConfig({ ...config, defaultDeliveryRadiusKm: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Driver Base Salary (cents)
                </label>
                <input
                  type="number"
                  value={config.defaultBaseSalaryCents}
                  onChange={(e) =>
                    setConfig({ ...config, defaultBaseSalaryCents: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Per-Delivery Fee (cents)
                </label>
                <input
                  type="number"
                  value={config.defaultPerDeliveryCents}
                  onChange={(e) =>
                    setConfig({ ...config, defaultPerDeliveryCents: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Perishable Return (hrs)
                </label>
                <input
                  type="number"
                  value={config.perishableReturnHours}
                  onChange={(e) =>
                    setConfig({ ...config, perishableReturnHours: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Packaged Return (days)
                </label>
                <input
                  type="number"
                  value={config.nonPerishableReturnDays}
                  onChange={(e) =>
                    setConfig({ ...config, nonPerishableReturnDays: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Return Policy Summary
              </label>
              <textarea
                rows={2}
                value={config.returnPolicySummary}
                onChange={(e) => setConfig({ ...config, returnPolicySummary: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Save Platform Configuration
            </button>
          </form>

          <div className="space-y-6">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Vendor Category Types</h3>
              <form onSubmit={handleAddVendorCategory} className="flex gap-2">
                <input
                  required
                  value={newVendorCatName}
                  onChange={(e) => setNewVendorCatName(e.target.value)}
                  placeholder="e.g. Produce & Farm"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Add
                </button>
              </form>
              <div className="flex flex-wrap gap-1.5">
                {vendorCategories.map((vc) => (
                  <span
                    key={vc.id}
                    className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
                  >
                    {vc.name}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Courier Carriers</h3>
              <form onSubmit={handleCreateCourier} className="space-y-2">
                <input
                  required
                  value={courierName}
                  onChange={(e) => setCourierName(e.target.value)}
                  placeholder="Carrier Name"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    required
                    value={courierCode}
                    onChange={(e) => setCourierCode(e.target.value)}
                    placeholder="CODE"
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-mono"
                  />
                  <input
                    required
                    type="number"
                    step="0.01"
                    value={courierRateDollars}
                    onChange={(e) => setCourierRateDollars(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  <input
                    required
                    value={courierDays}
                    onChange={(e) => setCourierDays(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-slate-900 py-1.5 text-xs font-semibold text-white"
                >
                  Add Carrier
                </button>
              </form>
              <div className="divide-y divide-slate-100 text-xs">
                {couriers.map((c) => (
                  <div key={c.id} className="flex justify-between py-1.5">
                    <span>{c.name}</span>
                    <span className="font-semibold text-emerald-700">
                      {formatMoney(c.baseRateCents)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Promotional Banners (M20)</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!promoTitle.trim()) return;
                  try {
                    await apiFetch('/api/modules/banners', {
                      method: 'POST',
                      body: JSON.stringify({
                        title: promoTitle.trim(),
                        subtitle: promoSubtitle.trim() || undefined,
                        ctaText: promoCta.trim() || undefined,
                      }),
                    });
                    setPromoTitle('');
                    setPromoSubtitle('');
                    setBanner({ type: 'ok', text: 'Promotional banner published to storefront.' });
                  } catch (err) {
                    setBanner({
                      type: 'err',
                      text: err instanceof ApiError ? err.message : 'Failed to create banner',
                    });
                  }
                }}
                className="space-y-2"
              >
                <input
                  required
                  value={promoTitle}
                  onChange={(e) => setPromoTitle(e.target.value)}
                  placeholder="Banner Headline (e.g. Weekend Fresh Harvest)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <input
                  value={promoSubtitle}
                  onChange={(e) => setPromoSubtitle(e.target.value)}
                  placeholder="Subtitle / Offer details"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <input
                  value={promoCta}
                  onChange={(e) => setPromoCta(e.target.value)}
                  placeholder="CTA text"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <button
                  type="submit"
                  className="w-full rounded-lg bg-slate-900 py-1.5 text-xs font-semibold text-white"
                >
                  Publish Banner
                </button>
              </form>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Delivery Time Slots (M12)</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!slotLabel.trim()) return;
                  try {
                    await apiFetch('/api/modules/slots', {
                      method: 'POST',
                      body: JSON.stringify({
                        label: slotLabel.trim(),
                        startTime: slotStart,
                        endTime: slotEnd,
                      }),
                    });
                    setSlotLabel('');
                    setBanner({ type: 'ok', text: 'Delivery slot added.' });
                  } catch (err) {
                    setBanner({
                      type: 'err',
                      text: err instanceof ApiError ? err.message : 'Failed to create slot',
                    });
                  }
                }}
                className="space-y-2"
              >
                <input
                  required
                  value={slotLabel}
                  onChange={(e) => setSlotLabel(e.target.value)}
                  placeholder="e.g. Morning Slot"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={slotStart}
                    onChange={(e) => setSlotStart(e.target.value)}
                    placeholder="09:00"
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  <input
                    value={slotEnd}
                    onChange={(e) => setSlotEnd(e.target.value)}
                    placeholder="12:00"
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-slate-900 py-1.5 text-xs font-semibold text-white"
                >
                  Add Delivery Slot
                </button>
              </form>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Legal &amp; Policy CMS (M20)</h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!legalSlug.trim() || !legalTitle.trim() || !legalContent.trim()) return;
                  try {
                    await apiFetch(`/api/admin/pages/${encodeURIComponent(legalSlug.trim())}`, {
                      method: 'PUT',
                      body: JSON.stringify({
                        title: legalTitle.trim(),
                        body: legalContent.trim(),
                        isPublished: true,
                      }),
                    });
                    setLegalTitle('');
                    setLegalContent('');
                    setBanner({ type: 'ok', text: 'Legal/CMS page published.' });
                  } catch (err) {
                    setBanner({
                      type: 'err',
                      text: err instanceof ApiError ? err.message : 'Failed to save CMS page',
                    });
                  }
                }}
                className="space-y-2"
              >
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    value={legalSlug}
                    onChange={(e) => setLegalSlug(e.target.value)}
                    placeholder="slug (e.g. privacy-policy)"
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-mono"
                  />
                  <input
                    required
                    value={legalTitle}
                    onChange={(e) => setLegalTitle(e.target.value)}
                    placeholder="Page Title"
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                </div>
                <textarea
                  required
                  rows={2}
                  value={legalContent}
                  onChange={(e) => setLegalContent(e.target.value)}
                  placeholder="Policy / Grievance Officer details..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="w-full rounded-lg bg-slate-900 py-1.5 text-xs font-semibold text-white"
                >
                  Save Legal Page
                </button>
              </form>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                Platform Promo &amp; Payment Offers
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!adminCouponCode.trim()) return;
                  try {
                    const rawVal = Number(adminCouponValue);
                    const val =
                      adminCouponType === 'FLAT_CENTS'
                        ? Math.round(rawVal * 100)
                        : Math.round(rawVal);
                    await apiFetch('/api/admin/coupons', {
                      method: 'POST',
                      body: JSON.stringify({
                        code: adminCouponCode.trim().toUpperCase(),
                        description: adminCouponDesc.trim() || undefined,
                        discountType: adminCouponType,
                        discountValue: val,
                        paymentMethod: adminCouponPayMethod || null,
                        offerType: adminCouponPayMethod ? 'PAYMENT_OFFER' : 'PROMOTIONAL',
                      }),
                    });
                    setAdminCouponCode('');
                    setAdminCouponDesc('');
                    setBanner({ type: 'ok', text: 'Platform coupon / payment offer published!' });
                  } catch (err) {
                    setBanner({
                      type: 'err',
                      text: err instanceof ApiError ? err.message : 'Failed to create coupon',
                    });
                  }
                }}
                className="space-y-2"
              >
                <div className="grid grid-cols-2 gap-2">
                  <input
                    required
                    value={adminCouponCode}
                    onChange={(e) => setAdminCouponCode(e.target.value.toUpperCase())}
                    placeholder="Code (e.g. KAIMO10)"
                    className="rounded-lg border border-slate-300 px-2 py-1.5 font-mono text-xs"
                  />
                  <input
                    value={adminCouponDesc}
                    onChange={(e) => setAdminCouponDesc(e.target.value)}
                    placeholder="Offer label (e.g. 10% off UPI)"
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={adminCouponType}
                    onChange={(e) =>
                      setAdminCouponType(e.target.value as 'PERCENT' | 'FLAT_CENTS')
                    }
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  >
                    <option value="PERCENT">% Off</option>
                    <option value="FLAT_CENTS">Flat Off</option>
                  </select>
                  <input
                    type="number"
                    min="1"
                    required
                    value={adminCouponValue}
                    onChange={(e) => setAdminCouponValue(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  <select
                    value={adminCouponPayMethod}
                    onChange={(e) => setAdminCouponPayMethod(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                  >
                    <option value="">All Payments</option>
                    <option value="UPI">UPI Offer</option>
                    <option value="CARD">Card Offer</option>
                    <option value="WALLET">Wallet Offer</option>
                    <option value="NET_BANKING">NetBanking</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-indigo-600 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Publish Promo / Payment Offer
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-4">
          <div className="relative max-w-sm">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search name, email, department..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Department / Store</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{u.fullName}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{u.department || '—'}</div>
                      {u.ownedStores.length > 0 && (
                        <div className="font-medium text-emerald-700">
                          Store: {u.ownedStores.map((s) => s.name).join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          u.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {u.status}
                      </span>
                      {u.mustChangePassword && (
                        <span className="ml-1.5 text-[11px] font-medium text-amber-600">
                          (Temp PW)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        onClick={() => handleResetPassword(u)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <KeyRound className="h-3 w-3" />
                        Reset PW
                      </button>
                      <button
                        onClick={() => handleToggleUserStatus(u)}
                        className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'stores' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stores.map((s) => (
            <div
              key={s.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-slate-900">{s.name}</h3>
                  <div className="mt-1 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                    {s.vendorCategory}
                  </div>
                  <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5" />
                    {s.stallNumber || 'Unassigned Stall'}
                  </div>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    s.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {s.isActive ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-600 space-y-1.5">
                <div>
                  Owner: <strong>{s.owner.fullName}</strong> ({s.owner.email})
                </div>
                <div>
                  Products: <strong>{s._count.products}</strong> · Orders:{' '}
                  <strong>{s._count.vendorOrders}</strong>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      s.kycStatus === 'VERIFIED'
                        ? 'bg-emerald-100 text-emerald-700'
                        : s.kycStatus === 'REJECTED'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    KYC: {s.kycStatus || 'PENDING'}
                  </span>
                  <div className="flex gap-1">
                    {s.kycStatus !== 'VERIFIED' && (
                      <button
                        onClick={() => handleVerifyStoreKyc(s.id, 'VERIFIED')}
                        className="rounded bg-zinc-900 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-zinc-800"
                      >
                        Verify KYC
                      </button>
                    )}
                    {s.kycStatus !== 'REJECTED' && (
                      <button
                        onClick={() => handleVerifyStoreKyc(s.id, 'REJECTED')}
                        className="rounded border border-red-200 px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                      >
                        Reject
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'partners' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Partner</th>
                <th className="px-4 py-3">Vehicle</th>
                <th className="px-4 py-3">Deliveries</th>
                <th className="px-4 py-3">Verification</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {partners.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{p.fullName}</div>
                    <div className="text-xs text-slate-500">{p.phone || p.email}</div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    {p.deliveryProfile
                      ? `${p.deliveryProfile.vehicleType} · ${p.deliveryProfile.vehicleNumber}`
                      : '—'}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-slate-700">
                    {p._count.deliveries}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        p.deliveryProfile?.isVerified
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {p.deliveryProfile?.isVerified ? 'Verified' : 'Pending'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => handleTogglePartnerVerify(p)}
                      className="rounded border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {p.deliveryProfile?.isVerified ? 'Revoke' : 'Verify Partner'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'taxonomy' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">Product Categories</h2>
            <form onSubmit={handleCreateCategory} className="flex gap-2">
              <input
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="New category name (e.g. Seafood)"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Add
              </button>
            </form>
            <div className="divide-y divide-slate-100 text-sm">
              {categories.map((c) => (
                <div key={c.id} className="flex justify-between py-2">
                  <span className="font-medium text-slate-800">{c.name}</span>
                  <span className="font-mono text-xs text-slate-400">{c.slug}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">Delivery Zones</h2>
            <form onSubmit={handleCreateZone} className="grid gap-2 sm:grid-cols-4">
              <input
                required
                value={zoneName}
                onChange={(e) => setZoneName(e.target.value)}
                placeholder="Zone name"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
              />
              <input
                required
                value={zonePostals}
                onChange={(e) => setZonePostals(e.target.value)}
                placeholder="ZIPs"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="flex gap-1">
                <input
                  required
                  type="number"
                  step="0.01"
                  value={zoneFeeDollars}
                  onChange={(e) => setZoneFeeDollars(e.target.value)}
                  className="w-20 rounded-lg border border-slate-300 px-2 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Add
                </button>
              </div>
            </form>
            <div className="divide-y divide-slate-100 text-sm">
              {zones.map((z) => (
                <div key={z.id} className="flex justify-between py-2">
                  <div>
                    <span className="font-medium text-slate-800">{z.name}</span>
                    <span className="ml-2 text-xs text-slate-400">({z.postalCodes})</span>
                  </div>
                  <span className="font-semibold text-emerald-700">{formatMoney(z.feeCents)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Outcome</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Actor Snapshot</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Before → After / Metadata</th>
                <th className="px-4 py-3">Correlation / IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        log.outcome === 'SUCCESS'
                          ? 'bg-emerald-100 text-emerald-700'
                          : log.outcome === 'DENIED'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {log.outcome}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-800">
                    {log.action}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">
                    <div>{log.actor?.fullName || log.actorEmailSnapshot || 'System'}</div>
                    <div className="text-[11px] text-slate-400">
                      {log.actorEmailSnapshot || '—'} ({log.actorRoleSnapshot || 'SYSTEM'})
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">
                    <div>{log.targetType}</div>
                    {log.targetId && (
                      <div className="font-mono text-[10px] text-slate-400 truncate max-w-[120px]">
                        {log.targetId}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 max-w-xs">
                    {log.previousValues && (
                      <div className="truncate text-amber-700">Prev: {log.previousValues}</div>
                    )}
                    {log.newValues && (
                      <div className="truncate text-emerald-700">New: {log.newValues}</div>
                    )}
                    {log.metadata && (
                      <div className="truncate text-slate-500">Meta: {log.metadata}</div>
                    )}
                    {!log.previousValues && !log.newValues && !log.metadata && '—'}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[10px] text-slate-400">
                    <div className="truncate max-w-[110px]">
                      {log.correlationId || '—'}
                    </div>
                    <div>{log.ipAddress || '—'}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Provision User Modal */}
      {showProvisionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">Provision New Enterprise User</h2>
            <p className="mb-4 text-xs text-slate-500">
              Create an account and issue temporary credentials to your team, vendor, or buyer.
            </p>
            <form onSubmit={handleProvisionUser} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Full Name
                  </label>
                  <input
                    required
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Role</label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="CUSTOMER">CUSTOMER</option>
                    <option value="VENDOR">VENDOR</option>
                    <option value="STAFF">STAFF</option>
                    <option value="SUPPORT">SUPPORT</option>
                    <option value="DELIVERY_PARTNER">DELIVERY_PARTNER</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Department
                  </label>
                  <input
                    value={newDepartment}
                    onChange={(e) => setNewDepartment(e.target.value)}
                    placeholder="e.g. Produce"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Phone</label>
                  <input
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {newRole === 'VENDOR' && (
                <div className="grid gap-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-emerald-900">
                      Shop Name (optional)
                    </label>
                    <input
                      value={newStoreName}
                      onChange={(e) => setNewStoreName(e.target.value)}
                      placeholder="e.g. Riverbend Dairy"
                      className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-emerald-900">
                      Vendor Category
                    </label>
                    {vendorCategories.length > 0 ? (
                      <select
                        value={newVendorCategory}
                        onChange={(e) => setNewVendorCategory(e.target.value)}
                        className="w-full rounded-lg border border-emerald-300 bg-white px-2 py-1.5 text-sm"
                      >
                        {vendorCategories.map((cat) => (
                          <option key={cat.id} value={cat.name}>
                            {cat.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={newVendorCategory}
                        onChange={(e) => setNewVendorCategory(e.target.value)}
                        placeholder="Category name"
                        className="w-full rounded-lg border border-emerald-300 bg-white px-2 py-1.5 text-sm"
                      />
                    )}
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-emerald-900">
                      Stall Number
                    </label>
                    <input
                      value={newStallNumber}
                      onChange={(e) => setNewStallNumber(e.target.value)}
                      placeholder="e.g. Stall C-02"
                      className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Temporary Password
                </label>
                <input
                  required
                  minLength={8}
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={mustChange}
                  onChange={(e) => setMustChange(e.target.checked)}
                />
                Require user to set a personal password on first sign-in
              </label>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowProvisionModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Store Modal */}
      {showStoreModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-bold text-slate-900">Create Vendor Store</h2>
            <form onSubmit={handleCreateStore} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Store Name
                </label>
                <input
                  required
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Vendor Category Type
                </label>
                {vendorCategories.length > 0 ? (
                  <select
                    value={storeCategory}
                    onChange={(e) => setStoreCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {vendorCategories.map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    required
                    value={storeCategory}
                    onChange={(e) => setStoreCategory(e.target.value)}
                    placeholder="Category name"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Stall Number
                </label>
                <input
                  value={storeStall}
                  onChange={(e) => setStoreStall(e.target.value)}
                  placeholder="Stall D-01"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Assign Store Owner
                </label>
                <select
                  required
                  value={storeOwnerId}
                  onChange={(e) => setStoreOwnerId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {vendorUsers.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.fullName} ({v.role})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowStoreModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Create Store
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
