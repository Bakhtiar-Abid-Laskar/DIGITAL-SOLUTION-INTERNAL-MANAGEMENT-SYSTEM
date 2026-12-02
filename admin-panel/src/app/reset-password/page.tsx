'use client';

import React, { useState, useEffect } from 'react';
import { Lock, Eye, EyeOff, CheckCircle2, AlertCircle, Loader2, ArrowLeft, Smartphone, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import Link from 'next/link';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/common/Input';

export default function ResetPasswordPage() {

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sessionChecking, setSessionChecking] = useState(true);
  const [isRecoveryReady, setIsRecoveryReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [mobileAppUrl, setMobileAppUrl] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    // Build the deep link URI to hand off to mobile app if the user prefers mobile
    if (typeof window !== 'undefined') {
      const hash = window.location.hash || '';
      const search = window.location.search || '';
      if (hash || search) {
        setMobileAppUrl(`repairshop://reset-password${search}${hash}`);
      }
    }

    // 1. Listen for auth state changes (e.g. PASSWORD_RECOVERY or SIGNED_IN event)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY' || (session && event === 'SIGNED_IN')) {
        setIsRecoveryReady(true);
        setSessionChecking(false);
      }
    });

    // 2. Proactively parse and exchange recovery tokens (both PKCE ?code= and hash #access_token=)
    const checkAndEstablishSession = async () => {
      try {
        if (typeof window === 'undefined') return;

        // A. Check for error in query or hash
        const urlParams = new URLSearchParams(window.location.search);
        const hashStr = window.location.hash.startsWith('#') ? window.location.hash.substring(1) : window.location.hash;
        const hashParams = new URLSearchParams(hashStr);

        const errorDesc = urlParams.get('error_description') || hashParams.get('error_description');
        const errorCode = urlParams.get('error') || hashParams.get('error');
        if (errorDesc || errorCode) {
          setError(errorDesc || 'This password reset link is invalid or has expired. Please request a new one.');
          setSessionChecking(false);
          return;
        }

        // B. Handle PKCE flow (?code=...)
        const code = urlParams.get('code');
        if (code) {
          const { data: exchangeData, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (!mounted) return;
          if (exchangeError) {
            setError(exchangeError.message || 'Failed to verify password reset code. It may have expired.');
            setSessionChecking(false);
            return;
          }
          if (exchangeData.session) {
            setIsRecoveryReady(true);
            setSessionChecking(false);
            return;
          }
        }

        // C. Handle Implicit flow (#access_token=...&refresh_token=...)
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          const { data: setData, error: setErrorObj } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (!mounted) return;
          if (setErrorObj) {
            setError(setErrorObj.message || 'Failed to activate recovery session.');
            setSessionChecking(false);
            return;
          }
          if (setData.session) {
            setIsRecoveryReady(true);
            setSessionChecking(false);
            return;
          }
        }

        // D. Check existing session
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (!mounted) return;
        if (sessionError) {
          setError('Unable to verify reset session. Please request a new link.');
        } else if (session) {
          setIsRecoveryReady(true);
        } else {
          // No session and no tokens found
          setError('No valid reset token found in this link. Please request a new password reset email.');
        }
      } catch (err: any) {
        if (mounted) setError(err.message || 'Error verifying recovery session.');
      } finally {
        if (mounted) setSessionChecking(false);
      }
    };

    checkAndEstablishSession();

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match. Please re-enter.');
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password: password,
      });

      if (updateError) {
        throw updateError;
      }

      setSuccess(true);
    } catch (err: any) {
      console.error('Password reset error:', err);
      setError(err.message || 'Failed to update password. Your reset link may have expired.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-admin-bg-base flex items-center justify-center p-4 sm:p-6 font-sans text-admin-text-primary">
      <div className="w-full max-w-[400px] bg-admin-bg-surface border border-admin-border rounded-xl p-6 sm:p-8 shadow-card">
        <div className="text-center mb-6">
          <div className="w-11 h-11 bg-admin-accent-subtle text-admin-accent-text border border-admin-border rounded-lg flex items-center justify-center mx-auto mb-3">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold text-admin-text-primary tracking-tight">Set new password</h1>
          <p className="text-sm text-admin-text-secondary mt-1">
            Create a secure password for your Digital Solution account.
          </p>
        </div>

        {sessionChecking ? (
          <div className="flex flex-col items-center justify-center py-10 gap-3">
            <Loader2 className="w-7 h-7 text-admin-accent animate-spin" />
            <p className="text-xs text-admin-text-secondary">Verifying reset token...</p>
          </div>
        ) : success ? (
          <div className="space-y-5 text-center py-2">
            <div className="w-12 h-12 bg-admin-completed-bg text-admin-completed-text rounded-full flex items-center justify-center mx-auto border border-admin-completed-border">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-semibold text-admin-text-primary">Password updated</h2>
              <p className="text-sm text-admin-text-secondary">
                Your password has been changed. You can now sign in to the admin panel and mobile app.
              </p>
            </div>
            <div className="space-y-2.5 pt-2">
              <Link
                href="/login"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 bg-admin-accent hover:bg-admin-accent-hover text-white font-medium py-2.5 px-4 rounded-md text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
              >
                Sign in to Web Admin
              </Link>
              {mobileAppUrl && (
                <a
                  href="repairshop://"
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 bg-admin-bg-surface hover:bg-admin-bg-subtle text-admin-accent-text font-medium py-2.5 px-4 rounded-md text-xs transition-colors border border-admin-border-control"
                >
                  <Smartphone className="w-4 h-4" />
                  Open Mobile App
                </a>
              )}
            </div>
          </div>
        ) : !isRecoveryReady && error ? (
          <div className="space-y-5 text-center py-2">
            <div className="w-12 h-12 bg-admin-urgent-bg text-admin-urgent-fg rounded-full flex items-center justify-center mx-auto border border-admin-urgent-border">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h2 className="text-lg font-semibold text-admin-text-primary">Link expired or invalid</h2>
              <p className="text-sm text-admin-text-secondary leading-relaxed">{error}</p>
            </div>
            <div className="space-y-2.5 pt-2">
              <Link
                href="/login"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 bg-admin-accent hover:bg-admin-accent-hover text-white font-medium py-2.5 px-4 rounded-md text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent"
              >
                Request a new reset link
              </Link>
              <Link
                href="/login"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs text-admin-text-secondary hover:text-admin-text-primary transition-colors py-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Return to Sign in
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleResetPassword} className="space-y-4">
            {error && (
              <div
                role="alert"
                className="p-3 rounded-md bg-admin-urgent-bg border border-admin-urgent-border flex items-start gap-2 text-xs sm:text-sm text-admin-urgent-fg"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Mobile App shortcut bridge */}
            {mobileAppUrl && (
              <div className="p-3 rounded-md bg-admin-bg-subtle border border-admin-border flex items-center justify-between text-xs text-admin-text-secondary">
                <span className="flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-admin-accent-text" />
                  Using the phone app?
                </span>
                <a
                  href={mobileAppUrl}
                  className="text-admin-accent-text hover:underline font-semibold"
                >
                  Open in App
                </a>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="reset-password" className="block text-xs font-semibold text-admin-text-primary">
                New password
              </label>
              <div className="relative">
                <Input
                  id="reset-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="pr-11 min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-admin-text-secondary hover:text-admin-text-primary rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent cursor-pointer"
                  aria-label={showPassword ? 'Hide new password' : 'Show new password'}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="reset-confirm-password" className="block text-xs font-semibold text-admin-text-primary">
                Confirm new password
              </label>
              <div className="relative">
                <Input
                  id="reset-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                  className="pr-11 min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-admin-text-secondary hover:text-admin-text-primary rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent cursor-pointer"
                  aria-label={showConfirmPassword ? 'Hide confirmation password' : 'Show confirmation password'}
                  aria-pressed={showConfirmPassword}
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              size="lg"
              isLoading={loading}
              leftIcon={!loading ? <ShieldCheck className="w-4 h-4" /> : undefined}
              className="w-full min-h-[44px]"
            >
              {loading ? 'Updating password...' : 'Save new password'}
            </Button>

            <div className="text-center pt-1">
              <Link
                href="/login"
                className="min-h-[44px] text-xs text-admin-text-secondary hover:text-admin-text-primary transition-colors inline-flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Sign in
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
