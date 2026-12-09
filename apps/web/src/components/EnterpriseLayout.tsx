import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  BadgeCheck,
  Bell,
  Building2,
  ClipboardList,
  Globe,
  LifeBuoy,
  LogOut,
  Menu,
  Package,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import {
  AppNotification,
  COUNTRY_CURRENCIES,
  getActiveCurrency,
  getBaseCurrency,
  getExchangeRate,
  setActiveCurrency,
} from '../types';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

export function EnterpriseLayout({ children }: { children: React.ReactNode }) {
  const { user, logout, refreshUser } = useAuth();
  const { totalCount } = useCart();
  const location = useLocation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [channel, setChannel] = useState<'EMAIL' | 'SMS_OTP'>('EMAIL');
  const [otpCode, setOtpCode] = useState('');
  const [previewCode, setPreviewCode] = useState('');
  const [verifyMsg, setVerifyMsg] = useState('');
  const [verifyErr, setVerifyErr] = useState('');
  const [currency, setCurrencyState] = useState(getActiveCurrency());
  const baseCurrency = getBaseCurrency();

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifs, setShowNotifs] = useState(false);

  const loadNotifications = async () => {
    try {
      const res = await apiFetch<{ notifications: AppNotification[]; unreadCount: number }>(
        '/api/modules/notifications',
      );
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      // ignore background notification errors
    }
  };

  useEffect(() => {
    if (user) {
      loadNotifications();
    }
  }, [user?.id]);

  useEffect(() => {
    const onCurrencyChange = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail) setCurrencyState(detail);
    };
    window.addEventListener('lm-currency-change', onCurrencyChange);
    return () => window.removeEventListener('lm-currency-change', onCurrencyChange);
  }, []);

  if (!user) return null;

  const navItems: NavItem[] = [];
  if (user.role === 'ADMIN') {
    navItems.push(
      { to: '/admin', label: 'Admin Console', icon: <ShieldCheck className="h-4 w-4" /> },
      { to: '/vendor', label: 'Vendor Operations', icon: <Store className="h-4 w-4" /> },
      { to: '/delivery', label: 'Deliveries', icon: <Truck className="h-4 w-4" /> },
      { to: '/market', label: 'Kaimo Storefront', icon: <ShoppingBag className="h-4 w-4" /> },
      { to: '/orders', label: 'My Orders', icon: <ClipboardList className="h-4 w-4" /> },
      { to: '/wallet', label: 'Wallet & Addresses', icon: <Wallet className="h-4 w-4" /> },
      { to: '/support', label: 'Support Desk', icon: <LifeBuoy className="h-4 w-4" /> },
    );
  } else if (user.role === 'VENDOR') {
    navItems.push(
      { to: '/vendor', label: 'Vendor Portal', icon: <Package className="h-4 w-4" /> },
      { to: '/market', label: 'Kaimo Storefront', icon: <ShoppingBag className="h-4 w-4" /> },
      { to: '/support', label: 'Support Desk', icon: <LifeBuoy className="h-4 w-4" /> },
    );
  } else if (user.role === 'DELIVERY_PARTNER') {
    navItems.push(
      { to: '/delivery', label: 'Delivery Portal', icon: <Truck className="h-4 w-4" /> },
      { to: '/support', label: 'Support Desk', icon: <LifeBuoy className="h-4 w-4" /> },
    );
  } else if (user.role === 'STAFF') {
    navItems.push(
      { to: '/fulfillment', label: 'Fulfillment Desk', icon: <ClipboardList className="h-4 w-4" /> },
      { to: '/delivery', label: 'Deliveries', icon: <Truck className="h-4 w-4" /> },
      { to: '/market', label: 'Kaimo Storefront', icon: <ShoppingBag className="h-4 w-4" /> },
      { to: '/support', label: 'Support Desk', icon: <LifeBuoy className="h-4 w-4" /> },
    );
  } else if (user.role === 'SUPPORT') {
    navItems.push(
      { to: '/support', label: 'Support Desk', icon: <LifeBuoy className="h-4 w-4" /> },
      { to: '/market', label: 'Kaimo Storefront', icon: <ShoppingBag className="h-4 w-4" /> },
    );
  } else {
    navItems.push(
      { to: '/market', label: 'Kaimo Store', icon: <ShoppingBag className="h-4 w-4" /> },
      { to: '/orders', label: 'My Orders', icon: <ClipboardList className="h-4 w-4" /> },
      { to: '/wallet', label: 'Wallet & Addresses', icon: <Wallet className="h-4 w-4" /> },
      { to: '/support', label: 'Support Desk', icon: <LifeBuoy className="h-4 w-4" /> },
    );
  }

  const handleSendOtp = async (selectedChannel: 'EMAIL' | 'SMS_OTP') => {
    setChannel(selectedChannel);
    setVerifyErr('');
    setVerifyMsg('');
    setPreviewCode('');
    try {
      const res = await apiFetch<{ message: string; devPreviewCode?: string }>(
        '/api/auth/verification/send',
        {
          method: 'POST',
          body: JSON.stringify({ channel: selectedChannel }),
        },
      );
      setVerifyMsg(res.message);
      if (res.devPreviewCode) setPreviewCode(res.devPreviewCode);
    } catch (err) {
      setVerifyErr(err instanceof ApiError ? err.message : 'Failed to send code');
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyErr('');
    setVerifyMsg('');
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/verification/verify', {
        method: 'POST',
        body: JSON.stringify({ channel, code: otpCode }),
      });
      setVerifyMsg(res.message);
      setOtpCode('');
      setPreviewCode('');
      await refreshUser();
    } catch (err) {
      setVerifyErr(err instanceof ApiError ? err.message : 'Verification failed');
    }
  };

  const isVerified = Boolean(user.emailVerified || user.phoneVerified);
  const activeNav = navItems.find((i) => location.pathname.startsWith(i.to));
  const fxRate = getExchangeRate(baseCurrency, currency);

  const renderSidebarContent = () => (
    <>
      <div className="flex items-center gap-3 border-b border-zinc-200 px-5 py-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
          <ShoppingBag className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <div className="truncate text-base font-extrabold tracking-tight text-zinc-900">
            Kaimo
          </div>
          <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-indigo-600">
            Marketplace
          </div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4">
        <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
          Workspace Menu
        </div>
        {navItems.map((item) => {
          const active = location.pathname.startsWith(item.to);
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-zinc-600 hover:bg-indigo-50 hover:text-indigo-700'
              }`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-zinc-200 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-zinc-900">{user.fullName}</div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-600">
              {user.role}
            </div>
          </div>
        </div>
        <button
          onClick={logout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex bg-zinc-50">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-52 md:shrink-0 md:flex-col border-r border-zinc-200 bg-white sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-zinc-950/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col overflow-y-auto border-r border-zinc-200 bg-white shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close Menu"
              className="absolute right-3 top-3.5 rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            >
              <X className="h-5 w-5" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-b border-zinc-200 bg-white px-4">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-zinc-200 p-1.5 text-zinc-600 md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white md:hidden">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div className="text-sm font-bold text-zinc-900">
              {activeNav?.label || 'Kaimo'}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Country & Currency (Admin-only selector; read-only for Customers/Vendors) */}
            <div className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs">
              <Globe className="h-3.5 w-3.5 text-indigo-600" />
              {user.role === 'ADMIN' ? (
                <select
                  aria-label="Country Currency"
                  value={currency}
                  onChange={(e) => setActiveCurrency(e.target.value)}
                  className="bg-transparent font-semibold text-zinc-800 focus:outline-none cursor-pointer"
                >
                  {COUNTRY_CURRENCIES.map((c) => (
                    <option key={c.currency} value={c.currency}>
                      {c.country} ({c.symbol})
                    </option>
                  ))}
                </select>
              ) : (
                <span className="font-semibold text-zinc-800">
                  {(() => {
                    const m = COUNTRY_CURRENCIES.find((c) => c.currency === currency);
                    return m ? `${m.country} (${m.symbol})` : currency;
                  })()}
                </span>
              )}
              {currency !== baseCurrency && user.role === 'ADMIN' && (
                <span className="hidden lg:inline rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">
                  1 {baseCurrency} = {fxRate.toFixed(2)} {currency}
                </span>
              )}
            </div>

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowNotifs((v) => !v);
                  loadNotifications();
                }}
                aria-label="Notifications"
                className="relative rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-700 hover:bg-zinc-50"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
              {showNotifs && (
                <div className="fixed inset-x-3 top-14 z-50 rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-2xl sm:absolute sm:inset-auto sm:right-0 sm:mt-2 sm:w-80">
                  <div className="mb-2 flex items-center justify-between border-b border-zinc-100 pb-2">
                    <span className="text-xs font-bold text-zinc-900">
                      Notifications
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowNotifs(false)}
                      className="text-xs text-zinc-400 hover:text-zinc-700"
                    >
                      Close
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center text-xs text-zinc-500">
                      No notifications yet.
                    </p>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto">
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={async () => {
                            if (!n.isRead) {
                              await apiFetch(`/api/modules/notifications/${n.id}/read`, {
                                method: 'PATCH',
                              });
                              loadNotifications();
                            }
                          }}
                          className={`cursor-pointer rounded-lg border p-2.5 text-xs ${
                            n.isRead
                              ? 'border-zinc-100 bg-zinc-50 text-zinc-600'
                              : 'border-emerald-200 bg-emerald-50/50 text-zinc-900'
                          }`}
                        >
                          <div className="font-semibold">{n.title}</div>
                          <div className="mt-0.5 text-[11px] opacity-80">{n.message}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setShowVerifyModal(true);
                setVerifyErr('');
                setVerifyMsg('');
              }}
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold border transition ${
                isVerified
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              {isVerified ? (
                <BadgeCheck className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {isVerified ? 'Verified' : 'Verify OTP'}
              </span>
            </button>

            {(user.role === 'CUSTOMER' || user.role === 'ADMIN') &&
              !location.pathname.startsWith('/market') && (
              <Link
                to="/market?cart=open"
                className="relative flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <ShoppingCart className="h-3.5 w-3.5 text-indigo-600" />
                <span className="hidden sm:inline">Cart</span>
                {totalCount > 0 && (
                  <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-bold text-white">
                    {totalCount}
                  </span>
                )}
              </Link>
            )}
          </div>
        </header>

        <main key={currency} className="w-full flex-1 px-2.5 py-2.5 pb-24 sm:px-4 md:pb-4">
          {children}
        </main>

        {/* Native Mobile App Bottom Navigation Bar */}
        <nav className="fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-zinc-200 bg-white/95 px-1 py-1.5 backdrop-blur-md md:hidden shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
          {navItems.slice(0, 4).map((item) => {
            const active = location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition ${
                  active ? 'text-indigo-600' : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <div
                  className={`flex h-7 w-10 items-center justify-center rounded-full transition ${
                    active ? 'bg-indigo-50 text-indigo-600' : ''
                  }`}
                >
                  {item.icon}
                </div>
                <span className="truncate max-w-[72px]">{item.label.replace('Kaimo ', '')}</span>
              </Link>
            );
          })}
          {(user.role === 'CUSTOMER' || user.role === 'ADMIN') && (
            <Link
              to="/market?cart=open"
              className="relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold text-zinc-600"
            >
              <div className="relative flex h-7 w-10 items-center justify-center rounded-full">
                <ShoppingCart className="h-4 w-4 text-indigo-600" />
                {totalCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-600 px-1 text-[9px] font-bold text-white">
                    {totalCount}
                  </span>
                )}
              </div>
              <span>Cart</span>
            </Link>
          )}
        </nav>
      </div>

      {showVerifyModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:max-w-md sm:rounded-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                Email &amp; Mobile OTP Verification
              </h2>
              <button
                onClick={() => setShowVerifyModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                <div>
                  <div className="font-semibold text-slate-800">
                    Email: {user.email || 'Not set'}
                  </div>
                  <div className={user.emailVerified ? 'text-emerald-600' : 'text-amber-600'}>
                    {user.emailVerified ? 'Verified' : 'Unverified'}
                  </div>
                </div>
                {user.email && !user.emailVerified && (
                  <button
                    type="button"
                    onClick={() => handleSendOtp('EMAIL')}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
                  >
                    Send Email OTP
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
                <div>
                  <div className="font-semibold text-slate-800">
                    Mobile: {user.phone || 'Not set'}
                  </div>
                  <div className={user.phoneVerified ? 'text-emerald-600' : 'text-amber-600'}>
                    {user.phoneVerified ? 'Verified' : 'Unverified'}
                  </div>
                </div>
                {user.phone && !user.phoneVerified && (
                  <button
                    type="button"
                    onClick={() => handleSendOtp('SMS_OTP')}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
                  >
                    Send SMS OTP
                  </button>
                )}
              </div>
            </div>

            {verifyMsg && (
              <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                <div>{verifyMsg}</div>
                {previewCode && (
                  <div className="mt-1 font-mono font-bold">
                    Dev Sandbox OTP Code: {previewCode}
                  </div>
                )}
              </div>
            )}
            {verifyErr && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {verifyErr}
              </div>
            )}

            <form onSubmit={handleVerifyOtp} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Enter 6-Digit Code ({channel})
                </label>
                <input
                  required
                  maxLength={6}
                  pattern="\d{6}"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-center text-lg tracking-widest"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-slate-900 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Verify Code
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
