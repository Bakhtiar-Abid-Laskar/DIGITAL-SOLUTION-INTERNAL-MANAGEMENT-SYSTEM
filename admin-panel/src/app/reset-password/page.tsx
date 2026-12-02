'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Eye, EyeOff, CheckCircle2, AlertCircle, Loader2, ArrowLeft, Smartphone, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import Link from 'next/link';

export default function ResetPasswordPage() {
  const router = useRouter();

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
    <div className="min-h-screen w-full bg-[#0F172A] flex items-center justify-center p-4 relative overflow-hidden font-sans">
      {/* Background ambient lighting */}
      <div className="absolute -top-40 -left-40 w-96 h-96 bg-[#1E56CC]/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-[#14337A]/30 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-[#16233F] border border-[#24355A] rounded-3xl p-6 sm:p-8 shadow-2xl relative z-10">
        <div className="text-center mb-6">
          <div className="w-14 h-14 bg-gradient-to-tr from-[#14337A] to-[#1E70E0] rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-[#1E70E0]/20 border border-white/10">
            <Lock className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">Set New Password</h1>
          <p className="text-sm text-[#CBD5E1] mt-2">
            Create a secure password for your Digital Solution account.
          </p>
        </div>

        {sessionChecking ? (
          <div className="flex flex-col items-center justify-center py-10 gap-3">
            <Loader2 className="w-8 h-8 text-[#1E70E0] animate-spin" />
            <p className="text-xs text-[#CBD5E1]">Verifying security tokens...</p>
          </div>
        ) : success ? (
          <div className="space-y-6 text-center py-4">
            <div className="w-16 h-16 bg-[#10B981]/15 text-[#34D399] rounded-full flex items-center justify-center mx-auto border border-[#10B981]/30">
              <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-semibold text-white">Password Updated Successfully!</h2>
              <p className="text-sm text-[#CBD5E1]">
                Your password has been changed. You can now sign in to both the Web Admin Panel and the Digital Solution Mobile App.
              </p>
            </div>
            <div className="space-y-3 pt-2">
              <Link
                href="/login"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#14337A] via-[#1A4BB5] to-[#1E70E0] hover:from-[#102963] hover:to-[#195ec2] text-white font-bold py-3.5 px-4 rounded-xl text-sm transition-all shadow-lg shadow-[#1E70E0]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                Sign In to Web Admin
              </Link>
              {mobileAppUrl && (
                <a
                  href="repairshop://"
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 bg-[#1E293B] hover:bg-[#283548] text-[#93C5FD] font-semibold py-3 px-4 rounded-xl text-xs transition-all border border-[#3B82F6]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#93C5FD]"
                >
                  <Smartphone className="w-4 h-4" aria-hidden="true" />
                  Open Mobile App
                </a>
              )}
            </div>
          </div>
        ) : !isRecoveryReady && error ? (
          <div className="space-y-6 text-center py-4">
            <div className="w-16 h-16 bg-[#EF4444]/15 text-[#FCA5A5] rounded-full flex items-center justify-center mx-auto border border-[#EF4444]/30">
              <AlertCircle className="w-8 h-8" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <h2 className="text-lg font-semibold text-white">Link Expired or Invalid</h2>
              <p className="text-sm text-[#CBD5E1] leading-relaxed">{error}</p>
            </div>
            <div className="space-y-3 pt-2">
              <Link
                href="/login"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 bg-gradient-to-r from-[#14337A] to-[#1E56CC] hover:opacity-95 text-white font-semibold py-3 px-4 rounded-xl text-sm transition-all shadow-md shadow-[#1E56CC]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                Request a New Reset Link
              </Link>
              <Link
                href="/login"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs text-[#CBD5E1] hover:text-white transition-colors py-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Return to Login
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleResetPassword} className="space-y-5">
            {error && (
              <div role="alert" className="p-3.5 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 flex items-start gap-2.5 text-xs text-[#FCA5A5]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            {/* Mobile App shortcut bridge */}
            {mobileAppUrl && (
              <div className="p-3 rounded-xl bg-[#1E293B]/80 border border-[#334155] flex items-center justify-between text-xs text-[#CBD5E1]">
                <span className="flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                  Using the phone app?
                </span>
                <a
                  href={mobileAppUrl}
                  className="min-h-[44px] inline-flex items-center text-[#38BDF8] hover:underline font-semibold"
                >
                  Open in App &rarr;
                </a>
              </div>
            )}

            <div>
              <label htmlFor="reset-new-password" className="block text-xs font-semibold text-[#CBD5E1] uppercase tracking-wider mb-2">
                New Password
              </label>
              <div className="relative">
                <input
                  id="reset-new-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full bg-[#0F172A] border border-[#334155] focus:border-[#1E70E0] rounded-xl px-4 py-3 text-sm text-white placeholder-[#94A3B8] outline-none transition-all pr-13"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#CBD5E1] hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E70E0]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="reset-confirm-password" className="block text-xs font-semibold text-[#CBD5E1] uppercase tracking-wider mb-2">
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  id="reset-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your new password"
                  className="w-full bg-[#0F172A] border border-[#334155] focus:border-[#1E70E0] rounded-xl px-4 py-3 text-sm text-white placeholder-[#94A3B8] outline-none transition-all pr-13"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  aria-pressed={showConfirmPassword}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#CBD5E1] hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E70E0]"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] mt-2 bg-gradient-to-r from-[#14337A] via-[#1A4BB5] to-[#1E70E0] hover:from-[#102963] hover:to-[#195ec2] active:scale-[0.99] text-white font-bold py-3.5 rounded-xl text-sm shadow-lg shadow-[#1E70E0]/25 transition-all flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Updating Password...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Save New Password</span>
                </>
              )}
            </button>

            <div className="text-center pt-2">
              <Link
                href="/login"
                className="min-h-[44px] text-xs text-[#CBD5E1] hover:text-white transition-colors inline-flex items-center gap-1.5 px-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Back to Login
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
