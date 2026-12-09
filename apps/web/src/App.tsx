import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { EnterpriseLayout } from './components/EnterpriseLayout';
import { LoginPage } from './pages/LoginPage';
import { ForcePasswordChangePage } from './pages/ForcePasswordChangePage';
import { OtpVerificationGatePage } from './pages/OtpVerificationGatePage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { VendorPortalPage } from './pages/vendor/VendorPortalPage';
import { MarketStorefrontPage } from './pages/store/MarketStorefrontPage';
import { MyOrdersPage } from './pages/store/MyOrdersPage';
import { FulfillmentDeskPage } from './pages/staff/FulfillmentDeskPage';
import { DeliveryPartnerPortalPage } from './pages/delivery/DeliveryPartnerPortalPage';
import { SupportDeskPage } from './pages/support/SupportDeskPage';
import { WalletAndAddressesPage } from './pages/store/WalletAndAddressesPage';

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'ADMIN') return <Navigate to="/admin" replace />;
  if (user.role === 'VENDOR') return <Navigate to="/vendor" replace />;
  if (user.role === 'DELIVERY_PARTNER') return <Navigate to="/delivery" replace />;
  if (user.role === 'STAFF') return <Navigate to="/fulfillment" replace />;
  if (user.role === 'SUPPORT') return <Navigate to="/support" replace />;
  return <Navigate to="/market" replace />;
}

function ProtectedRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Loading LocalMarket Enterprise...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  if (user.mustChangePassword) {
    return <ForcePasswordChangePage />;
  }

  if (
    user.authProvider &&
    user.authProvider !== 'ADMIN_PROVISIONED' &&
    !user.emailVerified &&
    !user.phoneVerified
  ) {
    return <OtpVerificationGatePage />;
  }

  return (
    <EnterpriseLayout>
      <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route
          path="/admin"
          element={
            user.role === 'ADMIN' ? <AdminDashboardPage /> : <Navigate to="/" replace />
          }
        />
        <Route
          path="/vendor"
          element={
            user.role === 'VENDOR' || user.role === 'ADMIN' ? (
              <VendorPortalPage />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="/fulfillment"
          element={
            user.role === 'STAFF' || user.role === 'ADMIN' ? (
              <FulfillmentDeskPage />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="/delivery"
          element={
            user.role === 'DELIVERY_PARTNER' ||
            user.role === 'ADMIN' ||
            user.role === 'STAFF' ? (
              <DeliveryPartnerPortalPage />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route path="/market" element={<MarketStorefrontPage />} />
        <Route path="/orders" element={<MyOrdersPage />} />
        <Route path="/wallet" element={<WalletAndAddressesPage />} />
        <Route path="/support" element={<SupportDeskPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </EnterpriseLayout>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <ProtectedRoutes />
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
