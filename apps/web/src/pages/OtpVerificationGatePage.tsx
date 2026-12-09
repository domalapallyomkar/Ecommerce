import React, { useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { apiFetch, ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function OtpVerificationGatePage() {
  const { user, refreshUser, logout } = useAuth();
  const [channel, setChannel] = useState<'SMS_OTP' | 'EMAIL'>(
    user?.phone ? 'SMS_OTP' : 'EMAIL',
  );
  const [code, setCode] = useState('');
  const [previewCode, setPreviewCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const handleSend = async (selected: 'SMS_OTP' | 'EMAIL') => {
    setChannel(selected);
    setError('');
    setMessage('');
    setPreviewCode('');
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string; devPreviewCode?: string }>(
        '/api/auth/verification/send',
        {
          method: 'POST',
          body: JSON.stringify({ channel: selected }),
        },
      );
      setMessage(res.message);
      if (res.devPreviewCode) setPreviewCode(res.devPreviewCode);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to send OTP');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await apiFetch('/api/auth/verification/verify', {
        method: 'POST',
        body: JSON.stringify({ channel, code }),
      });
      await refreshUser();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid OTP code');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-white p-8 shadow-2xl space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Verify OTP to Continue</h1>
            <p className="text-xs text-slate-500">
              Complete OTP verification before entering your profile details.
            </p>
          </div>
        </div>

        <div className="space-y-2 text-xs">
          {user.phone && (
            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
              <div>
                <div className="font-semibold text-slate-800">Mobile: {user.phone}</div>
                <div className="text-slate-500">6-digit SMS OTP</div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSend('SMS_OTP')}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                Send SMS OTP
              </button>
            </div>
          )}
          {user.email && (
            <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3">
              <div>
                <div className="font-semibold text-slate-800">Email: {user.email}</div>
                <div className="text-slate-500">6-digit Email OTP</div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSend('EMAIL')}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                Send Email OTP
              </button>
            </div>
          )}
        </div>

        {message && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            <div>{message}</div>
            {previewCode && (
              <div className="mt-1 font-mono font-bold">Dev OTP Code: {previewCode}</div>
            )}
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Enter 6-Digit OTP ({channel})
            </label>
            <input
              required
              maxLength={6}
              pattern="\d{6}"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-center font-mono text-lg tracking-widest"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={logout}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Sign Out
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex-1 rounded-lg bg-slate-900 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              Verify &amp; Continue
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
