"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  User,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Mail,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getSiteUrl } from "@/lib/siteUrl";
import { Button } from "@/components/common/Button";
import { Input } from "@/components/common/Input";
import { Modal } from "@/components/common/Modal";

const STORAGE_KEY = "ds_admin_last_login";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Forgot password state
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);

  const handleSendResetEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = forgotEmail.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setForgotError("Please enter a valid registered email address.");
      return;
    }
    setForgotLoading(true);
    setForgotError(null);
    try {
      const siteUrl = getSiteUrl();
      const redirectTo = `${siteUrl}/reset-password`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo,
      });
      if (resetError) {
        setForgotError(resetError.message || "Failed to send reset email.");
      } else {
        setForgotSent(true);
      }
    } catch (err: any) {
      setForgotError(err.message || "An error occurred while sending reset email.");
    } finally {
      setForgotLoading(false);
    }
  };

  // Load remembered user info on mount
  useEffect(() => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.email && parsed.rememberMe) {
            setEmail(parsed.email);
            setRememberMe(true);
          }
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Please enter both email address and password.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      // 1. Supabase Auth Sign In
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (authError) {
        if (authError.message.toLowerCase().includes("invalid login credentials")) {
          setError("Invalid email or password. Please try again.");
        } else if (authError.message.toLowerCase().includes("email not confirmed")) {
          setError("Account email is not verified. Please contact an administrator.");
        } else if (authError.message.toLowerCase().includes("rate limit") || authError.message.toLowerCase().includes("too many")) {
          setError("Too many attempts. Please wait a moment and try again.");
        } else {
          setError(authError.message);
        }
        return;
      }

      if (!data.user) {
        setError("Sign in failed. Please try again.");
        return;
      }

      // 2. Fetch User Profile
      const { data: userRow, error: userError } = await supabase
        .from("users")
        .select("id, name, email, role, is_active")
        .eq("id", data.user.id)
        .single();

      if (userError || !userRow) {
        setError("Account details could not be retrieved. Please contact an administrator.");
        await supabase.auth.signOut();
        return;
      }

      if (!userRow.is_active) {
        setError("Your account is currently inactive. Please contact an administrator.");
        await supabase.auth.signOut();
        return;
      }

      // 3. Extract First Name & Update Database Login Timestamp
      const extractedFirstName = userRow.name ? userRow.name.trim().split(" ")[0] : "";

      try {
        await supabase.rpc("record_user_login");
      } catch {
        await supabase.from("users").update({ last_login_at: new Date().toISOString() }).eq("id", data.user.id);
      }

      // 4. Save Remember Me info to localStorage
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            email: rememberMe ? trimmedEmail : "",
            firstName: extractedFirstName,
            rememberMe,
          })
        );
      }

      // 5. Navigate to Admin Dashboard
      router.push("/");
      router.refresh();
    } catch (err: any) {
      console.error("[Login] Unexpected error:", err);
      setError("A network or server error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-admin-bg-base p-4 sm:p-6 font-sans text-admin-text-primary">
      <div className="w-full max-w-[400px] bg-admin-bg-surface border border-admin-border rounded-xl p-6 sm:p-8 shadow-card">
        {/* Clean Brand Lockup */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-lg bg-admin-bg-subtle border border-admin-border flex items-center justify-center p-2 mb-3">
            <Image
              src="/logo.png"
              alt="Digital Solution"
              width={40}
              height={40}
              className="w-full h-full object-contain"
              priority
            />
          </div>
          <h1 className="text-xl font-bold text-admin-text-primary tracking-tight">
            Digital Solution
          </h1>
          <p className="text-sm text-admin-text-secondary mt-1">
            Sign in to the admin panel
          </p>
        </div>

        {/* Inline Error Alert */}
        {error && (
          <div
            role="alert"
            className="bg-admin-urgent-bg border border-admin-urgent-border text-admin-urgent-fg px-3.5 py-2.5 rounded-md text-xs sm:text-sm flex items-start gap-2.5 mb-5"
          >
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="login-email" className="block text-xs font-semibold text-admin-text-primary">
              Email address
            </label>
            <div className="relative flex items-center">
              <User size={16} className="absolute left-3 text-admin-text-muted pointer-events-none" />
              <Input
                id="login-email"
                type="email"
                placeholder="name@digitalsolution.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                required
                autoFocus
                autoComplete="email"
                className="pl-9 min-h-[44px]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="login-password" className="block text-xs font-semibold text-admin-text-primary">
              Password
            </label>
            <div className="relative flex items-center">
              <Lock size={16} className="absolute left-3 text-admin-text-muted pointer-events-none" />
              <Input
                id="login-password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                required
                autoComplete="current-password"
                className="pl-9 pr-11 min-h-[44px]"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-admin-text-secondary hover:text-admin-text-primary rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent cursor-pointer"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <label className="flex items-center gap-2 min-h-[44px] cursor-pointer select-none text-sm text-admin-text-secondary hover:text-admin-text-primary">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-admin-border-control text-admin-accent focus:ring-admin-accent cursor-pointer"
              />
              <span>Remember me</span>
            </label>

            <button
              type="button"
              onClick={() => {
                setForgotEmail(email.trim());
                setForgotSent(false);
                setForgotError(null);
                setIsForgotModalOpen(true);
              }}
              className="min-h-[44px] px-1 text-sm font-medium text-admin-accent-text hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent rounded-md cursor-pointer"
            >
              Forgot password?
            </button>
          </div>

          <Button
            type="submit"
            size="lg"
            isLoading={loading}
            className="w-full min-h-[44px]"
          >
            {loading ? "Signing in..." : "Sign in"}
          </Button>
        </form>

        <div className="mt-6 pt-4 border-t border-admin-border text-center text-xs text-admin-text-secondary">
          <span>Need an account? </span>
          <a
            href="mailto:admin@digitalsolution.com?subject=Account%20Inquiry"
            className="font-medium text-admin-accent-text hover:underline"
          >
            Contact administrator
          </a>
        </div>
      </div>

      {/* Forgot Password Modal */}
      <Modal
        isOpen={isForgotModalOpen}
        onClose={() => setIsForgotModalOpen(false)}
        size="sm"
        title={
          <span className="flex items-center gap-2">
            <Mail size={18} className="text-admin-accent" />
            <span>Reset password</span>
          </span>
        }
        description="Enter your account email and we will send a password recovery link."
        footer={
          forgotSent ? (
            <Button type="button" onClick={() => setIsForgotModalOpen(false)} className="w-full">
              Close
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsForgotModalOpen(false)}
                disabled={forgotLoading}
              >
                Cancel
              </Button>
              <Button type="submit" form="forgot-password-form" isLoading={forgotLoading}>
                Send reset link
              </Button>
            </>
          )
        }
      >
        {forgotSent ? (
          <div className="space-y-3 text-center py-2">
            <div className="w-12 h-12 bg-admin-completed-bg text-admin-completed-text border border-admin-completed-border rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-admin-text-primary">Check your inbox</h3>
            <p className="text-sm text-admin-text-secondary">
              We have sent a recovery link to{" "}
              <span className="font-medium text-admin-text-primary">{forgotEmail}</span>. Follow the link to choose a new password.
            </p>
          </div>
        ) : (
          <form id="forgot-password-form" onSubmit={handleSendResetEmail} className="space-y-4">
            {forgotError && (
              <div
                role="alert"
                className="p-3 rounded-md bg-admin-urgent-bg border border-admin-urgent-border flex items-start gap-2 text-xs text-admin-urgent-fg"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{forgotError}</span>
              </div>
            )}

            <Input
              id="forgot-email"
              label="Email address"
              type="email"
              required
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder="staff@digitalsolution.com"
            />
          </form>
        )}
      </Modal>
    </div>
  );
}
