import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  BadgeCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  Flame,
  Heart,
  MapPin,
  MessageSquare,
  Minus,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Star,
  Store,
  Tag,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../api/client';
import { LocationPickerModal } from '../../components/LocationPickerModal';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import {
  AvailableCoupon,
  Banner,
  Category,
  CourierService,
  CustomerAddress,
  DeliverySlot,
  DeliveryZone,
  formatMoney,
  FulfillmentType,
  Order,
  PaymentMethod,
  Product,
  ProductReview,
} from '../../types';

interface StoreOption {
  id: string;
  name: string;
  vendorCategory: string;
  stallNumber: string | null;
  deliveryMode?: string;
  deliveryRadiusKm?: number;
  openingHours?: string | null;
  prepTimeMinutes?: number | null;
  distanceKm?: number | null;
  withinRadius?: boolean;
}

export function MarketStorefrontPage() {
  const { user } = useAuth();
  const isVendor = user?.role === 'VENDOR';
  const { items, addItem, updateQty, removeItem, clearCart, subtotalCents } = useCart();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [categories, setCategories] = useState<Category[]>([]);
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [couriers, setCouriers] = useState<CourierService[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [slots, setSlots] = useState<DeliverySlot[]>([]);
  const [coupons, setCoupons] = useState<AvailableCoupon[]>([]);
  const [slotId, setSlotId] = useState('');
  const [legalPages, setLegalPages] = useState<
    Array<{ id: string; slug: string; title: string; body: string }>
  >([]);
  const [activeLegalPage, setActiveLegalPage] = useState<{
    title: string;
    body: string;
  } | null>(null);

  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedStore, setSelectedStore] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [orderTiming, setOrderTiming] = useState<'NOW' | 'SCHEDULED'>('NOW');
  const [scheduledFor, setScheduledFor] = useState('');
  const [madeToOrderOnly, setMadeToOrderOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc' | 'rating'>('featured');
  const [savedAddresses, setSavedAddresses] = useState<CustomerAddress[]>([]);
  const [search, setSearch] = useState('');
  const [customerCoords, setCustomerCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [showCustomerMap, setShowCustomerMap] = useState(false);
  const [cartOpen, setCartOpen] = useState(searchParams.get('cart') === 'open');

  // Product Reviews Modal
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewMsg, setReviewMsg] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  // Checkout state
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>('DELIVERY');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH_ON_DELIVERY');
  const [zoneId, setZoneId] = useState('');
  const [courierServiceId, setCourierServiceId] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [upiVpa, setUpiVpa] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountCents: number } | null>(
    null,
  );
  const [couponMsg, setCouponMsg] = useState('');
  const [couponIsError, setCouponIsError] = useState(false);
  const [showSaveAddr, setShowSaveAddr] = useState(false);
  const [newAddrLabel, setNewAddrLabel] = useState('Home');
  const [newAddrLine, setNewAddrLine] = useState('');
  const [newAddrPincode, setNewAddrPincode] = useState('');
  const [addrMsg, setAddrMsg] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [pendingPaymentOrder, setPendingPaymentOrder] = useState<Order | null>(null);
  const [confirmingPay, setConfirmingPay] = useState(false);

  useEffect(() => {
    if (searchParams.get('cart') === 'open') {
      setCartOpen(true);
    }
  }, [searchParams]);

  const loadCatalog = async () => {
    const params = new URLSearchParams();
    if (selectedCategory) params.set('categoryId', selectedCategory);
    if (selectedStore) params.set('storeId', selectedStore);
    if (search.trim()) params.set('search', search.trim());
    if (customerCoords) {
      params.set('lat', String(customerCoords.lat));
      params.set('lng', String(customerCoords.lng));
    }

    const res = await apiFetch<{
      categories: Category[];
      stores: StoreOption[];
      zones: DeliveryZone[];
      courierServices: CourierService[];
      products: Product[];
      banners?: Banner[];
      slots?: DeliverySlot[];
      coupons?: AvailableCoupon[];
    }>(`/api/market/catalog?${params.toString()}`);

    setCategories(res.categories);
    setStores(res.stores);
    setZones(res.zones);
    setCouriers(res.courierServices || []);
    setProducts(res.products);
    setBanners(res.banners || []);
    setSlots(res.slots || []);
    setCoupons(res.coupons || []);
    if (res.zones[0] && !zoneId) {
      setZoneId(res.zones[0].id);
    }
    if (res.courierServices?.[0] && !courierServiceId) {
      setCourierServiceId(res.courierServices[0].id);
    }
    try {
      const [pagesRes, addrRes] = await Promise.all([
        apiFetch<{
          pages: Array<{ id: string; slug: string; title: string; body: string }>;
        }>('/api/market/pages'),
        apiFetch<{ addresses: CustomerAddress[] }>('/api/modules/addresses').catch(() => ({
          addresses: [],
        })),
      ]);
      setLegalPages(pagesRes.pages || []);
      setSavedAddresses(addrRes.addresses || []);
    } catch {
      // optional legal pages
    }
  };

  useEffect(() => {
    loadCatalog();
  }, [selectedCategory, selectedStore, search, customerCoords]);

  const handleUseLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          setCustomerCoords({
            lat: Number(pos.coords.latitude.toFixed(5)),
            lng: Number(pos.coords.longitude.toFixed(5)),
          }),
        () => setCustomerCoords({ lat: 40.7135, lng: -74.005 }),
      );
    } else {
      setCustomerCoords({ lat: 40.7135, lng: -74.005 });
    }
  };

  const openReviewsModal = async (product: Product) => {
    setActiveProduct(product);
    setReviewMsg('');
    setRating(5);
    setComment('');
    const res = await apiFetch<{ reviews: ProductReview[] }>(
      `/api/market/products/${product.id}/reviews`,
    );
    setReviews(res.reviews);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProduct) return;
    setSavingReview(true);
    setReviewMsg('');
    try {
      await apiFetch(`/api/market/products/${activeProduct.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating, comment }),
      });
      const res = await apiFetch<{ reviews: ProductReview[] }>(
        `/api/market/products/${activeProduct.id}/reviews`,
      );
      setReviews(res.reviews);
      setComment('');
      setReviewMsg('Thank you! Your rating and feedback have been saved.');
      await loadCatalog();
    } catch (err) {
      setReviewMsg(err instanceof ApiError ? err.message : 'Failed to save review');
    } finally {
      setSavingReview(false);
    }
  };

  const selectedZone = zones.find((z) => z.id === zoneId);
  const selectedCourier = couriers.find((c) => c.id === courierServiceId);
  const deliveryFeeCents =
    fulfillmentType === 'DELIVERY'
      ? (selectedZone?.feeCents ?? 0)
      : fulfillmentType === 'COURIER'
        ? (selectedCourier?.baseRateCents ?? 0)
        : 0;
  const discountCents = appliedCoupon?.discountCents ?? 0;
  const grandTotalCents = Math.max(0, subtotalCents - discountCents) + deliveryFeeCents;

  const handleToggleWishlist = async (productId: string) => {
    await apiFetch<{ saved: boolean }>(`/api/market/wishlist/${productId}/toggle`, {
      method: 'POST',
    });
    await loadCatalog();
  };

  const handleApplyCoupon = async (overrideCode?: string) => {
    setCouponMsg('');
    setCouponIsError(false);
    const trimmed = (overrideCode ?? couponInput).trim().toUpperCase();
    if (overrideCode) setCouponInput(trimmed);
    if (trimmed.length < 2) {
      setAppliedCoupon(null);
      setCouponIsError(true);
      setCouponMsg('Enter a promo code to apply.');
      return;
    }
    try {
      const storeIds = Array.from(new Set(items.map((i) => i.product.storeId)));
      const res = await apiFetch<{ valid: boolean; code: string; discountCents: number }>(
        '/api/market/coupons/validate',
        {
          method: 'POST',
          body: JSON.stringify({
            code: trimmed,
            subtotalCents,
            paymentMethod,
            storeIds,
          }),
        },
      );
      setAppliedCoupon({ code: res.code, discountCents: res.discountCents });
      setCouponIsError(false);
      setCouponMsg(`Applied ${res.code} (-${formatMoney(res.discountCents)})`);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponIsError(true);
      setCouponMsg(err instanceof ApiError ? err.message : 'Invalid or expired promo code');
    }
  };

  const handleQuickSaveAddress = async () => {
    const line = (newAddrLine.trim() || deliveryAddress.trim());
    if (!newAddrLabel.trim() || !line) return;
    try {
      const res = await apiFetch<{ address: CustomerAddress }>('/api/modules/addresses', {
        method: 'POST',
        body: JSON.stringify({
          label: newAddrLabel.trim(),
          line,
          pincode: newAddrPincode.trim() || undefined,
          latitude: customerCoords?.lat ?? undefined,
          longitude: customerCoords?.lng ?? undefined,
          isDefault: savedAddresses.length === 0,
        }),
      });
      setSavedAddresses((prev) => [res.address, ...prev]);
      setDeliveryAddress(
        res.address.pincode ? `${res.address.line} (${res.address.pincode})` : res.address.line,
      );
      setNewAddrLine('');
      setNewAddrPincode('');
      setShowSaveAddr(false);
      setAddrMsg(`Saved "${res.address.label}" to your addresses.`);
    } catch (err) {
      setAddrMsg(err instanceof ApiError ? err.message : 'Failed to save address');
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError('');
    setPlacingOrder(true);
    try {
      const res = await apiFetch<{ order: Order }>('/api/market/orders', {
        method: 'POST',
        body: JSON.stringify({
          fulfillmentType,
          paymentMethod,
          zoneId: fulfillmentType === 'DELIVERY' ? zoneId : null,
          slotId: fulfillmentType === 'DELIVERY' && slotId ? slotId : null,
          scheduledFor:
            orderTiming === 'SCHEDULED' && scheduledFor
              ? new Date(scheduledFor).toISOString()
              : null,
          courierServiceId: fulfillmentType === 'COURIER' ? courierServiceId : null,
          deliveryAddress:
            fulfillmentType === 'DELIVERY' || fulfillmentType === 'COURIER'
              ? deliveryAddress
              : null,
          customerLat: customerCoords?.lat ?? null,
          customerLng: customerCoords?.lng ?? null,
          upiVpa: paymentMethod === 'UPI' ? upiVpa || null : null,
          couponCode: appliedCoupon?.code || null,
          items: items.map((line) => ({
            productId: line.product.id,
            quantity: line.quantity,
          })),
        }),
      });
      clearCart();
      setAppliedCoupon(null);
      setCouponInput('');
      setCartOpen(false);
      setSearchParams({});
      if (
        paymentMethod === 'UPI' ||
        paymentMethod === 'CARD' ||
        paymentMethod === 'NET_BANKING'
      ) {
        setPendingPaymentOrder(res.order);
      } else {
        navigate('/orders');
      }
    } catch (err) {
      setCheckoutError(err instanceof ApiError ? err.message : 'Checkout failed');
    } finally {
      setPlacingOrder(false);
    }
  };

  const handleConfirmOnlinePayment = async () => {
    const tx = pendingPaymentOrder?.payments?.[0];
    if (!tx) return;
    setConfirmingPay(true);
    try {
      await apiFetch('/api/market/payments/confirm', {
        method: 'POST',
        body: JSON.stringify({
          transactionId: tx.id,
          upiVpa: upiVpa || undefined,
        }),
      });
      setPendingPaymentOrder(null);
      navigate('/orders');
    } catch (err) {
      setCheckoutError(err instanceof ApiError ? err.message : 'Payment confirmation failed');
    } finally {
      setConfirmingPay(false);
    }
  };

  const displayedProducts = [...products]
    .filter((p) => (favoritesOnly ? p.isWishlisted : true))
    .filter((p) => (madeToOrderOnly ? p.trackInventory === false : true))
    .sort((a, b) => {
      if (sortBy === 'price_asc') return a.priceCents - b.priceCents;
      if (sortBy === 'price_desc') return b.priceCents - a.priceCents;
      if (sortBy === 'rating') return (b.avgRating || 0) - (a.avgRating || 0);
      return 0;
    });

  return (
    <div className="space-y-2.5">
      {/* Kaimo Brand Commerce Top Bar */}
      <div className="rounded-xl bg-indigo-950 p-2.5 text-white shadow-sm sm:px-4 sm:py-2.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-4">
          {/* Brand (desktop) + Deliver To */}
          <div className="flex items-center justify-between gap-2 lg:justify-start lg:gap-4">
            <div className="hidden md:flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
                <Zap className="h-5 w-5 fill-white" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-lg font-extrabold tracking-tight text-white">Kaimo</span>
                  <span className="rounded bg-indigo-500/30 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-200">
                    Express
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowCustomerMap(true)}
              className="flex items-center gap-2 rounded-xl border border-indigo-800 bg-indigo-900/70 px-3 py-1.5 text-left transition hover:border-indigo-400"
            >
              <MapPin className="h-4 w-4 shrink-0 text-indigo-300" />
              <div className="leading-tight">
                <div className="text-[10px] text-indigo-200/80">Deliver to</div>
                <div className="max-w-[140px] truncate text-xs font-semibold text-white">
                  {deliveryAddress
                    ? deliveryAddress
                    : customerCoords
                      ? `${customerCoords.lat.toFixed(2)}, ${customerCoords.lng.toFixed(2)}`
                      : 'Select Location'}
                </div>
              </div>
            </button>
          </div>

          {/* Mega Search Bar */}
          <div className="flex flex-1 overflow-hidden rounded-xl bg-white text-slate-900 shadow-inner focus-within:ring-2 focus-within:ring-indigo-400">
            <select
              aria-label="Category Scope"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="hidden border-r border-slate-200 bg-slate-100 px-3 py-2.5 text-xs font-semibold text-slate-700 focus:outline-none sm:block"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <div className="relative flex-1">
              <input
                type="text"
                placeholder="Search Kaimo for groceries, tiffins, electronics, SKU..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={loadCatalog}
              aria-label="Search"
              className="flex items-center justify-center bg-indigo-600 px-4 text-white transition hover:bg-indigo-500"
            >
              <Search className="h-4 w-4" />
            </button>
          </div>

          {/* Wishlist & Cart Actions */}
          <div className="flex items-center justify-end gap-2.5">
            {!isVendor && (
              <button
                type="button"
                onClick={() => setWishlistOpen(true)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  favoritesOnly
                    ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                    : 'border-indigo-800 bg-indigo-900/70 text-indigo-100 hover:border-indigo-700'
                }`}
              >
                <Heart
                  className={`h-4 w-4 ${
                    products.some((p) => p.isWishlisted)
                      ? 'fill-rose-400 text-rose-400'
                      : ''
                  }`}
                />
                <span>Wishlist ({products.filter((p) => p.isWishlisted).length})</span>
              </button>
            )}

            {!isVendor ? (
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-500"
              >
                <ShoppingCart className="h-4 w-4" />
                <span>Cart ({items.reduce((s, i) => s + i.quantity, 0)})</span>
                <span className="rounded bg-indigo-950/30 px-1.5 py-0.5 font-mono">
                  {formatMoney(subtotalCents)}
                </span>
              </button>
            ) : (
              <span className="rounded-xl border border-indigo-700 bg-indigo-900/60 px-3 py-2 text-xs font-semibold text-indigo-200">
                Vendor Preview
              </span>
            )}
          </div>
        </div>

        {/* Category Quick-Filter Ribbon */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-indigo-900 pt-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('');
                setSelectedStore('');
                setMadeToOrderOnly(false);
                setFavoritesOnly(false);
              }}
              className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition ${
                !selectedCategory && !madeToOrderOnly && !favoritesOnly
                  ? 'bg-white text-indigo-950'
                  : 'bg-indigo-900/70 text-indigo-100 hover:bg-indigo-800'
              }`}
            >
              All Products
            </button>
            <button
              type="button"
              onClick={() => setMadeToOrderOnly((v) => !v)}
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition ${
                madeToOrderOnly
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-indigo-900/70 text-emerald-300 hover:bg-indigo-800'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              Made to Order &amp; Tiffins
            </button>
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCategory(selectedCategory === c.id ? '' : c.id)}
                className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition ${
                  selectedCategory === c.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-indigo-900/70 text-indigo-100 hover:bg-indigo-800'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <select
              aria-label="Filter Store"
              value={selectedStore}
              onChange={(e) => setSelectedStore(e.target.value)}
              className="rounded-lg border border-indigo-800 bg-indigo-900/80 px-2.5 py-1 text-xs text-indigo-100 focus:outline-none"
            >
              <option value="">All Verified Shops</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Sort Products"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'featured' | 'price_asc' | 'price_desc' | 'rating')
              }
              className="rounded-lg border border-indigo-800 bg-indigo-900/80 px-2.5 py-1 text-xs text-indigo-100 focus:outline-none"
            >
              <option value="featured">Sort: Featured</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="rating">Customer Rating</option>
            </select>
          </div>
        </div>
      </div>

      {banners.length > 0 && (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {banners.slice(0, 3).map((b) => (
            <div
              key={b.id}
              className="flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs"
            >
              <div>
                <span className="font-bold text-indigo-950">{b.title}</span>
                {b.subtitle && <span className="ml-2 text-slate-600">{b.subtitle}</span>}
              </div>
              {b.ctaText && (
                <span className="shrink-0 font-bold text-indigo-700">{b.ctaText} &rarr;</span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Promotional & Payment Offers Strip */}
      {coupons.length > 0 && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-900">
              <Tag className="h-3.5 w-3.5 text-indigo-600" />
              Available Coupons &amp; Offers
            </div>
          </div>
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {coupons.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(c.code);
                  setCouponInput(c.code);
                  if (items.length > 0) {
                    setCartOpen(true);
                    handleApplyCoupon(c.code);
                  }
                }}
                className="flex shrink-0 flex-col items-start rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-left shadow-sm transition hover:border-indigo-400"
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-extrabold text-indigo-700">
                    {c.code}
                  </span>
                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                    {c.discountType === 'PERCENT'
                      ? `${c.discountValue}% OFF`
                      : `${formatMoney(c.discountValue)} OFF`}
                  </span>
                  {c.paymentMethod && (
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      {c.paymentMethod.replace(/_/g, ' ')}
                    </span>
                  )}
                  {c.createdByRole === 'VENDOR' && (
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                      Store Offer
                    </span>
                  )}
                </div>
                {c.description && (
                  <span className="mt-0.5 text-[11px] text-slate-500 line-clamp-1">
                    {c.description}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Available Vendors Based on Location */}
      {stores.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Store className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Available Shops {customerCoords ? 'Near Your Location' : ''}
              </h2>
              {selectedStore && (
                <button
                  type="button"
                  onClick={() => setSelectedStore('')}
                  className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  Show All Shops &times;
                </button>
              )}
            </div>
            {!customerCoords && (
              <button
                type="button"
                onClick={() => setShowCustomerMap(true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline"
              >
                <MapPin className="h-3.5 w-3.5" />
                Set location to see nearby availability
              </button>
            )}
          </div>

          <div className="flex gap-3 overflow-x-auto pb-1">
            {[...stores]
              .sort((a, b) => {
                if (a.withinRadius !== b.withinRadius) return a.withinRadius ? -1 : 1;
                return (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999);
              })
              .map((s) => {
                const isSelected = selectedStore === s.id;
                const isDeliverable = s.withinRadius !== false;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedStore(isSelected ? '' : s.id)}
                    className={`flex min-w-[185px] shrink-0 flex-col justify-between rounded-xl border p-2.5 text-left transition ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600'
                        : 'border-slate-200 bg-white hover:border-indigo-300 shadow-sm'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-bold text-slate-900">
                          {s.name}
                        </span>
                        <BadgeCheck className="h-4 w-4 shrink-0 text-indigo-600" />
                      </div>
                      <div className="mt-0.5 text-[11px] font-medium text-slate-500">
                        {s.vendorCategory}
                        {s.prepTimeMinutes ? ` · ~${s.prepTimeMinutes} min prep` : ''}
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px]">
                      {s.distanceKm != null ? (
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${
                            isDeliverable
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {s.distanceKm} km · {isDeliverable ? 'Available' : 'Out of Radius'}
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                          Available · {s.deliveryRadiusKm ?? 10} km radius
                        </span>
                      )}
                      <span className="font-semibold text-indigo-600">
                        {isSelected ? 'Selected' : 'View items'}
                      </span>
                    </div>
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* Product Grid */}
      {displayedProducts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
          <ShoppingCart className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-base font-bold text-slate-900">No matching products found</h3>
          <p className="mt-1 text-xs text-slate-500">
            Try clearing your search or category filter to see more items from local shops.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 sm:gap-3">
          {displayedProducts.map((p) => {
            const cartLine = items.find((i) => i.product.id === p.id);
            const isAvailable =
              p.isActive !== false && (p.trackInventory === false || p.stockQty > 0);
            const discountPct =
              p.mrpCents && p.mrpCents > p.priceCents
                ? Math.round(((p.mrpCents - p.priceCents) / p.mrpCents) * 100)
                : 0;

            return (
              <div
                key={p.id}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md"
              >
                <div>
                  {/* Product Image Container */}
                  <div className="relative h-28 sm:h-36 w-full overflow-hidden bg-slate-100">
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt={p.name}
                        onClick={() => openReviewsModal(p)}
                        className="h-full w-full cursor-pointer object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div
                        onClick={() => openReviewsModal(p)}
                        className="flex h-full w-full cursor-pointer flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400"
                      >
                        <Store className="h-10 w-10 opacity-40" />
                        <span className="mt-1 text-[11px] font-medium">{p.category.name}</span>
                      </div>
                    )}

                    {/* Top-left badge */}
                    <div className="absolute left-2.5 top-2.5 flex flex-col gap-1">
                      {discountPct > 0 && (
                        <span className="rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold text-white shadow">
                          {discountPct}% OFF
                        </span>
                      )}
                      {p.trackInventory === false && (
                        <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                          Made to Order
                        </span>
                      )}
                    </div>

                    {/* Top-right Wishlist Heart (Customers only) */}
                    {!isVendor && (
                      <button
                        type="button"
                        onClick={() => handleToggleWishlist(p.id)}
                        title={p.isWishlisted ? 'Remove from saved' : 'Save item'}
                        className="absolute right-2.5 top-2.5 rounded-full bg-white/90 p-1.5 shadow-sm backdrop-blur-sm transition hover:scale-110"
                      >
                        <Heart
                          className={`h-4 w-4 ${
                            p.isWishlisted ? 'fill-rose-500 text-rose-500' : 'text-slate-600'
                          }`}
                        />
                      </button>
                    )}

                    {/* Bottom-left Rating Pill */}
                    <button
                      type="button"
                      onClick={() => openReviewsModal(p)}
                      className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 rounded-md bg-white/95 px-2 py-0.5 text-[11px] font-bold text-slate-800 shadow-sm backdrop-blur-sm hover:bg-white"
                    >
                      <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                      <span>
                        {p.reviewCount && p.reviewCount > 0 ? p.avgRating : 'New'}
                      </span>
                      {p.reviewCount ? (
                        <span className="font-normal text-slate-500">({p.reviewCount})</span>
                      ) : null}
                    </button>
                  </div>

                  {/* Card Body */}
                  <div className="p-2.5 pb-1 sm:p-3 sm:pb-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 truncate">
                        <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        <span className="truncate">{p.store.name}</span>
                      </span>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">
                        {p.category.name}
                      </span>
                    </div>

                    <h3
                      onClick={() => openReviewsModal(p)}
                      className="mt-1.5 cursor-pointer text-sm font-bold text-slate-900 line-clamp-2 hover:text-indigo-700"
                    >
                      {p.name}
                    </h3>
                    {p.description && (
                      <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">{p.description}</p>
                    )}

                    <button
                      type="button"
                      onClick={() => openReviewsModal(p)}
                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 hover:text-indigo-700"
                    >
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                      <span>
                        {p.reviewCount && p.reviewCount > 0
                          ? `${p.avgRating} (${p.reviewCount} review${p.reviewCount > 1 ? 's' : ''})`
                          : 'No ratings yet'}
                      </span>
                    </button>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                      {p.maxOrderQty != null && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800">
                          Max {p.maxOrderQty} / order
                        </span>
                      )}
                      {p.store.deliveryMode && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">
                          {p.store.deliveryMode === 'VENDOR_SELF'
                            ? 'Store Delivery'
                            : p.store.deliveryMode === 'PICKUP_ONLY'
                              ? 'Pickup Only'
                              : `Express · ${p.store.deliveryRadiusKm ?? 10} km`}
                        </span>
                      )}
                      {p.distanceKm != null && (
                        <span
                          className={`rounded px-1.5 py-0.5 font-semibold ${
                            p.withinRadius
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {p.distanceKm} km {p.withinRadius ? '· Deliverable' : '· Far'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Pricing & Cart Action Footer */}
                <div className="space-y-1.5 border-t border-slate-100 p-2.5 pt-2 sm:space-y-2 sm:p-3 sm:pt-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-lg font-extrabold text-slate-950">
                        {formatMoney(p.priceCents)}
                      </span>
                      {p.mrpCents && p.mrpCents > p.priceCents && (
                        <span className="text-xs text-slate-400 line-through">
                          {formatMoney(p.mrpCents)}
                        </span>
                      )}
                      <span className="text-[11px] text-slate-500">/ {p.unit}</span>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        p.isOwnStore
                          ? 'bg-slate-100 text-slate-600'
                          : isAvailable
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {p.isOwnStore
                        ? 'Your Item'
                        : !isAvailable
                          ? 'Not Available'
                          : p.trackInventory === false
                            ? 'Available'
                            : `Available · ${p.stockQty} left`}
                    </span>
                  </div>

                  {!isVendor && cartLine ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-1.5">
                        <button
                          type="button"
                          onClick={() => updateQty(p.id, cartLine.quantity - 1)}
                          className="rounded-lg bg-white p-1 text-indigo-700 shadow-sm hover:bg-indigo-100"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="text-sm font-bold text-indigo-950">
                          {cartLine.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={
                            (p.maxOrderQty != null && cartLine.quantity >= p.maxOrderQty) ||
                            (p.trackInventory !== false && cartLine.quantity >= p.stockQty)
                          }
                          onClick={() => updateQty(p.id, cartLine.quantity + 1)}
                          className="rounded-lg bg-white p-1 text-indigo-700 shadow-sm hover:bg-indigo-100 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="text-center text-xs font-bold text-indigo-700">
                        Total: {formatMoney(p.priceCents * cartLine.quantity)}
                        {p.maxOrderQty != null && cartLine.quantity >= p.maxOrderQty
                          ? ` · Max ${p.maxOrderQty} reached`
                          : ''}
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        isVendor ||
                        Boolean(p.isOwnStore) ||
                        !isAvailable ||
                        (Boolean(customerCoords) && p.withinRadius === false)
                      }
                      onClick={() => addItem(p, 1)}
                      className="w-full rounded-xl bg-indigo-600 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:bg-slate-100 disabled:text-slate-400"
                    >
                      {isVendor
                        ? 'Vendor View Only'
                        : p.isOwnStore
                          ? 'Own Store Item'
                          : !isAvailable
                            ? 'Not Available'
                            : customerCoords && p.withinRadius === false
                              ? 'Out of Radius'
                              : 'Add to Cart'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Product Reviews & Feedback Modal */}
      {activeProduct && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4">
          <div className="flex max-h-[90vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl sm:max-w-lg sm:rounded-2xl">
            <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-slate-300 sm:hidden" />
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{activeProduct.name}</h2>
                <p className="text-xs text-slate-500">
                  {activeProduct.store.name} · {activeProduct.store.vendorCategory}
                </p>
              </div>
              <button
                onClick={() => setActiveProduct(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {/* Quick-View Product Summary */}
              <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row">
                {activeProduct.imageUrl && (
                  <img
                    src={activeProduct.imageUrl}
                    alt={activeProduct.name}
                    className="h-28 w-28 shrink-0 rounded-xl object-cover border border-slate-100"
                  />
                )}
                <div className="flex flex-1 flex-col justify-between">
                  <div>
                    <div className="text-[11px] font-mono text-slate-400">
                      SKU: {activeProduct.sku}
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {activeProduct.description || 'Locally sourced quality product.'}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="text-lg font-extrabold text-slate-900">
                      {formatMoney(activeProduct.priceCents)}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        / {activeProduct.unit}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={
                        isVendor ||
                        Boolean(activeProduct.isOwnStore) ||
                        (activeProduct.trackInventory !== false && activeProduct.stockQty === 0)
                      }
                      onClick={() => addItem(activeProduct, 1)}
                      className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400"
                    >
                      {isVendor
                        ? 'Vendor View Only'
                        : activeProduct.isOwnStore
                          ? 'Own Item'
                          : 'Add to Cart'}
                    </button>
                  </div>
                </div>
              </div>

              {user?.role === 'CUSTOMER' ? (
                <form
                  onSubmit={handleSubmitReview}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
                >
                  <div className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    Leave Feedback &amp; Rating
                  </div>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        className="p-0.5"
                      >
                        <Star
                          className={`h-6 w-6 ${
                            star <= rating
                              ? 'fill-amber-400 text-amber-500'
                              : 'text-slate-300'
                          }`}
                        />
                      </button>
                    ))}
                    <span className="ml-2 text-xs font-semibold text-slate-600">
                      {rating} / 5
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Share quality, freshness, or delivery feedback..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                  {reviewMsg && <div className="text-xs font-medium text-emerald-700">{reviewMsg}</div>}
                  <button
                    type="submit"
                    disabled={savingReview}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingReview ? 'Submitting...' : 'Submit Rating'}
                  </button>
                </form>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                  Customer ratings &amp; reviews are read-only for{' '}
                  <span className="font-semibold">{user?.role}</span> accounts. Only customers can
                  rate products.
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                  <MessageSquare className="h-3.5 w-3.5" />
                  Customer Reviews ({reviews.length})
                </div>
                {reviews.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No customer reviews yet. Be the first to rate this product!
                  </p>
                ) : (
                  reviews.map((rev) => (
                    <div key={rev.id} className="rounded-lg border border-slate-100 p-3 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800">
                          {rev.customer.fullName}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                          {rev.rating}/5
                        </span>
                      </div>
                      {rev.comment && <p className="mt-1 text-xs text-slate-600">{rev.comment}</p>}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cart Modal (Centered on Mobile & Desktop) */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4">
          <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-lg font-bold text-slate-900">Your Kaimo Cart</h2>
              <button
                onClick={() => {
                  setCartOpen(false);
                  setSearchParams({});
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {items.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Your cart is empty. Add fresh local products to begin checkout.
                </div>
              ) : (
                <>
                  {items.map((line) => (
                    <div
                      key={line.product.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 p-3"
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          {line.product.name}
                        </div>
                        <div className="text-xs text-slate-500">
                          {line.product.store.name} · {formatMoney(line.product.priceCents)} /{' '}
                          {line.product.unit}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => updateQty(line.product.id, line.quantity - 1)}
                          className="rounded border border-slate-200 p-1 hover:bg-slate-100"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-6 text-center text-sm font-semibold">
                          {line.quantity}
                        </span>
                        <button
                          onClick={() => updateQty(line.product.id, line.quantity + 1)}
                          className="rounded border border-slate-200 p-1 hover:bg-slate-100"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => removeItem(line.product.id)}
                          className="ml-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}

                  <form id="checkout-form" onSubmit={handleCheckout} className="space-y-3 pt-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Fulfillment
                      </label>
                      <select
                        value={fulfillmentType}
                        onChange={(e) => setFulfillmentType(e.target.value as FulfillmentType)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="DELIVERY">Local Rider Delivery</option>
                        <option value="COURIER">Courier Service (Tracked Shipping)</option>
                        <option value="PICKUP">Market Hub Pickup (Free)</option>
                      </select>
                    </div>

                    {fulfillmentType === 'COURIER' && (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Select Courier Carrier
                        </label>
                        <select
                          value={courierServiceId}
                          onChange={(e) => setCourierServiceId(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        >
                          {couriers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({c.estimatedDays}) — {formatMoney(c.baseRateCents)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {(fulfillmentType === 'DELIVERY' || fulfillmentType === 'COURIER') && (
                      <>
                        {fulfillmentType === 'DELIVERY' && (
                          <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                              Delivery Zone
                            </label>
                            <select
                              value={zoneId}
                              onChange={(e) => setZoneId(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            >
                              {zones.map((z) => (
                                <option key={z.id} value={z.id}>
                                  {z.name} ({formatMoney(z.feeCents)})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        <div>
                          {savedAddresses.length > 0 && (
                            <div className="mb-2">
                              <label className="mb-1 block text-xs font-semibold text-slate-700">
                                Quick-Fill Saved Address
                              </label>
                              <select
                                defaultValue=""
                                onChange={(e) => {
                                  const picked = savedAddresses.find(
                                    (a) => a.id === e.target.value,
                                  );
                                  if (picked) {
                                    setDeliveryAddress(
                                      picked.pincode
                                        ? `${picked.line} (${picked.pincode})`
                                        : picked.line,
                                    );
                                    if (picked.latitude !== null && picked.longitude !== null) {
                                      setCustomerCoords({
                                        lat: picked.latitude,
                                        lng: picked.longitude,
                                      });
                                    }
                                  }
                                }}
                                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs"
                              >
                                <option value="">Choose a saved address...</option>
                                {savedAddresses.map((addr) => (
                                  <option key={addr.id} value={addr.id}>
                                    {addr.label}: {addr.line}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <label className="block text-xs font-semibold text-slate-700">
                              Shipping / Delivery Address
                            </label>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setNewAddrLine(deliveryAddress);
                                  setShowSaveAddr((v) => !v);
                                }}
                                className="text-[11px] font-semibold text-indigo-600 hover:underline"
                              >
                                {showSaveAddr ? 'Close' : '+ Add / Save Address'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setShowCustomerMap(true)}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                              >
                                <MapPin className="h-3 w-3" />
                                Pick on Map
                              </button>
                            </div>
                          </div>
                          <input
                            required
                            value={deliveryAddress}
                            onChange={(e) => setDeliveryAddress(e.target.value)}
                            placeholder="Street, Suite / Apt, City"
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                          />
                          {showSaveAddr && (
                            <div className="mt-2 space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3">
                              <div className="text-[11px] font-bold text-indigo-900">
                                Save New Address to Your Account
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  value={newAddrLabel}
                                  onChange={(e) => setNewAddrLabel(e.target.value)}
                                  placeholder="Label (Home, Office...)"
                                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                />
                                <input
                                  value={newAddrPincode}
                                  onChange={(e) => setNewAddrPincode(e.target.value)}
                                  placeholder="Pincode (optional)"
                                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                                />
                              </div>
                              <input
                                value={newAddrLine}
                                onChange={(e) => setNewAddrLine(e.target.value)}
                                placeholder="Full street address"
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                              />
                              <button
                                type="button"
                                onClick={handleQuickSaveAddress}
                                className="w-full rounded-lg bg-indigo-600 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                              >
                                Save Address
                              </button>
                            </div>
                          )}
                          {addrMsg && (
                            <p className="mt-1 text-[11px] font-medium text-indigo-700">{addrMsg}</p>
                          )}
                          {customerCoords && (
                            <p className="mt-1 font-mono text-[10px] text-slate-400">
                              Pin: {customerCoords.lat}, {customerCoords.lng}
                            </p>
                          )}
                        </div>
                      </>
                    )}

                    {/* Scheduled Orders Toggle */}
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <label className="block text-xs font-semibold text-slate-700">
                        Order Timing
                      </label>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => setOrderTiming('NOW')}
                          className={`rounded-lg border py-1.5 font-semibold transition ${
                            orderTiming === 'NOW'
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          Express / Now
                        </button>
                        <button
                          type="button"
                          onClick={() => setOrderTiming('SCHEDULED')}
                          className={`rounded-lg border py-1.5 font-semibold transition ${
                            orderTiming === 'SCHEDULED'
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          Schedule Order
                        </button>
                      </div>

                      {orderTiming === 'SCHEDULED' && (
                        <div className="space-y-2 pt-1">
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                              Select Date &amp; Time
                            </label>
                            <input
                              type="datetime-local"
                              required
                              value={scheduledFor}
                              onChange={(e) => setScheduledFor(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                            />
                          </div>
                          {fulfillmentType === 'DELIVERY' && slots.length > 0 && (
                            <div>
                              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                                Delivery Slot (optional)
                              </label>
                              <select
                                value={slotId}
                                onChange={(e) => setSlotId(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                              >
                                <option value="">Any Available Slot</option>
                                {slots.map((sl) => (
                                  <option key={sl.id} value={sl.id}>
                                    {sl.label} ({sl.startTime} - {sl.endTime})
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Payment Method
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="UPI">UPI (GPay / PhonePe / Paytm / VPA)</option>
                        <option value="CARD">Credit / Debit Card (Razorpay / Stripe)</option>
                        <option value="NET_BANKING">Net Banking</option>
                        <option value="WALLET">Digital Wallet Balance</option>
                        <option value="CASH_ON_DELIVERY">Cash on Delivery</option>
                        <option value="PAY_AT_PICKUP">Pay at Pickup</option>
                        <option value="CORPORATE_INVOICE">Corporate Account Invoice</option>
                      </select>
                    </div>

                    {paymentMethod === 'UPI' && (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Your UPI ID / VPA (optional)
                        </label>
                        <input
                          value={upiVpa}
                          onChange={(e) => setUpiVpa(e.target.value)}
                          placeholder="yourname@okaxis"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Promo Code &amp; Offers (optional)
                      </label>
                      {coupons.length > 0 && (
                        <div className="mb-2 flex flex-wrap gap-1.5">
                          {coupons.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => handleApplyCoupon(c.code)}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                                appliedCoupon?.code === c.code
                                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                                  : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                              }`}
                            >
                              <span className="font-mono font-bold">{c.code}</span>
                              <span>
                                (
                                {c.discountType === 'PERCENT'
                                  ? `${c.discountValue}%`
                                  : formatMoney(c.discountValue)}
                                {c.paymentMethod ? ` · ${c.paymentMethod.replace(/_/g, ' ')}` : ''}
                                )
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <Tag className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                          <input
                            value={couponInput}
                            onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                            placeholder="Enter promo code"
                            className="w-full rounded-lg border border-slate-300 py-2 pl-8 pr-3 font-mono text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleApplyCoupon()}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Apply
                        </button>
                      </div>
                      {couponMsg && (
                        <p
                          className={`mt-1 text-[11px] font-medium ${
                            couponIsError ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          {couponMsg}
                        </p>
                      )}
                    </div>

                    {checkoutError && (
                      <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                        {checkoutError}
                      </div>
                    )}
                  </form>
                </>
              )}
            </div>

            {items.length > 0 && (
              <div className="border-t border-slate-200 bg-slate-50 p-5 space-y-3">
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between text-slate-600">
                    <span>Subtotal</span>
                    <span>{formatMoney(subtotalCents)}</span>
                  </div>
                  {discountCents > 0 && (
                    <div className="flex justify-between text-emerald-700 font-medium">
                      <span>Promo ({appliedCoupon?.code})</span>
                      <span>-{formatMoney(discountCents)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>Delivery Fee</span>
                    <span>{formatMoney(deliveryFeeCents)}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-slate-900">
                    <span>Total</span>
                    <span>{formatMoney(grandTotalCents)}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Protected by Kaimo Buyer Guarantee</span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await apiFetch<{
                          policy: {
                            title: string;
                            perishableWindowHours: number;
                            nonPerishableReturnDays: number;
                            summary: string;
                          };
                        }>('/api/market/return-policy');
                        setActiveLegalPage({
                          title: res.policy.title,
                          body: `Perishable / Fresh Items: ${res.policy.perishableWindowHours} hours\nNon-Perishable Items: ${res.policy.nonPerishableReturnDays} days\n\n${res.policy.summary}`,
                        });
                      } catch {
                        // ignore
                      }
                    }}
                    className="font-semibold text-indigo-600 hover:underline"
                  >
                    View Return Policy
                  </button>
                </div>
                <button
                  type="submit"
                  form="checkout-form"
                  disabled={placingOrder}
                  className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
                >
                  {placingOrder ? 'Placing Order...' : `Place Order · ${formatMoney(grandTotalCents)}`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* UPI / Online Payment Confirmation Modal */}
      {pendingPaymentOrder && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4">
          <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl space-y-4 sm:max-w-md sm:rounded-2xl sm:p-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                {pendingPaymentOrder.paymentMethod === 'UPI' ? (
                  <QrCode className="h-5 w-5" />
                ) : (
                  <CreditCard className="h-5 w-5" />
                )}
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">Complete Payment</h2>
                <p className="text-xs text-slate-500">
                  Order {pendingPaymentOrder.orderNumber} ·{' '}
                  {formatMoney(pendingPaymentOrder.totalCents)}
                </p>
              </div>
            </div>

            {pendingPaymentOrder.payments?.[0]?.upiDeepLink && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs space-y-2">
                <div className="font-semibold text-emerald-900">UPI Payment Intent Ready</div>
                <div className="break-all rounded bg-white p-2 font-mono text-[11px] text-slate-700 border border-emerald-200">
                  {pendingPaymentOrder.payments[0].upiDeepLink}
                </div>
                <p className="text-emerald-800">
                  In production, scan the QR or tap the UPI app link. Click below to confirm
                  payment in sandbox mode.
                </p>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setPendingPaymentOrder(null);
                  navigate('/orders');
                }}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Pay Later
              </button>
              <button
                type="button"
                disabled={confirmingPay}
                onClick={handleConfirmOnlinePayment}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                {confirmingPay ? 'Confirming...' : 'Confirm Payment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showCustomerMap && (
        <LocationPickerModal
          title="Set Your Delivery Location (Map or Manual)"
          initialLat={customerCoords?.lat ?? null}
          initialLng={customerCoords?.lng ?? null}
          initialAddress={deliveryAddress}
          onClose={() => setShowCustomerMap(false)}
          onConfirm={({ lat, lng, address }) => {
            setCustomerCoords({ lat, lng });
            if (address) setDeliveryAddress(address);
            setShowCustomerMap(false);
          }}
        />
      )}

      {/* Wishlist Drawer (Full-Width Bottom Sheet on Mobile, Side Drawer on Desktop) */}
      {wishlistOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 sm:items-stretch sm:justify-end">
          <div className="flex max-h-[85vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl sm:h-full sm:max-h-full sm:max-w-md sm:rounded-none">
            <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden" />
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <Heart className="h-5 w-5 fill-rose-500 text-rose-500" />
                <h2 className="text-lg font-bold text-slate-900">Your Wishlist</h2>
              </div>
              <button
                type="button"
                onClick={() => setWishlistOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {products.filter((p) => p.isWishlisted).length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  Your wishlist is empty. Tap the heart icon on any product to save it for later.
                </div>
              ) : (
                products
                  .filter((p) => p.isWishlisted)
                  .map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {p.imageUrl ? (
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            className="h-12 w-12 shrink-0 rounded-lg object-cover border border-slate-100"
                          />
                        ) : (
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                            <Store className="h-5 w-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-slate-900">{p.name}</div>
                          <div className="text-xs font-semibold text-indigo-700">
                            {formatMoney(p.priceCents)} / {p.unit}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isVendor && !p.isOwnStore && (
                          <button
                            type="button"
                            onClick={async () => {
                              addItem(p, 1);
                              await handleToggleWishlist(p.id);
                            }}
                            className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                          >
                            Move to Cart
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleWishlist(p.id)}
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Remove from wishlist"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Mobile App Cart Pill */}
      {!isVendor && items.length > 0 && !cartOpen && !wishlistOpen && (
        <div className="fixed bottom-16 left-3 right-3 z-20 md:hidden">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex w-full items-center justify-between rounded-2xl bg-indigo-600 px-4 py-3 text-white shadow-xl shadow-indigo-950/25 active:scale-[0.99]"
          >
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/20">
                <ShoppingCart className="h-4 w-4" />
              </div>
              <div className="text-left leading-tight">
                <div className="text-xs font-bold">
                  {items.reduce((s, i) => s + i.quantity, 0)} item
                  {items.reduce((s, i) => s + i.quantity, 0) > 1 ? 's' : ''}
                </div>
                <div className="text-[11px] font-semibold text-indigo-100">
                  {formatMoney(subtotalCents)}
                </div>
              </div>
            </div>
            <span className="text-xs font-extrabold tracking-wide">View Cart &rarr;</span>
          </button>
        </div>
      )}

      {/* Legal, Return & Grievance Footer */}
      <footer className="mt-8 border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
        <span>&copy; {new Date().getFullYear()} Kaimo Commerce Platform</span>
        <div className="flex flex-wrap gap-4">
          <button
            type="button"
            onClick={async () => {
              try {
                const res = await apiFetch<{
                  policy: {
                    title: string;
                    perishableWindowHours: number;
                    nonPerishableReturnDays: number;
                    summary: string;
                  };
                }>('/api/market/return-policy');
                setActiveLegalPage({
                  title: res.policy.title,
                  body: `Perishable / Fresh Items: ${res.policy.perishableWindowHours} hours\nNon-Perishable Items: ${res.policy.nonPerishableReturnDays} days\n\n${res.policy.summary}`,
                });
              } catch {
                // ignore
              }
            }}
            className="hover:text-indigo-700 underline font-medium"
          >
            Return &amp; Freshness Policy
          </button>
          {legalPages.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActiveLegalPage({ title: p.title, body: p.body })}
              className="hover:text-indigo-700 underline"
            >
              {p.title}
            </button>
          ))}
        </div>
      </footer>

      {activeLegalPage && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
          <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl space-y-4 sm:max-w-lg sm:rounded-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">{activeLegalPage.title}</h2>
              <button
                type="button"
                onClick={() => setActiveLegalPage(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="max-h-96 overflow-y-auto whitespace-pre-wrap text-sm text-slate-700">
              {activeLegalPage.body}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
