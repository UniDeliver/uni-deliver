'use client';

import React, { useState } from 'react';
import { useAdminAuth } from '../../src/context/AdminAuthContext';
import { Icon } from '../../src/components/icons';

export default function AdminLoginPage() {
  const { login, loginWithDevToken, isLoading, error, clearError } = useAdminAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [clientError, setClientError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setClientError('');
    clearError();

    if (!email.trim() || !password.trim()) {
      setClientError('Please enter both email and password.');
      return;
    }

    try {
      await login(email.trim(), password);
    } catch {
      // Error handled in context
    }
  };

  const handleDevLogin = async () => {
    setClientError('');
    clearError();
    await loginWithDevToken();
  };

  const field =
    'w-full h-13 pl-12 rounded-xl bg-surface-low border border-line text-sm text-ink placeholder:text-outline focus:outline-none focus:border-brand focus:bg-card transition-colors';

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface p-6">
      <div className="w-full max-w-[1000px] flex flex-col md:flex-row bg-card rounded-3xl shadow-raised overflow-hidden">
        {/* Brand panel */}
        <div className="relative md:w-5/12 bg-primary text-white p-8 md:p-12 flex flex-col justify-between gap-10 overflow-hidden">
          <div className="absolute -top-24 -left-24 w-80 h-80 rounded-full bg-secondary/30 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -right-24 w-80 h-80 rounded-full bg-accent/15 blur-3xl pointer-events-none" />

          <div className="relative flex items-center gap-3">
            <span className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center">
              <Icon name="truck" className="w-7 h-7" />
            </span>
            <div>
              <p className="font-bold text-[17px] leading-tight">Uni Deliver</p>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-mint">Operations Hub</p>
            </div>
          </div>

          <div className="relative space-y-3">
            <h2 className="text-3xl font-extrabold tracking-tight">Campus life, delivered.</h2>
            <p className="text-sm text-white/80 leading-relaxed">
              Follow live orders, manage riders and customers, and answer feedback from one place.
            </p>
          </div>

          <p className="relative flex items-center gap-2 text-xs text-white/70">
            <Icon name="pin" className="w-4 h-4 text-accent" /> Sabaragamuwa University of Sri Lanka
          </p>
        </div>

        {/* Sign-in form */}
        <div className="md:w-7/12 p-8 md:p-12 space-y-6">
          <div>
            <h1 className="text-3xl font-bold text-ink tracking-tight">Admin portal login</h1>
            <p className="mt-2 text-sm text-ink-soft">Sign in with your administrator account.</p>
          </div>

          {(clientError || error) && (
            <div role="alert" className="p-4 rounded-xl bg-danger-container text-on-danger-container text-sm font-medium flex items-start gap-3">
              <Icon name="alert" />
              <div className="flex-1">{clientError || error}</div>
            </div>
          )}

          <form className="space-y-5" onSubmit={handleSubmit}>
            <div className="space-y-2">
              <label htmlFor="email" className="block text-label font-semibold text-ink-soft">
                Email address
              </label>
              <div className="relative">
                <Icon name="mail" className="w-5 h-5 absolute left-4 top-4 text-outline pointer-events-none" />
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="username"
                  className={`${field} pr-4`}
                  placeholder="admin@unideliver.lk"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="password" className="block text-label font-semibold text-ink-soft">
                Password
              </label>
              <div className="relative">
                <Icon name="lock" className="w-5 h-5 absolute left-4 top-4 text-outline pointer-events-none" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  className={`${field} pr-12`}
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  aria-label="Show password"
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((v) => !v)}
                  className={`absolute right-3 top-2.5 p-1.5 rounded-lg cursor-pointer ${showPassword ? 'text-brand' : 'text-outline hover:text-ink'}`}
                >
                  <Icon name="eye" />
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full h-13 px-6 rounded-full bg-brand hover:bg-primary text-white font-bold text-[15px] transition-colors disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {isLoading ? (
                <span className="inline-block w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  Sign in <Icon name="arrow" />
                </>
              )}
            </button>
          </form>

          {/* Development Fast Login Helper */}
          <div className="pt-5 border-t border-line space-y-3">
            <p className="text-xs text-outline">Development quick access</p>
            <button
              type="button"
              onClick={handleDevLogin}
              disabled={isLoading}
              className="w-full py-2.5 px-4 rounded-full bg-surface-container hover:bg-surface-high text-ink text-label font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              Sign in as the seeded admin
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
