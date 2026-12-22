import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { api } from '../../services/api';
import { Button } from '../../components/ui';

export const LoginPage: React.FC = () => {
  const { login } = useApp();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'register'>('login');

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [badge, setBadge] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [unit, setUnit] = useState('');
  const [phone, setPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await login(identifier, password);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await api.registerOfficer({
        badge_number: badge,
        full_name: fullName,
        email,
        password: regPassword,
        unit,
        phone,
      });
      setSuccess('Officer account created in PostgreSQL. You can now sign in.');
      setIdentifier(badge.toUpperCase());
      setPassword('');
      setMode('login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1220] flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-9 h-9 rounded bg-[#2563EB] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-wider text-white">TRACK</h1>
            <p className="text-xs text-slate-400">
              AI-Powered Missing Person Investigation Platform
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md shadow-xl p-6">
          <div className="flex border-b border-slate-200 mb-5">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); }}
              className={`flex-1 pb-2.5 text-xs font-semibold border-b-2 -mb-px cursor-pointer ${
                mode === 'login' ? 'border-[#2563EB] text-[#2563EB]' : 'border-transparent text-slate-500'
              }`}
            >
              Officer Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); setSuccess(''); }}
              className={`flex-1 pb-2.5 text-xs font-semibold border-b-2 -mb-px cursor-pointer ${
                mode === 'register' ? 'border-[#2563EB] text-[#2563EB]' : 'border-transparent text-slate-500'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <p className="mb-4 text-xs text-[#DC2626] bg-red-50 border border-red-200 rounded px-3 py-2">
              {error}
            </p>
          )}
          {success && (
            <p className="mb-4 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-3 py-2">
              {success}
            </p>
          )}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Badge Number or Official Email
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full h-9 px-3 rounded border border-slate-300 text-[13px] font-mono text-slate-900 focus:outline-none focus:border-[#2563EB]"
                  placeholder="Enter badge ID or email"
                  autoComplete="username"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-9 px-3 rounded border border-slate-300 text-[13px] text-slate-900 focus:outline-none focus:border-[#2563EB]"
                  placeholder="Enter password"
                  autoComplete="current-password"
                />
              </div>

              <Button type="submit" variant="primary" className="w-full h-9" disabled={busy}>
                <Lock className="w-3.5 h-3.5" />
                {busy ? 'Authenticating...' : 'Sign In to Investigation Console'}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Badge Number *</label>
                  <input required value={badge} onChange={(e) => setBadge(e.target.value)} className="w-full h-9 px-3 rounded border border-slate-300 text-xs font-mono" placeholder="IO-1001" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full h-9 px-3 rounded border border-slate-300 text-xs font-mono" placeholder="+91..." />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full h-9 px-3 rounded border border-slate-300 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Official Email *</label>
                <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-9 px-3 rounded border border-slate-300 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Unit / Division</label>
                <input value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full h-9 px-3 rounded border border-slate-300 text-xs" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password (min 8 chars) *</label>
                <input required minLength={8} type="password" value={regPassword} onChange={(e) => setRegPassword(e.target.value)} className="w-full h-9 px-3 rounded border border-slate-300 text-xs" />
              </div>
              <Button type="submit" variant="primary" className="w-full h-9" disabled={busy}>
                <UserPlus className="w-3.5 h-3.5" />
                {busy ? 'Creating Account...' : 'Create Investigation Officer Account'}
              </Button>
            </form>
          )}

          <div className="mt-5 pt-4 border-t border-slate-200 text-[11px] text-slate-500">
            Connected to FastAPI + PostgreSQL 19 (`localhost:8000`) • Argon2 + JWT Sessions
          </div>
        </div>
      </div>
    </div>
  );
};