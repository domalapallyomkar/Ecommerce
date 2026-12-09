import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from '../api/client';
import { AuthUser, setActiveCurrency, setBaseCurrency } from '../types';

interface RegisterInput {
  email?: string;
  phone?: string;
  authProvider?: 'LOCAL_EMAIL' | 'LOCAL_PHONE' | 'GOOGLE' | 'APPLE';
  fullName: string;
  department?: string;
  password: string;
}

interface RegisterDeliveryInput {
  email?: string;
  phone: string;
  fullName: string;
  password: string;
  vehicleType?: 'BICYCLE' | 'SCOOTER' | 'MOTORCYCLE' | 'CAR' | 'VAN';
  vehicleNumber?: string;
  licenseNumber?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  loginWithGoogle: (payload: {
    idToken?: string;
    email?: string;
    fullName?: string;
  }) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<AuthUser>;
  registerDeliveryPartner: (input: RegisterDeliveryInput) => Promise<AuthUser>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await apiFetch<{ user: AuthUser; platform?: { currency: string } }>('/api/auth/me');
      setUser(res.user);
      if (res.platform?.currency) {
        setBaseCurrency(res.platform.currency);
        if (!localStorage.getItem('lm_currency')) {
          setActiveCurrency(res.platform.currency);
        }
      }
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (identifier: string, password: string) => {
    const res = await apiFetch<{
      token: string;
      user: AuthUser;
      platform?: { currency: string };
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password }),
    });
    setStoredToken(res.token);
    setUser(res.user);
    if (res.platform?.currency) {
      setBaseCurrency(res.platform.currency);
      if (!localStorage.getItem('lm_currency')) {
        setActiveCurrency(res.platform.currency);
      }
    }
    return res.user;
  };

  const loginWithGoogle = async (payload: {
    idToken?: string;
    email?: string;
    fullName?: string;
  }) => {
    const res = await apiFetch<{
      token: string;
      user: AuthUser;
      platform?: { currency: string };
    }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setStoredToken(res.token);
    setUser(res.user);
    if (res.platform?.currency) {
      setBaseCurrency(res.platform.currency);
      if (!localStorage.getItem('lm_currency')) {
        setActiveCurrency(res.platform.currency);
      }
    }
    return res.user;
  };

  const register = async (input: RegisterInput) => {
    const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const registerDeliveryPartner = async (input: RegisterDeliveryInput) => {
    const res = await apiFetch<{ token: string; user: AuthUser }>(
      '/api/auth/register-delivery-partner',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        loginWithGoogle,
        register,
        registerDeliveryPartner,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
