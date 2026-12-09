import React, { useEffect, useState } from 'react';
import { Package, Truck } from 'lucide-react';
import { apiFetch } from '../../api/client';
import { CourierShipment, formatMoney, Order } from '../../types';

interface FulfillmentOrder extends Order {
  customer: { fullName: string; email: string | null; phone: string | null };
}

interface ShipmentRow extends CourierShipment {
  order: {
    id: string;
    orderNumber: string;
    status: string;
    deliveryAddress: string | null;
    totalCents: number;
    customer: { fullName: string; phone: string | null };
  };
}

const SHIPMENT_STATUSES = [
  'LABEL_CREATED',
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'EXCEPTION',
] as const;

export function FulfillmentDeskPage() {
  const [orders, setOrders] = useState<FulfillmentOrder[]>([]);
  const [shipments, setShipments] = useState<ShipmentRow[]>([]);
  const [locationInputs, setLocationInputs] = useState<Record<string, string>>({});

  const loadData = () => {
    Promise.all([
      apiFetch<{ orders: FulfillmentOrder[] }>('/api/market/orders/fulfillment'),
      apiFetch<{ shipments: ShipmentRow[] }>('/api/delivery/shipments'),
    ]).then(([oRes, sRes]) => {
      setOrders(oRes.orders);
      setShipments(sRes.shipments);
    });
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleUpdateShipment = async (shipmentId: string, status: string) => {
    await apiFetch(`/api/delivery/shipments/${shipmentId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        ...(locationInputs[shipmentId] ? { lastLocation: locationInputs[shipmentId] } : {}),
      }),
    });
    loadData();
  };

  return (
    <div className="space-y-6">
      <div className="hidden" />

      {/* Courier Shipments */}
      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Package className="h-4 w-4 text-sky-600" />
          Courier Shipments ({shipments.length})
        </h2>
        {shipments.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
            No courier shipments created yet.
          </div>
        ) : (
          shipments.map((s) => (
            <div
              key={s.id}
              className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <div className="font-bold text-slate-900">
                  {s.trackingNumber} · {s.courierService.name}
                </div>
                <div className="text-xs text-slate-500">
                  Order {s.order.orderNumber} · {s.order.customer.fullName} ·{' '}
                  {s.order.deliveryAddress}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  placeholder={s.lastLocation || 'Update location...'}
                  value={locationInputs[s.id] || ''}
                  onChange={(e) =>
                    setLocationInputs((prev) => ({ ...prev, [s.id]: e.target.value }))
                  }
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <select
                  value={s.status}
                  onChange={(e) => handleUpdateShipment(s.id, e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold"
                >
                  {SHIPMENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))
        )}
      </div>

      {/* All Orders */}
      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Truck className="h-4 w-4 text-emerald-600" />
          All Fulfillment Orders ({orders.length})
        </h2>
        {orders.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            No orders awaiting fulfillment.
          </div>
        ) : (
          orders.map((o) => (
            <div
              key={o.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900">
                    {o.orderNumber} — {o.customer.fullName}
                  </div>
                  <div className="text-xs text-slate-500">
                    {o.fulfillmentType} · {o.zoneNameSnapshot}{' '}
                    {o.deliveryAddress ? `· ${o.deliveryAddress}` : ''}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-bold text-emerald-700">{formatMoney(o.totalCents)}</div>
                  <div className="text-xs font-semibold text-slate-600">{o.status}</div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
