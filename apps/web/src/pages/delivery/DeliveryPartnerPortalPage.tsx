import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  KeyRound,
  MapPin,
  PackageCheck,
  Truck,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../api/client';
import { DeliveryPartnerProfile, formatMoney, VehicleType } from '../../types';

interface DeliveryOrderRow {
  id: string;
  orderNumber: string;
  paymentMethod: string;
  totalCents: number;
  status: string;
  deliveryAddress: string | null;
  zoneNameSnapshot: string | null;
  deliveryOtpVerifiedAt: string | null;
  createdAt: string;
  customer: { fullName: string; phone: string | null; email: string | null };
  vendorOrders: Array<{
    id: string;
    store: { name: string; stallNumber: string | null };
    items: Array<{ productNameSnapshot: string; quantity: number; unitSnapshot: string }>;
  }>;
}

export function DeliveryPartnerPortalPage() {
  const [availableOrders, setAvailableOrders] = useState<DeliveryOrderRow[]>([]);
  const [myDeliveries, setMyDeliveries] = useState<DeliveryOrderRow[]>([]);
  const [profile, setProfile] = useState<DeliveryPartnerProfile | null>(null);
  const [otpInputs, setOtpInputs] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [vehicleType, setVehicleType] = useState<VehicleType>('SCOOTER');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');

  const loadData = async () => {
    try {
      const res = await apiFetch<{
        availableOrders: DeliveryOrderRow[];
        myDeliveries: DeliveryOrderRow[];
        profile: DeliveryPartnerProfile | null;
      }>('/api/delivery/orders');
      setAvailableOrders(res.availableOrders);
      setMyDeliveries(res.myDeliveries);
      setProfile(res.profile);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to load deliveries',
      });
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSavePartnerDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/delivery/profile', {
        method: 'POST',
        body: JSON.stringify({
          vehicleType,
          vehicleNumber,
          licenseNumber: licenseNumber || null,
        }),
      });
      setBanner({ type: 'ok', text: 'Delivery partner vehicle details saved!' });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to save vehicle details',
      });
    }
  };

  const handleToggleAvailability = async () => {
    if (!profile) return;
    try {
      await apiFetch('/api/delivery/availability', {
        method: 'PATCH',
        body: JSON.stringify({ isAvailable: !profile.isAvailable }),
      });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Could not update availability',
      });
    }
  };

  const handleClaimOrder = async (orderId: string) => {
    try {
      await apiFetch(`/api/delivery/orders/${orderId}/claim`, { method: 'POST' });
      setBanner({ type: 'ok', text: 'Delivery claimed! Ask customer for their 6-digit OTP at handover.' });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Could not claim order',
      });
    }
  };

  const handleCompleteWithOtp = async (e: React.FormEvent, orderId: string) => {
    e.preventDefault();
    const otpCode = otpInputs[orderId] || '';
    try {
      await apiFetch(`/api/delivery/orders/${orderId}/complete`, {
        method: 'POST',
        body: JSON.stringify({ otpCode }),
      });
      setBanner({ type: 'ok', text: 'Customer Delivery OTP verified! Order marked COMPLETED.' });
      await loadData();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Invalid delivery OTP',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-3">

        {profile && (
          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                profile.isVerified
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              <BadgeCheck className="h-3.5 w-3.5" />
              {profile.isVerified ? 'Verified Partner' : 'Pending Admin Verification'}
            </span>
            <button
              onClick={handleToggleAvailability}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold text-white ${
                profile.isAvailable
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-slate-600 hover:bg-slate-700'
              }`}
            >
              {profile.isAvailable ? 'Online & Available' : 'Offline'}
            </button>
          </div>
        )}
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-3 text-sm ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            {banner.text}
          </span>
          <button onClick={() => setBanner(null)} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {profile === null && (
        <form
          onSubmit={handleSavePartnerDetails}
          className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-6 shadow-sm space-y-4"
        >
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Complete Your Delivery Partner Details
            </h2>
            <p className="text-xs text-slate-600">
              Enter your vehicle and license details to activate your delivery profile.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Vehicle Type
              </label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="BICYCLE">Bicycle</option>
                <option value="SCOOTER">Scooter</option>
                <option value="MOTORCYCLE">Motorcycle</option>
                <option value="CAR">Car</option>
                <option value="VAN">Van</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Vehicle Plate *
              </label>
              <input
                required
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                placeholder="LM-EV-404"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                License # (optional)
              </label>
              <input
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
                placeholder="DL-88120"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Save Vehicle Details &amp; Start Delivering
          </button>
        </form>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Open Delivery Pool */}
        <div className="space-y-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Truck className="h-4 w-4 text-emerald-600" />
            Available Deliveries ({availableOrders.length})
          </h2>
          {availableOrders.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
              No unassigned delivery orders right now.
            </div>
          ) : (
            availableOrders.map((o) => (
              <div
                key={o.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">{o.orderNumber}</span>
                  <span className="font-bold text-emerald-700">
                    {formatMoney(o.totalCents)}
                  </span>
                </div>
                <div className="flex items-start gap-1.5 text-xs text-slate-600">
                  <MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0 text-slate-400" />
                  <span>
                    {o.deliveryAddress} ({o.zoneNameSnapshot}) · Customer: {o.customer.fullName}
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  Stalls: {o.vendorOrders.map((v) => v.store.name).join(', ')} ·{' '}
                  {o.paymentMethod.replace(/_/g, ' ')}
                </div>
                <button
                  onClick={() => handleClaimOrder(o.id)}
                  className="w-full rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Claim Delivery
                </button>
              </div>
            ))
          )}
        </div>

        {/* Assigned Deliveries + Customer OTP Verification */}
        <div className="space-y-3">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <PackageCheck className="h-4 w-4 text-emerald-600" />
            My Assigned Deliveries ({myDeliveries.length})
          </h2>
          {myDeliveries.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
              You have no assigned deliveries yet.
            </div>
          ) : (
            myDeliveries.map((o) => (
              <div
                key={o.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900">{o.orderNumber}</span>
                    <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {o.status}
                    </span>
                  </div>
                  <span className="font-bold text-emerald-700">
                    {formatMoney(o.totalCents)}
                  </span>
                </div>

                <div className="text-xs text-slate-600 space-y-1">
                  <div>
                    <strong>Dropoff:</strong> {o.deliveryAddress} ({o.zoneNameSnapshot})
                  </div>
                  <div>
                    <strong>Customer:</strong> {o.customer.fullName}{' '}
                    {o.customer.phone ? `(${o.customer.phone})` : ''}
                  </div>
                  <div>
                    <strong>Payment:</strong> {o.paymentMethod.replace(/_/g, ' ')}
                  </div>
                </div>

                {o.status !== 'COMPLETED' && o.status !== 'CANCELLED' ? (
                  <form
                    onSubmit={(e) => handleCompleteWithOtp(e, o.id)}
                    className="flex gap-2 border-t border-slate-100 pt-3"
                  >
                    <div className="relative flex-1">
                      <KeyRound className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                      <input
                        required
                        maxLength={6}
                        pattern="\d{6}"
                        placeholder="Customer 6-digit OTP"
                        value={otpInputs[o.id] || ''}
                        onChange={(e) =>
                          setOtpInputs((prev) => ({ ...prev, [o.id]: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 font-mono text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Verify OTP &amp; Deliver
                    </button>
                  </form>
                ) : (
                  <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                    Delivered &amp; Customer OTP Verified
                    {o.deliveryOtpVerifiedAt
                      ? ` at ${new Date(o.deliveryOtpVerifiedAt).toLocaleTimeString()}`
                      : ''}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
