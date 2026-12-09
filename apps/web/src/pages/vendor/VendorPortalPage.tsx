import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  ImagePlus,
  MapPin,
  Package,
  Plus,
  RotateCcw,
  Sparkles,
  Store,
  Truck,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../api/client';
import { LocationPickerModal } from '../../components/LocationPickerModal';
import {
  AvailableCoupon,
  Category,
  formatMoney,
  getActiveCurrency,
  getBaseCurrency,
  getCurrencySymbol,
  getExchangeRate,
  PaymentMethod,
  Product,
  VendorCategory,
  VendorDeliveryMode,
  VendorOrder,
  VendorOrderStatus,
} from '../../types';

interface VendorStore {
  id: string;
  name: string;
  vendorCategory: string;
  deliveryMode: VendorDeliveryMode;
  deliveryRadiusKm: number;
  latitude: number | null;
  longitude: number | null;
  description: string | null;
  stallNumber: string | null;
  contactPhone: string | null;
  legalName?: string | null;
  gstin?: string | null;
  panNumber?: string | null;
  fssaiNumber?: string | null;
  bankAccountLast4?: string | null;
  ifscCode?: string | null;
  kycStatus?: 'PENDING' | 'VERIFIED' | 'REJECTED';
}

interface VendorReturnRow {
  id: string;
  reason: string;
  description: string | null;
  refundAmountCents: number;
  status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'REFUNDED';
  createdAt: string;
  store: { id: string; name: string };
  customer: { fullName: string; email: string | null; phone: string | null };
  order: { orderNumber: string };
}

const NEXT_STATUS_OPTIONS: VendorOrderStatus[] = [
  'PENDING',
  'CONFIRMED',
  'PACKING',
  'READY',
  'DELIVERED',
  'CANCELLED',
];

export function VendorPortalPage() {
  const [stores, setStores] = useState<VendorStore[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [vendorCategories, setVendorCategories] = useState<VendorCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [vendorOrders, setVendorOrders] = useState<VendorOrder[]>([]);
  const [returns, setReturns] = useState<VendorReturnRow[]>([]);
  const [coupons, setCoupons] = useState<AvailableCoupon[]>([]);
  const [couponCode, setCouponCode] = useState('');
  const [couponDesc, setCouponDesc] = useState('');
  const [couponType, setCouponType] = useState<'PERCENT' | 'FLAT_CENTS'>('PERCENT');
  const [couponValue, setCouponValue] = useState('10');
  const [couponPaymentMethod, setCouponPaymentMethod] = useState<string>('');
  const [tab, setTab] = useState<'inventory' | 'orders' | 'returns' | 'shops' | 'coupons'>(
    'inventory',
  );
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add / Edit Product Modal
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [storeId, setStoreId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [sku, setSku] = useState('');
  const [skuManuallyEdited, setSkuManuallyEdited] = useState(false);
  const [name, setName] = useState('');

  const buildAutoSku = (productTitle: string) => {
    const prefix =
      productTitle
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 4)
        .toUpperCase() || 'PRD';
    return `${prefix}-${Math.floor(10000 + Math.random() * 89999)}`;
  };
  const [description, setDescription] = useState('');
  const [priceDollars, setPriceDollars] = useState('4.99');
  const [unit, setUnit] = useState('plate');
  const [trackInventory, setTrackInventory] = useState(true);
  const [stockQty, setStockQty] = useState('20');
  const [maxOrderQty, setMaxOrderQty] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageStatus, setImageStatus] = useState('');
  const [imageBusy, setImageBusy] = useState(false);
  const [previewImageModal, setPreviewImageModal] = useState<{ name: string; url: string } | null>(
    null,
  );

  // Create / Edit Shop Modal
  const [showShopModal, setShowShopModal] = useState(false);
  const [editingShop, setEditingShop] = useState<VendorStore | null>(null);
  const [shopName, setShopName] = useState('');
  const [shopCategory, setShopCategory] = useState<string>('');
  const [shopDeliveryMode, setShopDeliveryMode] = useState<VendorDeliveryMode>('BOTH');
  const [shopRadiusKm, setShopRadiusKm] = useState('10');
  const [shopLat, setShopLat] = useState('17.3850');
  const [shopLng, setShopLng] = useState('78.4867');
  const [showShopMapPicker, setShowShopMapPicker] = useState(false);

  // KYC Modal State
  const [kycStore, setKycStore] = useState<VendorStore | null>(null);
  const [legalName, setLegalName] = useState('');
  const [gstin, setGstin] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [fssaiNumber, setFssaiNumber] = useState('');
  const [bankLast4, setBankLast4] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [hsnCode, setHsnCode] = useState('');
  const [taxRateBps, setTaxRateBps] = useState('500');
  const [shopStall, setShopStall] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [shopDesc, setShopDesc] = useState('');

  const loadAll = async () => {
    try {
      const [stRes, prRes, orRes, catRes, retRes, coupRes] = await Promise.all([
        apiFetch<{ stores: VendorStore[] }>('/api/vendor/stores'),
        apiFetch<{ products: Product[] }>('/api/vendor/products'),
        apiFetch<{ vendorOrders: VendorOrder[] }>('/api/vendor/orders'),
        apiFetch<{ categories: Category[]; vendorCategories: VendorCategory[] }>(
          '/api/market/catalog',
        ),
        apiFetch<{ returns: VendorReturnRow[] }>('/api/vendor/returns'),
        apiFetch<{ coupons: AvailableCoupon[] }>('/api/vendor/coupons').catch(() => ({
          coupons: [],
        })),
      ]);
      setStores(stRes.stores);
      setProducts(prRes.products);
      setVendorOrders(orRes.vendorOrders);
      setCategories(catRes.categories);
      setVendorCategories(catRes.vendorCategories || []);
      setReturns(retRes.returns);
      setCoupons(coupRes.coupons || []);
      if (stRes.stores[0] && !storeId) setStoreId(stRes.stores[0].id);
      if (catRes.categories[0] && !categoryId) setCategoryId(catRes.categories[0].id);
      if (catRes.vendorCategories?.[0] && !shopCategory) {
        setShopCategory(catRes.vendorCategories[0].name);
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to load vendor data',
      });
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openNewProductModal = () => {
    setEditingProduct(null);
    setSku(buildAutoSku('PRD'));
    setSkuManuallyEdited(false);
    setName('');
    setDescription('');
    setPriceDollars('50.00');
    setUnit('plate');
    setTrackInventory(false);
    setStockQty('20');
    setMaxOrderQty('');
    setImageUrl('');
    setImageStatus('');
    setShowProductModal(true);
  };

  const openEditProductModal = (p: Product) => {
    setEditingProduct(p);
    setStoreId(p.storeId);
    setCategoryId(p.categoryId);
    setSku(p.sku);
    setSkuManuallyEdited(true);
    setName(p.name);
    setDescription(p.description ?? '');
    const displayRate = getExchangeRate(getBaseCurrency(), getActiveCurrency());
    setPriceDollars(((p.priceCents * displayRate) / 100).toFixed(2));
    setUnit(p.unit);
    setTrackInventory(p.trackInventory !== false);
    setStockQty(String(p.stockQty));
    setMaxOrderQty(p.maxOrderQty != null ? String(p.maxOrderQty) : '');
    setImageUrl(p.imageUrl ?? '');
    setImageStatus('');
    setShowProductModal(true);
  };

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageStatus('');

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setImageStatus('Error: Only JPEG, PNG, or WEBP images are allowed.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setImageStatus(
        `Error: File size (${(file.size / (1024 * 1024)).toFixed(2)} MB) exceeds 2 MB limit.`,
      );
      return;
    }

    setImageBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.readAsDataURL(file);
      });

      // Verify actual image dimensions in browser before uploading
      await new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          if (img.width < 32 || img.height < 32) {
            reject(new Error('Image resolution is too small (minimum 32x32).'));
          } else {
            resolve();
          }
        };
        img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
        img.src = dataUrl;
      });

      const res = await apiFetch<{ imageUrl: string; sizeBytes: number }>(
        '/api/vendor/products/upload-image',
        {
          method: 'POST',
          body: JSON.stringify({ mimeType: file.type, dataBase64: dataUrl }),
        },
      );
      setImageUrl(res.imageUrl);
      setImageStatus(`Uploaded (${Math.round(res.sizeBytes / 1024)} KB)`);
    } catch (err) {
      setImageStatus(err instanceof Error ? `Error: ${err.message}` : 'Image upload failed');
    } finally {
      setImageBusy(false);
    }
  };

  const handleAiGenerateImage = async () => {
    if (!name.trim()) {
      setImageStatus('Error: Enter a Product Name first so AI can generate its image.');
      return;
    }
    setImageBusy(true);
    setImageStatus('');
    try {
      const catName = categories.find((c) => c.id === categoryId)?.name;
      const res = await apiFetch<{ imageUrl: string }>('/api/vendor/products/generate-image', {
        method: 'POST',
        body: JSON.stringify({ productName: name.trim(), categoryName: catName }),
      });
      setImageUrl(res.imageUrl);
      setImageStatus('AI image generated!');
    } catch (err) {
      setImageStatus(err instanceof ApiError ? `Error: ${err.message}` : 'AI generation failed');
    } finally {
      setImageBusy(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const toBaseRate = getExchangeRate(getActiveCurrency(), getBaseCurrency());
    const basePriceCents = Math.max(1, Math.round(Number(priceDollars) * 100 * toBaseRate));
    try {
      if (editingProduct) {
        await apiFetch(`/api/vendor/products/${editingProduct.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            categoryId,
            name,
            description: description || null,
            priceCents: basePriceCents,
            unit,
            trackInventory,
            stockQty: trackInventory ? Number(stockQty) : 0,
            maxOrderQty: maxOrderQty.trim() ? Number(maxOrderQty) : null,
            hsnCode: hsnCode || null,
            taxRateBps: Number(taxRateBps),
            imageUrl: imageUrl || null,
          }),
        });
        setBanner({ type: 'ok', text: `Updated "${name}".` });
      } else {
        await apiFetch('/api/vendor/products', {
          method: 'POST',
          body: JSON.stringify({
            storeId,
            categoryId,
            sku,
            name,
            description: description || null,
            priceCents: basePriceCents,
            unit,
            trackInventory,
            stockQty: trackInventory ? Number(stockQty) : 0,
            maxOrderQty: maxOrderQty.trim() ? Number(maxOrderQty) : null,
            hsnCode: hsnCode || null,
            taxRateBps: Number(taxRateBps),
            imageUrl: imageUrl || null,
          }),
        });
        setBanner({ type: 'ok', text: `Added "${name}" to catalog.` });
      }
      setShowProductModal(false);
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Could not save product',
      });
    }
  };

  const openNewShopModal = () => {
    setEditingShop(null);
    setShopName('');
    setShopCategory(vendorCategories[0]?.name || '');
    setShopDeliveryMode('BOTH');
    setShopRadiusKm('10');
    setShopLat('40.7128');
    setShopLng('-74.0060');
    setShopStall('');
    setShopPhone('');
    setShopDesc('');
    setShowShopModal(true);
  };

  const openEditShopModal = (s: VendorStore) => {
    setEditingShop(s);
    setShopName(s.name);
    setShopCategory(s.vendorCategory || vendorCategories[0]?.name || '');
    setShopDeliveryMode(s.deliveryMode || 'BOTH');
    setShopRadiusKm(String(s.deliveryRadiusKm ?? 10));
    setShopLat(s.latitude != null ? String(s.latitude) : '');
    setShopLng(s.longitude != null ? String(s.longitude) : '');
    setShopStall(s.stallNumber ?? '');
    setShopPhone(s.contactPhone ?? '');
    setShopDesc(s.description ?? '');
    setShowShopModal(true);
  };

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: shopName,
      vendorCategory: shopCategory,
      deliveryMode: shopDeliveryMode,
      deliveryRadiusKm: Number(shopRadiusKm) || 10,
      latitude: shopLat.trim() ? Number(shopLat) : null,
      longitude: shopLng.trim() ? Number(shopLng) : null,
      stallNumber: shopStall || null,
      contactPhone: shopPhone || null,
      description: shopDesc || null,
    };
    try {
      if (editingShop) {
        await apiFetch(`/api/vendor/stores/${editingShop.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'ok', text: `Updated shop "${shopName}".` });
      } else {
        await apiFetch('/api/vendor/stores', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'ok', text: `Created your shop "${shopName}" (${shopCategory})!` });
      }
      setShowShopModal(false);
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Could not save shop',
      });
    }
  };

  const handleSaveKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kycStore) return;
    try {
      await apiFetch(`/api/vendor/stores/${kycStore.id}/kyc`, {
        method: 'PATCH',
        body: JSON.stringify({
          legalName,
          gstin: gstin || null,
          panNumber: panNumber || null,
          fssaiNumber: fssaiNumber || null,
          bankAccountLast4: bankLast4 || null,
          ifscCode: ifscCode || null,
        }),
      });
      setKycStore(null);
      setBanner({ type: 'ok', text: 'KYC & compliance details submitted for Admin verification.' });
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'KYC submission failed',
      });
    }
  };

  const handleAdjustStock = async (p: Product, delta: number) => {
    const nextQty = Math.max(0, p.stockQty + delta);
    try {
      await apiFetch(`/api/vendor/products/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stockQty: nextQty }),
      });
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Stock update failed',
      });
    }
  };

  const handleOrderStatus = async (vendorOrderId: string, status: VendorOrderStatus) => {
    try {
      await apiFetch(`/api/vendor/orders/${vendorOrderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setBanner({ type: 'ok', text: `Order status updated to ${status}` });
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Status update failed',
      });
    }
  };

  const handleReturnStatus = async (
    returnId: string,
    status: 'APPROVED' | 'REJECTED' | 'REFUNDED',
  ) => {
    try {
      await apiFetch(`/api/vendor/returns/${returnId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setBanner({ type: 'ok', text: `Return request marked as ${status}` });
      await loadAll();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Return update failed',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            onClick={openNewShopModal}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Store className="h-4 w-4 text-indigo-600" />
            Create Shop
          </button>
          {stores.length > 0 && (
            <button
              onClick={openNewProductModal}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Add Product
            </button>
          )}
      </div>

      {stores.length === 0 && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-6 text-center">
          <Store className="mx-auto mb-2 h-8 w-8 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">Set Up Your Kaimo Shop</h2>
          <p className="mt-1 text-sm text-slate-600">
            Create your shop name and select your vendor category type to start selling products.
          </p>
          <button
            onClick={openNewShopModal}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Create Your Shop
          </button>
        </div>
      )}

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

      <div className="flex gap-2 border-b border-slate-200">
        <button
          onClick={() => setTab('inventory')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
            tab === 'inventory'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500'
          }`}
        >
          <Package className="h-4 w-4" />
          Inventory ({products.length})
        </button>
        <button
          onClick={() => setTab('orders')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
            tab === 'orders'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500'
          }`}
        >
          <Truck className="h-4 w-4" />
          Store Orders ({vendorOrders.length})
        </button>
        <button
          onClick={() => setTab('returns')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
            tab === 'returns'
              ? 'border-emerald-600 text-emerald-700'
              : 'border-transparent text-slate-500'
          }`}
        >
          <RotateCcw className="h-4 w-4" />
          Returns ({returns.length})
        </button>
        <button
          onClick={() => setTab('shops')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
            tab === 'shops'
              ? 'border-indigo-600 text-indigo-700'
              : 'border-transparent text-slate-500'
          }`}
        >
          <Store className="h-4 w-4" />
          My Shops ({stores.length})
        </button>
        <button
          onClick={() => setTab('coupons')}
          className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold ${
            tab === 'coupons'
              ? 'border-indigo-600 text-indigo-700'
              : 'border-transparent text-slate-500'
          }`}
        >
          <Plus className="h-4 w-4" />
          Coupons &amp; Offers ({coupons.length})
        </button>
      </div>

      {tab === 'coupons' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!storeId || !couponCode.trim()) return;
              try {
                const rawVal = Number(couponValue);
                const val =
                  couponType === 'FLAT_CENTS' ? Math.round(rawVal * 100) : Math.round(rawVal);
                await apiFetch('/api/vendor/coupons', {
                  method: 'POST',
                  body: JSON.stringify({
                    storeId,
                    code: couponCode.trim().toUpperCase(),
                    description: couponDesc.trim() || undefined,
                    discountType: couponType,
                    discountValue: val,
                    paymentMethod: couponPaymentMethod
                      ? (couponPaymentMethod as PaymentMethod)
                      : null,
                    offerType: couponPaymentMethod ? 'PAYMENT_OFFER' : 'PROMO',
                  }),
                });
                setCouponCode('');
                setCouponDesc('');
                setBanner({ type: 'ok', text: 'Store promo coupon published!' });
                loadAll();
              } catch (err) {
                setBanner({
                  type: 'err',
                  text: err instanceof ApiError ? err.message : 'Failed to create coupon',
                });
              }
            }}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
          >
            <h3 className="text-base font-bold text-slate-900">
              Create Store Promo / Payment Offer
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Shop</label>
                <select
                  value={storeId}
                  onChange={(e) => setStoreId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {stores.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Promo Code
                </label>
                <input
                  required
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  placeholder="e.g. TIFFIN20"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>
            <input
              value={couponDesc}
              onChange={(e) => setCouponDesc(e.target.value)}
              placeholder="Offer description (e.g. 20% off on fresh tiffins)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <select
                value={couponType}
                onChange={(e) => setCouponType(e.target.value as 'PERCENT' | 'FLAT_CENTS')}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="PERCENT">% Percent Off</option>
                <option value="FLAT_CENTS">Flat Amount Off</option>
              </select>
              <input
                type="number"
                min="1"
                required
                value={couponValue}
                onChange={(e) => setCouponValue(e.target.value)}
                placeholder={couponType === 'PERCENT' ? '10' : '2.00'}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={couponPaymentMethod}
                onChange={(e) => setCouponPaymentMethod(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">All Payment Methods</option>
                <option value="UPI">UPI Offer Only</option>
                <option value="CARD">Card Offer Only</option>
                <option value="WALLET">Wallet Offer Only</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Publish Store Coupon
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <h3 className="text-base font-bold text-slate-900">Your Active Coupons</h3>
            {coupons.length === 0 ? (
              <p className="text-xs text-slate-500">No store coupons created yet.</p>
            ) : (
              <div className="space-y-2">
                {coupons.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold text-indigo-700">{c.code}</span>
                      {c.paymentMethod && (
                        <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                          {c.paymentMethod}
                        </span>
                      )}
                      <div className="text-slate-500">{c.description}</div>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-bold text-emerald-700">
                      {c.discountType === 'PERCENT'
                        ? `${c.discountValue}% OFF`
                        : `${formatMoney(c.discountValue)} OFF`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">SKU / Product</th>
                <th className="px-4 py-3">Store</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Stock</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => {
                const low = p.stockQty <= p.lowStockThreshold;
                return (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {p.imageUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewImageModal({ name: p.name, url: p.imageUrl! })}
                            title="Click to view full image"
                            className="shrink-0 overflow-hidden rounded-lg border border-slate-200 hover:ring-2 hover:ring-zinc-900"
                          >
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              className="h-12 w-16 object-cover"
                            />
                          </button>
                        )}
                        <div>
                          <div className="font-semibold text-slate-900">{p.name}</div>
                          <div className="font-mono text-xs text-slate-500">{p.sku}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{p.store.name}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {formatMoney(p.priceCents)} / {p.unit}
                    </td>
                    <td className="px-4 py-3">
                      {p.trackInventory === false ? (
                        <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                          Made to Order
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            low ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {low && <AlertTriangle className="h-3 w-3" />}
                          {p.stockQty} in stock
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/vendor/products/${p.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ isActive: !p.isActive }),
                            });
                            loadAll();
                          } catch {
                            // handled on reload
                          }
                        }}
                        className={`rounded border px-2 py-1 text-xs font-semibold transition ${
                          p.isActive
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        }`}
                      >
                        {p.isActive ? 'Available' : 'Not Available'}
                      </button>
                      {p.trackInventory !== false && (
                        <>
                          <button
                            onClick={() => handleAdjustStock(p, -1)}
                            className="rounded border border-slate-200 px-2 py-1 text-xs font-semibold hover:bg-slate-100"
                          >
                            -1
                          </button>
                          <button
                            onClick={() => handleAdjustStock(p, 5)}
                            className="rounded border border-slate-200 px-2 py-1 text-xs font-semibold hover:bg-slate-100"
                          >
                            +5
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => openEditProductModal(p)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Edit3 className="h-3 w-3" />
                        Edit
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-4">
          {vendorOrders.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No incoming orders for your store yet.
            </div>
          ) : (
            vendorOrders.map((vo) => (
              <div
                key={vo.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="font-bold text-slate-900">
                      Order {vo.order?.orderNumber} · {vo.store.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      Customer: {vo.order?.customer.fullName} · {vo.order?.fulfillmentType} (
                      {vo.order?.zoneNameSnapshot})
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-emerald-700">
                      {formatMoney(vo.subtotalCents)}
                    </span>
                    {vo.status === 'PENDING' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleOrderStatus(vo.id, 'CONFIRMED')}
                          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                        >
                          Accept Order
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOrderStatus(vo.id, 'CANCELLED')}
                          className="rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          Decline
                        </button>
                      </>
                    )}
                    <select
                      value={vo.status}
                      onChange={(e) =>
                        handleOrderStatus(vo.id, e.target.value as VendorOrderStatus)
                      }
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                    >
                      {NEXT_STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st === 'PENDING'
                            ? 'Pending Acceptance'
                            : st === 'CONFIRMED'
                              ? 'Accepted · Preparing'
                              : st === 'PACKING'
                                ? 'Preparing / Packing'
                                : st === 'READY'
                                  ? 'Out for Delivery / Ready'
                                  : st === 'DELIVERED'
                                    ? 'Delivered'
                                    : 'Cancelled'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-600 space-y-1">
                  {vo.items.map((item) => (
                    <div key={item.id} className="flex justify-between">
                      <span>
                        {item.quantity}x {item.productNameSnapshot} ({item.unitSnapshot})
                      </span>
                      <span className="font-medium">{formatMoney(item.lineTotalCents)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'returns' && (
        <div className="space-y-3">
          {returns.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No customer return requests.
            </div>
          ) : (
            returns.map((r) => (
              <div
                key={r.id}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="font-bold text-slate-900">
                    {r.order.orderNumber} · {r.store.name} ({r.reason.replace(/_/g, ' ')})
                  </div>
                  <div className="text-xs text-slate-500">
                    Customer: {r.customer.fullName} · Refund:{' '}
                    <strong>{formatMoney(r.refundAmountCents)}</strong> · Status:{' '}
                    <strong>{r.status}</strong>
                  </div>
                  {r.description && (
                    <p className="mt-1 text-xs text-slate-600">{r.description}</p>
                  )}
                </div>
                <div className="flex gap-2">
                  {r.status === 'REQUESTED' && (
                    <>
                      <button
                        onClick={() => handleReturnStatus(r.id, 'APPROVED')}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleReturnStatus(r.id, 'REJECTED')}
                        className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {r.status === 'APPROVED' && (
                    <button
                      onClick={() => handleReturnStatus(r.id, 'REFUNDED')}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Mark Refunded
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'shops' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stores.map((s) => (
            <div
              key={s.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-slate-900">{s.name}</h3>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                    {s.vendorCategory}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {s.stallNumber || 'No stall assigned'} {s.contactPhone ? `· ${s.contactPhone}` : ''}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                    {s.deliveryMode.replace(/_/g, ' ')}
                  </span>
                  <span className="rounded bg-sky-50 px-2 py-0.5 font-semibold text-sky-700">
                    Radius: {s.deliveryRadiusKm} km
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 font-semibold ${
                      s.kycStatus === 'VERIFIED'
                        ? 'bg-emerald-50 text-emerald-700'
                        : s.kycStatus === 'REJECTED'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    KYC: {s.kycStatus || 'PENDING'}
                  </span>
                </div>
                {s.description && (
                  <p className="mt-2 text-xs text-slate-600">{s.description}</p>
                )}
              </div>
              <div className="mt-4 flex gap-2">
                <button
                  onClick={() => openEditShopModal(s)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit Shop
                </button>
                <button
                  onClick={() => {
                    setKycStore(s);
                    setLegalName(s.legalName || s.name);
                    setGstin(s.gstin || '');
                    setPanNumber(s.panNumber || '');
                    setFssaiNumber(s.fssaiNumber || '');
                    setBankLast4(s.bankAccountLast4 || '');
                    setIfscCode(s.ifscCode || '');
                  }}
                  className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
                >
                  KYC / GST
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Product Modal */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h2 className="text-base font-bold text-slate-900">
                {editingProduct ? 'Edit Catalog Product' : 'Add Catalog Product'}
              </h2>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="text-xs font-semibold text-slate-400 hover:text-slate-700"
              >
                Close
              </button>
            </div>
            <form onSubmit={handleSaveProduct} className="space-y-3">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* Left Column */}
                <div className="space-y-2.5">
                  {!editingProduct && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Shop</label>
                      <select
                        value={storeId}
                        onChange={(e) => setStoreId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                      >
                        {stores.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.vendorCategory})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        SKU (Auto-generated)
                      </label>
                      <input
                        readOnly
                        disabled
                        value={sku}
                        className="w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-mono text-slate-500"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Category
                      </label>
                      <select
                        value={categoryId}
                        onChange={(e) => setCategoryId(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Product Name
                    </label>
                    <input
                      required
                      value={name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setName(val);
                        if (!editingProduct && !skuManuallyEdited) {
                          setSku(buildAutoSku(val));
                        }
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Description
                    </label>
                    <textarea
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={!trackInventory}
                      onChange={(e) => setTrackInventory(!e.target.checked)}
                    />
                    Made to Order (No stock qty required)
                  </label>
                </div>

                {/* Right Column */}
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700">
                        Image (JPEG/PNG/WEBP, max 2MB)
                      </span>
                      <button
                        type="button"
                        disabled={imageBusy}
                        onClick={handleAiGenerateImage}
                        className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2 py-1 text-[11px] font-semibold text-white hover:bg-zinc-800 disabled:opacity-60"
                      >
                        <Sparkles className="h-3 w-3" />
                        AI Generate
                      </button>
                    </div>
                    <div className="flex items-center gap-2.5">
                      {imageUrl && (
                        <img
                          src={imageUrl}
                          alt="Preview"
                          className="h-12 w-16 rounded-lg object-cover border border-slate-200 bg-white"
                        />
                      )}
                      <label className="flex-1 cursor-pointer rounded-lg border border-dashed border-slate-300 bg-white px-3 py-2 text-center text-xs font-medium text-slate-600 hover:bg-slate-50">
                        <span className="inline-flex items-center gap-1.5">
                          <ImagePlus className="h-4 w-4 text-slate-500" />
                          {imageBusy ? 'Processing...' : 'Upload Image File'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleImageFileSelect}
                          className="hidden"
                        />
                      </label>
                    </div>
                    {imageStatus && (
                      <p
                        className={`text-[11px] font-medium ${
                          imageStatus.startsWith('Error:') ? 'text-red-600' : 'text-emerald-700'
                        }`}
                      >
                        {imageStatus}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Price ({getCurrencySymbol()})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={priceDollars}
                        onChange={(e) => setPriceDollars(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">Unit</label>
                      <input
                        required
                        value={unit}
                        onChange={(e) => setUnit(e.target.value)}
                        placeholder="plate / box / kg"
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Max / Order
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="500"
                        value={maxOrderQty}
                        onChange={(e) => setMaxOrderQty(e.target.value)}
                        placeholder="No limit"
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                      />
                    </div>
                    {trackInventory && (
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Stock
                        </label>
                        <input
                          type="number"
                          min="0"
                          required
                          value={stockQty}
                          onChange={(e) => setStockQty(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        HSN Code (optional)
                      </label>
                      <input
                        value={hsnCode}
                        onChange={(e) => setHsnCode(e.target.value)}
                        placeholder="e.g. 2106"
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        GST Tax Rate
                      </label>
                      <select
                        value={taxRateBps}
                        onChange={(e) => setTaxRateBps(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      >
                        <option value="0">0% (Exempt)</option>
                        <option value="500">5% GST (Food / Essentials)</option>
                        <option value="1200">12% GST</option>
                        <option value="1800">18% GST</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setShowProductModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-1.5 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-5 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  {editingProduct ? 'Update Product' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Shop Modal */}
      {showShopModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-bold text-slate-900">
              {editingShop ? 'Edit Your Shop' : 'Create Your Shop'}
            </h2>
            <form onSubmit={handleSaveShop} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Shop Name
                </label>
                <input
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="e.g. Oakridge Honey & Herbs"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Vendor Category Type
                </label>
                {vendorCategories.length > 0 ? (
                  <select
                    required
                    value={shopCategory}
                    onChange={(e) => setShopCategory(e.target.value)}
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
                    value={shopCategory}
                    onChange={(e) => setShopCategory(e.target.value)}
                    placeholder="Enter shop category (e.g. Produce)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Delivery Mode
                  </label>
                  <select
                    value={shopDeliveryMode}
                    onChange={(e) => setShopDeliveryMode(e.target.value as VendorDeliveryMode)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                  >
                    <option value="BOTH">Both (Self or Fleet)</option>
                    <option value="VENDOR_SELF">Vendor Self-Delivery</option>
                    <option value="PLATFORM_FLEET">Platform Fleet Only</option>
                    <option value="PICKUP_ONLY">Pickup Only</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Delivery Radius (km)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="200"
                    required
                    value={shopRadiusKm}
                    onChange={(e) => setShopRadiusKm(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Shop Latitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={shopLat}
                    onChange={(e) => setShopLat(e.target.value)}
                    placeholder="17.3850"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Shop Longitude
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={shopLng}
                    onChange={(e) => setShopLng(e.target.value)}
                    placeholder="78.4867"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowShopMapPicker(true)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <MapPin className="h-3.5 w-3.5 text-blue-600" />
                Pick Shop Location on Map (or Edit Manually Above)
              </button>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Stall Number
                  </label>
                  <input
                    value={shopStall}
                    onChange={(e) => setShopStall(e.target.value)}
                    placeholder="Stall C-03"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Contact Phone
                  </label>
                  <input
                    value={shopPhone}
                    onChange={(e) => setShopPhone(e.target.value)}
                    placeholder="+1-555-0155"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Shop Description
                </label>
                <textarea
                  rows={2}
                  value={shopDesc}
                  onChange={(e) => setShopDesc(e.target.value)}
                  placeholder="Tell local buyers what makes your shop special..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowShopModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  {editingShop ? 'Save Changes' : 'Create Shop'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showShopMapPicker && (
        <LocationPickerModal
          title="Pick Shop Location & Preview Delivery Radius"
          initialLat={shopLat ? Number(shopLat) : null}
          initialLng={shopLng ? Number(shopLng) : null}
          radiusKm={Number(shopRadiusKm) || 10}
          onClose={() => setShowShopMapPicker(false)}
          onConfirm={({ lat, lng }) => {
            setShopLat(String(lat));
            setShopLng(String(lng));
            setShowShopMapPicker(false);
          }}
        />
      )}

      {previewImageModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/70 p-4"
          onClick={() => setPreviewImageModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-4 shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-900">{previewImageModal.name}</h3>
              <button
                type="button"
                onClick={() => setPreviewImageModal(null)}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-zinc-500 hover:bg-zinc-100"
              >
                Close
              </button>
            </div>
            <img
              src={previewImageModal.url}
              alt={previewImageModal.name}
              className="w-full rounded-xl border border-zinc-200 object-contain"
            />
          </div>
        </div>
      )}

      {kycStore && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-1 text-lg font-bold text-slate-900">
              Vendor KYC &amp; Tax Compliance
            </h2>
            <p className="mb-4 text-xs text-slate-500">{kycStore.name}</p>
            <form onSubmit={handleSaveKyc} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Legal Business Name *
                </label>
                <input
                  required
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">GSTIN</label>
                  <input
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value)}
                    placeholder="36ABCDE1234F1Z5"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">PAN</label>
                  <input
                    value={panNumber}
                    onChange={(e) => setPanNumber(e.target.value)}
                    placeholder="ABCDE1234F"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  FSSAI License # (Food / Grocery)
                </label>
                <input
                  value={fssaiNumber}
                  onChange={(e) => setFssaiNumber(e.target.value)}
                  placeholder="13624011000123"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Bank A/C Last 4
                  </label>
                  <input
                    maxLength={4}
                    value={bankLast4}
                    onChange={(e) => setBankLast4(e.target.value)}
                    placeholder="4321"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">IFSC</label>
                  <input
                    value={ifscCode}
                    onChange={(e) => setIfscCode(e.target.value)}
                    placeholder="HDFC0001234"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setKycStore(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800"
                >
                  Submit KYC
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
