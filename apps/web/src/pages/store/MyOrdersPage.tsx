import React, { useEffect, useState } from 'react';
import {
  ClipboardList,
  FileText,
  KeyRound,
  Printer,
  RotateCcw,
  ShieldCheck,
  Star,
  Store,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../api/client';
import { formatMoney, Order, VendorOrder } from '../../types';

export function MyOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  const [showPolicy, setShowPolicy] = useState(false);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{ productId: string; name: string } | null>(
    null,
  );
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [returnTarget, setReturnTarget] = useState<{
    orderId: string;
    orderNumber: string;
    vo: VendorOrder;
  } | null>(null);
  const [reason, setReason] = useState('QUALITY_ISSUE');
  const [description, setDescription] = useState('');

  const loadOrders = () => {
    apiFetch<{ orders: Order[] }>('/api/market/orders/mine')
      .then((res) => setOrders(res.orders))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOrders();
  }, []);

  const handleCancelOrder = async (orderId: string) => {
    try {
      await apiFetch(`/api/market/orders/${orderId}/cancel`, { method: 'POST' });
      setMessage('Order cancelled and stock restored.');
      loadOrders();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : 'Unable to cancel order');
    }
  };

  const handleRequestReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnTarget) return;
    try {
      await apiFetch(`/api/market/orders/${returnTarget.orderId}/returns`, {
        method: 'POST',
        body: JSON.stringify({
          vendorOrderId: returnTarget.vo.id,
          reason,
          description,
        }),
      });
      setMessage(`Return request submitted for ${returnTarget.vo.store.name}.`);
      setReturnTarget(null);
      setDescription('');
      loadOrders();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : 'Could not submit return');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-end">
        <button
          onClick={() => setShowPolicy(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          Customer Return Policy
        </button>
      </div>

      {message && (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700">
          {message}
        </div>
      )}

      {loading ? (
        <div className="text-sm text-slate-500">Loading orders...</div>
      ) : orders.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          <ClipboardList className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          You have not placed any orders yet.
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div
              key={order.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="font-bold text-slate-900">
                    {order.orderNumber}
                    {order.invoiceNumber && (
                      <span className="ml-2 font-mono text-xs font-medium text-slate-500">
                        ({order.invoiceNumber})
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {new Date(order.createdAt).toLocaleString()} · {order.fulfillmentType} (
                    {order.zoneNameSnapshot}) · {order.paymentMethod.replace(/_/g, ' ')}
                    {order.taxCents ? ` · GST ${formatMoney(order.taxCents)}` : ''}
                    {order.couponCode ? ` · Promo ${order.couponCode}` : ''}
                    {order.scheduledFor
                      ? ` · Scheduled: ${new Date(order.scheduledFor).toLocaleString()}`
                      : ''}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
                    {order.status === 'COMPLETED'
                      ? 'Delivered'
                      : order.status === 'CANCELLED'
                        ? 'Cancelled'
                        : order.deliveryPartner ||
                            order.vendorOrders.some((v) => v.status === 'READY')
                          ? 'Out for Delivery'
                          : order.vendorOrders.some(
                                (v) => v.status === 'CONFIRMED' || v.status === 'PACKING',
                              )
                            ? 'Accepted · Preparing'
                            : 'Awaiting Store Acceptance'}
                  </span>
                  <span className="text-base font-bold text-emerald-700">
                    {formatMoney(order.totalCents)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setInvoiceOrder(order)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <FileText className="h-3.5 w-3.5 text-indigo-600" />
                    Bill / Invoice
                  </button>
                  {order.status === 'PENDING' && (
                    <button
                      onClick={() => handleCancelOrder(order.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
                {order.status !== 'CANCELLED' && (
                  <div className="grid grid-cols-4 gap-2 rounded-lg bg-slate-50 p-2.5 text-[11px] font-semibold">
                    {(() => {
                      const step =
                        order.status === 'COMPLETED'
                          ? 4
                          : order.deliveryPartner ||
                              order.vendorOrders.some((v) => v.status === 'READY')
                            ? 3
                            : order.vendorOrders.some(
                                  (v) => v.status === 'CONFIRMED' || v.status === 'PACKING',
                                )
                              ? 2
                              : 1;
                      return (
                        <>
                          <div className={step >= 1 ? 'text-indigo-700' : 'text-slate-400'}>
                            1. Order Placed
                          </div>
                          <div className={step >= 2 ? 'text-indigo-700' : 'text-slate-400'}>
                            2. Preparing
                          </div>
                          <div className={step >= 3 ? 'text-indigo-700' : 'text-slate-400'}>
                            3. Out for Delivery
                          </div>
                          <div className={step >= 4 ? 'text-emerald-700' : 'text-slate-400'}>
                            4. Delivered
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}
                {order.fulfillmentType === 'COURIER' && order.courierShipment && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs text-sky-900">
                    <div>
                      <strong>{order.courierShipment.courierService.name}</strong> · Tracking:{' '}
                      <span className="font-mono font-bold">
                        {order.courierShipment.trackingNumber}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {order.courierShipment.lastLocation && (
                        <span>Location: {order.courierShipment.lastLocation}</span>
                      )}
                      <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold border border-sky-200">
                        {order.courierShipment.status}
                      </span>
                    </div>
                  </div>
                )}

                {order.fulfillmentType === 'DELIVERY' && order.status !== 'CANCELLED' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2 text-emerald-900">
                      <KeyRound className="h-4 w-4 text-emerald-700" />
                      <span>
                        <strong>Delivery Handover OTP:</strong>{' '}
                        <span className="font-mono text-sm font-bold tracking-widest">
                          {order.deliveryOtpCode || '—'}
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-emerald-800">
                      {order.deliveryPartner ? (
                        <span className="inline-flex items-center gap-1">
                          <Truck className="h-3.5 w-3.5" />
                          Partner: <strong>{order.deliveryPartner.fullName}</strong> (
                          {order.deliveryPartner.deliveryProfile?.vehicleType}{' '}
                          {order.deliveryPartner.deliveryProfile?.vehicleNumber})
                        </span>
                      ) : (
                        <span>Awaiting delivery partner</span>
                      )}
                      {order.deliveryOtpVerifiedAt && (
                        <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          OTP Verified
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {order.vendorOrders.map((vo) => (
                  <div key={vo.id} className="rounded-lg bg-slate-50 p-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-semibold text-slate-800">
                      <span className="inline-flex items-center gap-1.5">
                        <Store className="h-3.5 w-3.5 text-emerald-600" />
                        {vo.store.name}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-white px-2 py-0.5 text-[11px] border border-slate-200">
                          {vo.status === 'PENDING'
                            ? 'Pending Acceptance'
                            : vo.status === 'CONFIRMED'
                              ? 'Accepted · Preparing'
                              : vo.status === 'PACKING'
                                ? 'Preparing'
                                : vo.status === 'READY'
                                  ? 'Out for Delivery'
                                  : vo.status === 'DELIVERED'
                                    ? 'Delivered'
                                    : 'Cancelled'}
                        </span>
                        {(vo.status === 'DELIVERED' || order.status === 'COMPLETED') &&
                          !vo.returnRequest && (
                            <button
                              onClick={() =>
                                setReturnTarget({
                                  orderId: order.id,
                                  orderNumber: order.orderNumber,
                                  vo,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Request Return
                            </button>
                          )}
                        {vo.returnRequest && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            Return: {vo.returnRequest.status}
                          </span>
                        )}
                      </div>
                    </div>
                    {vo.items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2 text-slate-600">
                        <span>
                          {item.quantity}x {item.productNameSnapshot} ({item.unitSnapshot})
                        </span>
                        <div className="flex items-center gap-2">
                          <span>{formatMoney(item.lineTotalCents)}</span>
                          {(vo.status === 'DELIVERED' || order.status === 'COMPLETED') && (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewTarget({
                                  productId: item.productId,
                                  name: item.productNameSnapshot,
                                });
                                setReviewRating(5);
                                setReviewComment('');
                              }}
                              className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                            >
                              <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                              Rate Item
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Return Policy Modal */}
      {showPolicy && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl space-y-3 sm:max-w-md sm:rounded-2xl sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                Customer Return &amp; Freshness Policy
              </h2>
              <button
                onClick={() => setShowPolicy(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2 text-xs text-slate-600">
              <p>
                <strong>Perishables (Produce, Bakery, Dairy):</strong> Eligible for return or
                instant refund within <strong>24 hours</strong> of delivery if damaged, spoiled, or
                incorrect.
              </p>
              <p>
                <strong>Packaged Pantry &amp; Goods:</strong> Eligible within{' '}
                <strong>7 days</strong> of delivery in unopened condition.
              </p>
              <p>
                <strong>Refund SLA:</strong> Approved refunds are processed within 2–3 business
                days to your original UPI/Card or adjusted on Cash on Delivery.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Request Return Modal */}
      {returnTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:max-w-md sm:rounded-2xl sm:p-6">
            <h2 className="text-lg font-bold text-slate-900">Request Return / Refund</h2>
            <p className="mb-4 text-xs text-slate-500">
              {returnTarget.orderNumber} · {returnTarget.vo.store.name} (Max refund:{' '}
              {formatMoney(returnTarget.vo.subtotalCents)})
            </p>
            <form onSubmit={handleRequestReturn} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Reason</label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="QUALITY_ISSUE">Freshness / Quality Issue</option>
                  <option value="DAMAGED_ITEM">Damaged Item</option>
                  <option value="WRONG_ITEM">Wrong Item Delivered</option>
                  <option value="MISSING_ITEM">Missing Item</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Details
                </label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the issue so the vendor can approve your refund..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReturnTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Submit Return Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rate & Review Delivered Item Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl space-y-4 sm:max-w-md sm:rounded-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Rate Delivered Item</h2>
                <p className="text-xs text-slate-500">{reviewTarget.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setSubmittingReview(true);
                try {
                  await apiFetch(`/api/market/products/${reviewTarget.productId}/reviews`, {
                    method: 'POST',
                    body: JSON.stringify({
                      rating: reviewRating,
                      comment: reviewComment.trim() || undefined,
                    }),
                  });
                  setMessage(`Thank you! Submitted ${reviewRating}/5 rating for ${reviewTarget.name}.`);
                  setReviewTarget(null);
                } catch (err) {
                  setMessage(err instanceof ApiError ? err.message : 'Unable to submit review');
                } finally {
                  setSubmittingReview(false);
                }
              }}
              className="space-y-4"
            >
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Your Rating
                </label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setReviewRating(star)}
                      className="p-0.5"
                    >
                      <Star
                        className={`h-7 w-7 ${
                          star <= reviewRating
                            ? 'fill-amber-400 text-amber-500'
                            : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 text-xs font-bold text-slate-600">{reviewRating} / 5</span>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Review (optional)
                </label>
                <textarea
                  rows={3}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="How was the quality, packaging, and freshness?"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReviewTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {submittingReview ? 'Submitting...' : 'Submit Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tax Invoice / Bill Modal */}
      {invoiceOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
          <div className="flex max-h-[90vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl sm:max-w-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Tax Invoice / Bill</h2>
                <p className="text-xs text-slate-500">
                  {invoiceOrder.invoiceNumber || `INV-${invoiceOrder.orderNumber}`} ·{' '}
                  {new Date(invoiceOrder.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print / Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceOrder(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm">
              <div className="flex flex-wrap justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                <div className="space-y-1">
                  <div className="text-sm font-extrabold text-slate-900">Kaimo Commerce</div>
                  <div className="text-slate-600">
                    Invoice: <span className="font-mono font-semibold">{invoiceOrder.invoiceNumber || `INV-${invoiceOrder.orderNumber}`}</span>
                  </div>
                  <div className="text-slate-600">
                    Order #: <span className="font-mono font-semibold">{invoiceOrder.orderNumber}</span>
                  </div>
                </div>
                <div className="space-y-1 text-right">
                  <div className="font-semibold text-slate-800">
                    Payment: {invoiceOrder.paymentMethod.replace(/_/g, ' ')}
                  </div>
                  <div className="text-slate-600">
                    Fulfillment: {invoiceOrder.fulfillmentType} ({invoiceOrder.zoneNameSnapshot || 'Standard'})
                  </div>
                  {invoiceOrder.deliveryAddress && (
                    <div className="max-w-xs text-slate-600">
                      Address: {invoiceOrder.deliveryAddress}
                    </div>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50 text-left font-semibold uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Item &amp; SKU</th>
                      <th className="px-4 py-2.5">Merchant</th>
                      <th className="px-4 py-2.5 text-right">Qty</th>
                      <th className="px-4 py-2.5 text-right">Unit Price</th>
                      <th className="px-4 py-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoiceOrder.vendorOrders.flatMap((vo) =>
                      vo.items.map((item) => (
                        <tr key={item.id}>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900">
                              {item.productNameSnapshot}
                            </div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {item.skuSnapshot}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{vo.store.name}</td>
                          <td className="px-4 py-2.5 text-right">
                            {item.quantity} {item.unitSnapshot}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {formatMoney(item.unitPriceCents)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-semibold text-slate-900">
                            {formatMoney(item.lineTotalCents)}
                          </td>
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>

              <div className="ml-auto max-w-xs space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>{formatMoney(invoiceOrder.subtotalCents)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Delivery / Shipping</span>
                  <span>{formatMoney(invoiceOrder.deliveryFeeCents)}</span>
                </div>
                {Boolean(invoiceOrder.taxCents) && (
                  <div className="flex justify-between text-slate-600">
                    <span>GST / Taxes</span>
                    <span>{formatMoney(invoiceOrder.taxCents || 0)}</span>
                  </div>
                )}
                {Boolean(invoiceOrder.discountCents) && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Promo Discount {invoiceOrder.couponCode ? `(${invoiceOrder.couponCode})` : ''}</span>
                    <span>-{formatMoney(invoiceOrder.discountCents || 0)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-slate-900">
                  <span>Grand Total</span>
                  <span>{formatMoney(invoiceOrder.totalCents)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
