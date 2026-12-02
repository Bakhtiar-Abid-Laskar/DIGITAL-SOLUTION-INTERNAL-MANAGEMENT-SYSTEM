import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Image,
  ScrollView,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  Check,
  AlertCircle,
  Mail,
  CheckCircle2,
  KeyRound,
} from 'lucide-react-native';

import { supabase } from '../../lib/supabase';
import { fetchUserRow } from '../../lib/auth';
import { colors, radius, spacing, typography, shadow } from '../../tokens';
import { AppPressable } from '../../components/common/AppPressable';
import Button from '../../components/common/Button';
import ModalShell from '../../components/common/ModalShell';
import { getLastLoginInfo, saveLastLoginInfo } from '../../utils/rememberMe';

export default function LoginScreen() {
  const insets = useSafeAreaInsets();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [emailFocused, setEmailFocused] = useState(false);
  const [passFocused, setPassFocused] = useState(false);

  // Forgot Password modal states
  const [forgotModalVisible, setForgotModalVisible] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);

  useEffect(() => {
    async function loadSavedData() {
      const info = await getLastLoginInfo();
      if (info) {
        if (info.email && info.rememberMe) {
          setEmail(info.email);
          setRememberMe(true);
        }
      }
    }
    loadSavedData();
  }, []);

  const handleLogin = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Please enter both email address and password.');
      return;
    }

    setErrorMessage(null);
    setLoading(true);

    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (signInError) {
        if (signInError.message.toLowerCase().includes('invalid login credentials')) {
          setErrorMessage('Invalid email or password. Please try again.');
        } else if (signInError.message.toLowerCase().includes('email not confirmed')) {
          setErrorMessage('Account email is not verified. Please contact an administrator.');
        } else {
          setErrorMessage(signInError.message);
        }
        return;
      }

      if (!data.user) {
        setErrorMessage('Sign in failed. Please try again.');
        return;
      }

      const userRow = await fetchUserRow(data.user.id);

      if (!userRow) {
        setErrorMessage('Account type could not be verified. Please contact an administrator.');
        await supabase.auth.signOut();
        return;
      }

      if (!userRow.is_active) {
        return;
      }

      const extractedFirstName = userRow.name?.trim().split(' ')[0] || '';

      try {
        await supabase.rpc('record_user_login');
      } catch {
        await supabase.from('users').update({ last_login_at: new Date().toISOString() }).eq('id', data.user.id);
      }

      await saveLastLoginInfo({
        email: trimmedEmail,
        firstName: extractedFirstName,
        rememberMe,
      });
    } catch (err: any) {
      console.error('[Login] Exception during sign in:', err);
      setErrorMessage('A network error occurred. Please check your connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = () => {
    setForgotEmail(email.trim());
    setForgotSent(false);
    setForgotError(null);
    setForgotModalVisible(true);
  };

  const handleSendResetEmail = async () => {
    const trimmed = forgotEmail.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setForgotError('Please enter a valid registered email address.');
      return;
    }

    setForgotLoading(true);
    setForgotError(null);

    try {
      const DEFAULT_RESET_URL = 'https://internalmanagement.digitalsolution.cc/reset-password';
      const redirectUrl = process.env.EXPO_PUBLIC_RESET_REDIRECT_URL || DEFAULT_RESET_URL;
      const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: redirectUrl,
      });
      if (error) {
        setForgotError(error.message || 'Failed to send password reset email.');
      } else {
        setForgotSent(true);
      }
    } catch (err: any) {
      setForgotError(err.message || 'A network error occurred. Please try again.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleContactAdmin = () => {
    Linking.openURL('mailto:admin@digitalsolution.com?subject=Account%20Inquiry').catch(() => {
      setErrorMessage('Please email admin@digitalsolution.com for assistance.');
    });
  };

  return (
    <KeyboardAvoidingView
      style={styles.rootContainer}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContainer,
          {
            paddingTop: Math.max(insets.top + 16, 32),
            paddingBottom: Math.max(insets.bottom + 24, 32),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.cardPanel}>
          {/* Clean Brand Lockup */}
          <View style={styles.brandHeader}>
            <View style={styles.logoBadge}>
              <Image
                source={require('../../../assets/logo.png')}
                style={styles.logoImage}
                resizeMode="contain"
              />
            </View>
            <Text style={styles.brandTitle}>Digital Solution</Text>
            <Text style={styles.brandSubtitle}>Sign in to continue to your account</Text>
          </View>

          {/* Inline Error Alert */}
          {errorMessage && (
            <View style={styles.errorBox} accessibilityLiveRegion="polite">
              <AlertCircle size={16} color={colors.error} style={styles.errorIcon} />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}

          {/* Form */}
          <View style={styles.formSection}>
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Email address</Text>
              <View style={[styles.inputContainer, emailFocused && styles.inputContainerFocused]}>
                <User size={17} color={colors.textMuted} style={styles.inputLeftIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="name@digitalsolution.com"
                  placeholderTextColor={colors.textMuted}
                  value={email}
                  onChangeText={(val) => {
                    setEmail(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  returnKeyType="next"
                  onFocus={() => setEmailFocused(true)}
                  onBlur={() => setEmailFocused(false)}
                  accessibilityLabel="Email address"
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Password</Text>
              <View style={[styles.inputContainer, passFocused && styles.inputContainerFocused]}>
                <Lock size={17} color={colors.textMuted} style={styles.inputLeftIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Enter your password"
                  placeholderTextColor={colors.textMuted}
                  value={password}
                  onChangeText={(val) => {
                    setPassword(val);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                  onFocus={() => setPassFocused(true)}
                  onBlur={() => setPassFocused(false)}
                  accessibilityLabel="Password"
                />
                <AppPressable
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.eyeButton}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  accessibilityState={{ checked: showPassword }}
                >
                  {showPassword ? (
                    <EyeOff size={18} color={colors.textSecondary} />
                  ) : (
                    <Eye size={18} color={colors.textSecondary} />
                  )}
                </AppPressable>
              </View>
            </View>

            {/* Options Row */}
            <View style={styles.optionsRow}>
              <AppPressable
                style={styles.rememberMeContainer}
                onPress={() => setRememberMe(!rememberMe)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: rememberMe }}
              >
                <View style={[styles.checkboxBox, rememberMe && styles.checkboxBoxChecked]}>
                  {rememberMe && <Check size={12} color={colors.textInverse} strokeWidth={3} />}
                </View>
                <Text style={styles.rememberMeText}>Remember me</Text>
              </AppPressable>

              <AppPressable
                style={styles.forgotBtn}
                onPress={handleForgotPassword}
                accessibilityRole="button"
              >
                <Text style={styles.forgotPasswordText}>Forgot password?</Text>
              </AppPressable>
            </View>

            <Button
              label={loading ? 'Signing in...' : 'Sign in'}
              onPress={handleLogin}
              loading={loading}
              variant="primary"
              style={styles.submitButton}
            />
          </View>

          {/* Footer */}
          <View style={styles.footerContainer}>
            <Text style={styles.footerNormalText}>Need an account? </Text>
            <AppPressable
              onPress={handleContactAdmin}
              style={styles.footerLinkBtn}
              accessibilityRole="link"
            >
              <Text style={styles.footerContactText}>Contact administrator</Text>
            </AppPressable>
          </View>
        </View>
      </ScrollView>

      {/* Forgot Password Sheet */}
      <ModalShell
        visible={forgotModalVisible}
        onClose={() => setForgotModalVisible(false)}
      >
        <View style={styles.modalHeaderRow}>
          <View style={styles.modalIconBox}>
            <KeyRound size={18} color={colors.accentText} />
          </View>
          <Text style={styles.modalTitle}>Reset password</Text>
        </View>

        {forgotSent ? (
          <View style={styles.modalSuccessView}>
            <View style={styles.successIconCircle}>
              <CheckCircle2 size={28} color={colors.success} />
            </View>
            <Text style={styles.successHeadline}>Reset link sent</Text>
            <Text style={styles.successDescription}>
              A password reset email has been sent to{' '}
              <Text style={styles.successEmailHighlight}>{forgotEmail}</Text>.
              Check your inbox and follow the link to choose a new password.
            </Text>
            <Button
              label="Back to Sign in"
              onPress={() => setForgotModalVisible(false)}
              variant="primary"
            />
          </View>
        ) : (
          <View style={styles.modalFormView}>
            <Text style={styles.modalSubtitle}>
              Enter your registered account email to receive a password reset link.
            </Text>

            {forgotError && (
              <View style={styles.modalErrorBox}>
                <AlertCircle size={16} color={colors.error} style={{ marginRight: spacing.xs }} />
                <Text style={styles.modalErrorText}>{forgotError}</Text>
              </View>
            )}

            <View style={styles.modalInputWrapper}>
              <Mail size={17} color={colors.textMuted} style={{ marginRight: spacing.sm }} />
              <TextInput
                style={styles.modalInput}
                placeholder="staff@digitalsolution.com"
                placeholderTextColor={colors.textMuted}
                value={forgotEmail}
                onChangeText={(t) => {
                  setForgotEmail(t);
                  if (forgotError) setForgotError(null);
                }}
                autoCapitalize="none"
                keyboardType="email-address"
                autoFocus
                accessibilityLabel="Recovery email address"
              />
            </View>

            <Button
              label={forgotLoading ? 'Sending...' : 'Send reset link'}
              onPress={handleSendResetEmail}
              loading={forgotLoading}
              variant="primary"
            />
            <Button
              label="Cancel"
              onPress={() => setForgotModalVisible(false)}
              disabled={forgotLoading}
              variant="secondary"
            />
          </View>
        )}
      </ModalShell>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
  },
  cardPanel: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xxl,
    ...shadow.card,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  logoBadge: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
    padding: 6,
  },
  logoImage: {
    width: 34,
    height: 34,
  },
  brandTitle: {
    ...typography.h1,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  brandSubtitle: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.errorBg,
    borderColor: colors.errorBorder,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.lg,
  },
  errorIcon: {
    marginRight: spacing.sm,
    marginTop: 2,
  },
  errorText: {
    ...typography.caption,
    color: colors.error,
    flex: 1,
  },
  formSection: {
    gap: spacing.md,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    ...typography.bodyBold,
    fontSize: 13,
    color: colors.textPrimary,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderControl,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    minHeight: 48,
  },
  inputContainerFocused: {
    borderColor: colors.accent,
    borderWidth: 1.5,
  },
  inputLeftIcon: {
    marginRight: spacing.sm,
  },
  input: {
    flex: 1,
    ...typography.body,
    color: colors.textPrimary,
    paddingVertical: spacing.sm,
  },
  eyeButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  optionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  rememberMeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: spacing.sm,
  },
  checkboxBox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.borderControl,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxBoxChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  rememberMeText: {
    ...typography.body,
    fontSize: 13,
    color: colors.textSecondary,
  },
  forgotBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  forgotPasswordText: {
    ...typography.bodyBold,
    fontSize: 13,
    color: colors.accentText,
  },
  submitButton: {
    marginTop: spacing.xs,
  },
  footerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xl,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerNormalText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  footerLinkBtn: {
    minHeight: 44,
    justifyContent: 'center',
  },
  footerContactText: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.accentText,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  modalIconBox: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    backgroundColor: colors.accentSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    ...typography.h3,
    color: colors.textPrimary,
  },
  modalSubtitle: {
    ...typography.body,
    color: colors.textSecondary,
  },
  modalFormView: {
    gap: spacing.md,
  },
  modalErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.errorBg,
    borderWidth: 1,
    borderColor: colors.errorBorder,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  modalErrorText: {
    ...typography.caption,
    color: colors.error,
    flex: 1,
  },
  modalInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderControl,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    minHeight: 48,
  },
  modalInput: {
    flex: 1,
    ...typography.body,
    color: colors.textPrimary,
    paddingVertical: spacing.sm,
  },
  modalSuccessView: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  successIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.successBg,
    borderWidth: 1,
    borderColor: colors.successBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  successHeadline: {
    ...typography.h3,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  successDescription: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  successEmailHighlight: {
    color: colors.textPrimary,
    fontWeight: '600',
  },
});
