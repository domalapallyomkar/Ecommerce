import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Gift,
  MapPin,
  Plus,
  ShieldAlert,
  Trash2,
  Wallet,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../api/client';
import { LocationPickerModal } from '../../components/LocationPickerModal';
import {
  CustomerAddress,
  WalletTransaction,
  formatMoney,
} from '../../types';

export function WalletAndAddressesPage() {
  const [balanceCents, setBalanceCents] = useState(0);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Topup form
  const [topupAmount, setTopupAmount] = useState('500');
  const [topupRef, setTopupRef] = useState('');

  // Referral state
  const [referralCode, setReferralCode] = useState('');
  const [alreadyReferred, setAlreadyReferred] = useState(false);
  const [referralCount, setReferralCount] = useState(0);
  const [bonusPerReferralCents, setBonusPerReferralCents] = useState(500);
  const [friendCode, setFriendCode] = useState('');

  // Address form
  const [label, setLabel] = useState('Home');
  const [line, setLine] = useState('');
  const [pincode, setPincode] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [isDefault, setIsDefault] = useState(true);
  const [showMap, setShowMap] = useState(false);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [w, a, r] = await Promise.all([
        apiFetch<{ balanceCents: number; transactions: WalletTransaction[] }>(
          '/api/modules/wallet',
        ),
        apiFetch<{ addresses: CustomerAddress[] }>('/api/modules/addresses'),
        apiFetch<{
          referralCode: string;
          alreadyReferred: boolean;
          referralCount: number;
          bonusPerReferralCents: number;
        }>('/api/modules/referral').catch(() => null),
      ]);
      setBalanceCents(w.balanceCents);
      setTransactions(w.transactions);
      setAddresses(a.addresses);
      if (r) {
        setReferralCode(r.referralCode);
        setAlreadyReferred(r.alreadyReferred);
        setReferralCount(r.referralCount);
        setBonusPerReferralCents(r.bonusPerReferralCents);
      }
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to load wallet & addresses.',
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleTopup(e: React.FormEvent) {
    e.preventDefault();
    const amountNum = Number(topupAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) return;
    setError(null);
    try {
      const res = await apiFetch<{ balanceCents: number }>('/api/modules/wallet/topup', {
        method: 'POST',
        body: JSON.stringify({
          amountCents: Math.round(amountNum * 100),
          reference: topupRef.trim() || undefined,
        }),
      });
      setBalanceCents(res.balanceCents);
      setTopupRef('');
      setNotice('Wallet credited successfully.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Top-up failed.');
    }
  }

  async function handleAddAddress(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim() || !line.trim()) return;
    setError(null);
    try {
      await apiFetch('/api/modules/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label: label.trim(),
          line: line.trim(),
          pincode: pincode.trim() || undefined,
          latitude: latitude ?? undefined,
          longitude: longitude ?? undefined,
          isDefault,
        }),
      });
      setLine('');
      setPincode('');
      setLatitude(null);
      setLongitude(null);
      setNotice('Address saved to address book.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save address.');
    }
  }

  async function handleDeleteAddress(id: string) {
    try {
      await apiFetch(`/api/modules/addresses/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete address.');
    }
  }

  return (
    <div className="space-y-4">

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            onClick={() => setNotice(null)}
            className="text-xs font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading account data...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Refer & Earn Bonus Banner */}
          <div className="lg:col-span-2 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-violet-50 p-5 shadow-sm">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-indigo-700">
                  <Gift className="h-5 w-5" />
                  <h2 className="text-base font-bold text-slate-900">
                    Refer &amp; Earn Wallet Bonus
                  </h2>
                </div>
                <p className="text-xs text-slate-600">
                  Share your code with friends — you both earn{' '}
                  <strong className="text-indigo-700">
                    {formatMoney(bonusPerReferralCents)}
                  </strong>{' '}
                  in your Kaimo Wallet! ({referralCount} referral{referralCount === 1 ? '' : 's'}{' '}
                  completed)
                </p>
                {referralCode && (
                  <div className="mt-2 inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-white px-3 py-1.5">
                    <span className="font-mono text-sm font-bold text-indigo-700">
                      {referralCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(referralCode);
                        setNotice(`Copied referral code ${referralCode}`);
                      }}
                      className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <Copy className="h-3 w-3" />
                      Copy
                    </button>
                  </div>
                )}
              </div>

              {!alreadyReferred ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!friendCode.trim()) return;
                    setError(null);
                    try {
                      await apiFetch('/api/modules/referral/apply', {
                        method: 'POST',
                        body: JSON.stringify({ code: friendCode.trim() }),
                      });
                      setFriendCode('');
                      setNotice('Referral bonus credited to your wallet!');
                      await loadAll();
                    } catch (err) {
                      setError(
                        err instanceof ApiError ? err.message : 'Failed to apply referral code.',
                      );
                    }
                  }}
                  className="flex gap-2"
                >
                  <input
                    value={friendCode}
                    onChange={(e) => setFriendCode(e.target.value.toUpperCase())}
                    placeholder="Enter friend's code"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Claim Bonus
                  </button>
                </form>
              ) : (
                <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
                  Welcome Referral Bonus Claimed
                </span>
              )}
            </div>
          </div>

          {/* Wallet Panel */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="h-5 w-5 text-indigo-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Digital Wallet
                </h2>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-500">Available Balance</div>
                <div className="text-2xl font-bold text-indigo-700">
                  {formatMoney(balanceCents)}
                </div>
              </div>
            </div>

            <form
              onSubmit={handleTopup}
              className="grid grid-cols-1 gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-3"
            >
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Add Amount (base units)
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={topupAmount}
                  onChange={(e) => setTopupAmount(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Reference (optional)
                </label>
                <input
                  type="text"
                  value={topupRef}
                  onChange={(e) => setTopupRef(e.target.value)}
                  placeholder="UPI / Card ref"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  Add Funds
                </button>
              </div>
            </form>

            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Wallet Ledger
              </h3>
              {transactions.length === 0 ? (
                <p className="text-xs text-slate-500">No wallet transactions yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between py-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-800">
                          {tx.note || tx.type}
                        </div>
                        <div className="text-slate-500">
                          {new Date(tx.createdAt).toLocaleString()}
                          {tx.reference ? ` • Ref: ${tx.reference}` : ''}
                        </div>
                      </div>
                      <div className="text-right">
                        <div
                          className={`font-bold ${
                            tx.amountCents >= 0
                              ? 'text-emerald-700'
                              : 'text-red-700'
                          }`}
                        >
                          {tx.amountCents >= 0 ? '+' : ''}
                          {formatMoney(tx.amountCents)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Bal: {formatMoney(tx.balanceAfterCents)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Address Book Panel */}
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-slate-700" />
              <h2 className="text-base font-bold text-slate-900">
                Saved Delivery Addresses
              </h2>
            </div>

            <form
              onSubmit={handleAddAddress}
              className="space-y-3 rounded-lg bg-slate-50 p-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Label
                  </label>
                  <input
                    type="text"
                    required
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="Home, Office, Hostel..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Pincode / Postal Code
                  </label>
                  <input
                    type="text"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                    placeholder="500001"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Full Street Address
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={line}
                    onChange={(e) => setLine(e.target.value)}
                    placeholder="House/Flat, Street, Landmark"
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowMap(true)}
                    className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Pick on Map
                  </button>
                </div>
                {latitude !== null && longitude !== null && (
                  <p className="mt-1 text-[11px] text-emerald-700">
                    Pinned coordinates: {latitude.toFixed(5)}, {longitude.toFixed(5)}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                  />
                  Set as default address
                </label>
                <button
                  type="submit"
                  className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Save Address
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {addresses.length === 0 ? (
                <p className="text-xs text-slate-500">No saved addresses yet.</p>
              ) : (
                addresses.map((addr) => (
                  <div
                    key={addr.id}
                    className="flex items-start justify-between rounded-lg border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">
                          {addr.label}
                        </span>
                        {addr.isDefault && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            Default
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-slate-700">{addr.line}</p>
                      {(addr.pincode || addr.latitude) && (
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {addr.pincode ? `Pin: ${addr.pincode}` : ''}
                          {addr.latitude !== null && addr.longitude !== null
                            ? ` • GPS: ${addr.latitude.toFixed(4)}, ${addr.longitude.toFixed(4)}`
                            : ''}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => handleDeleteAddress(addr.id)}
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="Delete address"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {showMap && (
        <LocationPickerModal
          title="Pick Delivery Address"
          initialLat={latitude}
          initialLng={longitude}
          initialAddress={line}
          onClose={() => setShowMap(false)}
          onConfirm={({ lat, lng, address }) => {
            setLatitude(lat);
            setLongitude(lng);
            if (address && !line.trim()) {
              setLine(address);
            }
            setShowMap(false);
          }}
        />
      )}
    </div>
  );
}
