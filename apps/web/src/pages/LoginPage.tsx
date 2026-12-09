import React, { useState } from 'react';
import {
  ArrowRight,
  Bike,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Store,
  Truck,
  User,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../api/client';

export function LoginPage() {
  const { login, loginWithGoogle, register, registerDeliveryPartner } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'driver'>('login');
  const [regSource, setRegSource] = useState<'LOCAL_PHONE' | 'LOCAL_EMAIL' | 'GOOGLE'>(
    'LOCAL_PHONE',
  );
  const [showGoogleModal, setShowGoogleModal] = useState(false);
  const [googleEmail, setGoogleEmail] = useState('');
  const [googleName, setGoogleName] = useState('');

  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(identifier, password);
      } else if (mode === 'register') {
        await register({
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
          authProvider: regSource,
          fullName,
          password,
        });
      } else {
        await registerDeliveryPartner({
          email: email.trim() || undefined,
          phone: phone.trim(),
          fullName,
          password,
        });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to authenticate');
    } finally {
      setSubmitting(false);
    }
  };

  const heading =
    mode === 'login'
      ? 'Sign in to your account'
      : mode === 'register'
        ? 'Create buyer account'
        : 'Join delivery fleet';

  const subheading =
    mode === 'login'
      ? 'Enter your email or mobile number to continue.'
      : mode === 'register'
        ? 'Shop local neighborhood stalls with OTP-secured delivery.'
        : 'Register with your mobile number, verify OTP, and start delivering.';

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-white">
      {/* Left Brand & E-Commerce Showcase Panel (Clean Warm Stone) */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between border-r border-zinc-200 bg-stone-100 p-12 text-zinc-900">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md">
            <Store className="h-6 w-6" />
          </div>
          <div>
            <div className="text-xl font-extrabold tracking-tight text-zinc-900">
              Kaimo
            </div>
            <div className="text-xs font-medium text-zinc-500">Everything Local, Delivered Fast</div>
          </div>
        </div>

        <div className="max-w-lg space-y-6">
          <h2 className="text-4xl font-extrabold leading-tight tracking-tight text-zinc-900">
            Fresh local shops, <span className="text-indigo-600">delivered with trust.</span>
          </h2>
          <p className="text-sm leading-relaxed text-zinc-600">
            Connect neighborhood vendors, buyers, and verified delivery partners on one clean,
            admin-governed marketplace.
          </p>

          <div className="grid gap-3.5 pt-2">
            <div className="flex items-start gap-3.5 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                <Store className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-zinc-900">
                  Radius-Aware Local Stalls
                </div>
                <div className="text-xs text-zinc-500">
                  Shop verified produce, bakery, and pantry vendors within your delivery radius.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <Truck className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-zinc-900">
                  OTP-Verified Handover &amp; Couriers
                </div>
                <div className="text-xs text-zinc-500">
                  Every doorstep delivery is confirmed with a 6-digit customer OTP or tracked courier.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3.5 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-zinc-900">
                  UPI, Card &amp; Multi-Currency
                </div>
                <div className="text-xs text-zinc-500">
                  Seamless UPI deep-links, promo coupons, returns, and live currency conversion.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-zinc-500">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            OTP-Verified Accounts
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            Full Audit Trail
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            Enterprise RBAC
          </span>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex flex-1 items-center justify-center bg-white px-6 py-10 sm:px-12">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile Brand Header */}
          <div className="flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-extrabold text-zinc-900">Kaimo</div>
              <div className="text-xs text-zinc-500">Everything Local, Delivered Fast</div>
            </div>
          </div>

          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900">{heading}</h1>
            <p className="mt-1 text-sm text-zinc-500">{subheading}</p>
          </div>

          {/* Segmented Mode Tabs */}
          <div className="grid grid-cols-3 rounded-xl bg-zinc-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`rounded-lg py-2.5 transition ${
                mode === 'login' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 transition ${
                mode === 'register'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Customer
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('driver');
                setError('');
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2.5 transition ${
                mode === 'driver'
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-800'
              }`}
            >
              <Bike className="h-3.5 w-3.5" />
              Partner
            </button>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'login' ? (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
                  Email or Mobile Number
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-3 h-4 w-4 text-zinc-400" />
                  <input
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="name@localmarket.com or +15550104"
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 py-2.5 pl-10 pr-3.5 text-sm transition focus:border-zinc-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                  />
                </div>
              </div>
            ) : (
              <>
                {mode === 'register' && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
                      Sign-Up Method
                    </label>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      {(
                        [
                          { key: 'LOCAL_PHONE', label: 'Mobile' },
                          { key: 'LOCAL_EMAIL', label: 'Email' },
                          { key: 'GOOGLE', label: 'Google / SSO' },
                        ] as const
                      ).map((src) => (
                        <button
                          key={src.key}
                          type="button"
                          onClick={() => {
                            if (src.key === 'GOOGLE') {
                              setShowGoogleModal(true);
                            } else {
                              setRegSource(src.key);
                            }
                          }}
                          className={`rounded-xl border py-2 font-semibold transition ${
                            regSource === src.key
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                          }`}
                        >
                          {src.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="absolute left-3.5 top-3 h-4 w-4 text-zinc-400" />
                    <input
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 py-2.5 pl-10 pr-3.5 text-sm transition focus:border-zinc-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
                    Mobile Number {(mode === 'driver' || regSource === 'LOCAL_PHONE') && '*'}
                  </label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-3 h-4 w-4 text-zinc-400" />
                    <input
                      required={mode === 'driver' || regSource === 'LOCAL_PHONE'}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+15550199"
                      className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 py-2.5 pl-10 pr-3.5 text-sm transition focus:border-zinc-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
                    Email Address{' '}
                    {mode === 'register' && regSource !== 'LOCAL_PHONE' ? '*' : '(optional)'}
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-3 h-4 w-4 text-zinc-400" />
                    <input
                      type="email"
                      required={mode === 'register' && regSource !== 'LOCAL_PHONE'}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alex@example.com"
                      className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 py-2.5 pl-10 pr-3.5 text-sm transition focus:border-zinc-900 focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-zinc-700">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 h-4 w-4 text-zinc-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'login' ? 1 : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 py-2.5 pl-10 pr-10 text-sm transition focus:border-zinc-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-2.5 rounded p-0.5 text-zinc-400 hover:text-zinc-600"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {mode !== 'login' && (
                <p className="mt-1.5 text-[11px] text-zinc-400">
                  Min 8 chars with uppercase, lowercase, and a number. Details are captured after OTP verification.
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
            >
              <span>
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign In to Portal'
                    : mode === 'register'
                      ? 'Continue to OTP Verification'
                      : 'Register & Verify OTP'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>

            {mode !== 'driver' && (
              <button
                type="button"
                onClick={() => setShowGoogleModal(true)}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-zinc-300 bg-white py-2.5 text-sm font-semibold text-zinc-800 shadow-sm transition hover:bg-zinc-50"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.2 14.7 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
                  />
                </svg>
                Continue with Google
              </button>
            )}
          </form>

          <div className="border-t border-zinc-100 pt-4 text-xs text-zinc-500">
            {mode === 'login' ? (
              <p>
                Admin bootstrap: <span className="font-mono text-zinc-700">admin@localmarket.com</span>.
                Vendors &amp; Staff are provisioned by your Admin.
              </p>
            ) : (
              <p>
                After creating your account, you will verify a 6-digit OTP before entering
                additional details.
              </p>
            )}
          </div>
        </div>
      </div>
      {/* Google SSO Account Modal */}
      {showGoogleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.2 14.7 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
                  />
                </svg>
                <h2 className="text-base font-bold text-slate-900">Sign in with Google</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGoogleModal(false)}
                className="text-xs font-semibold text-slate-400 hover:text-slate-700"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Enter your Google account email to sign in instantly to Kaimo.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError('');
                setSubmitting(true);
                try {
                  await loginWithGoogle({
                    email: googleEmail.trim(),
                    fullName: googleName.trim() || undefined,
                  });
                  setShowGoogleModal(false);
                } catch (err) {
                  setError(err instanceof ApiError ? err.message : 'Google sign-in failed');
                } finally {
                  setSubmitting(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Google Email *
                </label>
                <input
                  type="email"
                  required
                  value={googleEmail}
                  onChange={(e) => setGoogleEmail(e.target.value)}
                  placeholder="you@gmail.com"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Display Name (optional)
                </label>
                <input
                  type="text"
                  value={googleName}
                  onChange={(e) => setGoogleName(e.target.value)}
                  placeholder="Your Name"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {submitting ? 'Signing in...' : 'Continue with Google'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
