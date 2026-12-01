import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import AppHeader from '../../components/common/AppHeader';
import Button from '../../components/common/Button';
import BottomSheet from '../../components/common/BottomSheet';
import { colors, radius, spacing, typography } from '../../tokens';
import { useAuth } from '../../context/AuthContext';
import { useBottomInsetPadding } from '../../hooks/useBottomInsetPadding';
import { useToast } from '../../context/ToastContext';
import { supabase } from '../../lib/supabase';
import {
  cleanPhoneNumber,
  MIN_RANKING_REVIEWS,
  TechnicianPerformanceRow,
} from '@repairshop/shared';
import { compressImage } from '../../utils/compressImage';
import { uploadFileToSupabaseStorage } from '../../utils/supabaseStorage';
import { ProfileInfoCard }     from '../../components/profile/ProfileInfoCard';
import { ProfilePasswordCard } from '../../components/profile/ProfilePasswordCard';
import { PhotoPickerModal }    from '../../components/profile/PhotoPickerModal';

export default function ProfileScreen() {
  const { session, user, displayName, role, signOut, refreshProfile } = useAuth();
  const bottomPadding = useBottomInsetPadding('nav');
  const { showToast } = useToast();

  const [state, setState] = React.useReducer(
    (prev: any, next: any) => ({ ...prev, ...next }),
    {
      logoutVisible: false,
      photoModalVisible: false,
      phone: '',
      email: session?.user?.email || '',
      avatarSignedUrl: null as string | null,
      avatarLoading: false,
      editingPhone: false,
      phoneInput: '',
      savingPhone: false,
      editingEmail: false,
      emailInput: '',
      savingEmail: false,
      oldPassword: '',
      newPassword: '',
      confirmPassword: '',
      showOldPass: false,
      showNewPass: false,
      showConfirmPass: false,
      changingPassword: false,
    }
  );

  const { logoutVisible, photoModalVisible, phone, email, avatarSignedUrl, avatarLoading, editingPhone, phoneInput, savingPhone, editingEmail, emailInput, savingEmail, oldPassword, newPassword, confirmPassword, showOldPass, showNewPass, showConfirmPass, changingPassword } = state;
  const [techPerformance, setTechPerformance] = useState<TechnicianPerformanceRow | null>(null);

  const fetchTechnicianPerformance = useCallback(async (cancelled = false) => {
    if (!user || role !== 'technician') return;
    try {
      const { data, error } = await supabase.rpc('get_technician_performance_stats', {
        p_technician_id: user.id,
        p_min_reviews: MIN_RANKING_REVIEWS,
      });
      if (cancelled || error || !data) return;
      const parsed = data as { technician?: TechnicianPerformanceRow | null };
      setTechPerformance(parsed.technician || null);
    } catch {
      // Non-fatal performance fetch error
    }
  }, [user, role]);

  const fetchUserProfile = useCallback(async (cancelled = false) => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from('users')
        .select('phone, email, avatar_url, avatar_drive_file_id')
        .eq('id', user.id)
        .single();
      if (cancelled) return;
      if (!error && data) {
        setState({ phone: data.phone || '' });
        if (data.email) setState({ email: data.email });
        const resolvedUrl = data.avatar_url || (data.avatar_drive_file_id ? `https://drive.google.com/uc?id=${data.avatar_drive_file_id}` : null);
        if (resolvedUrl) setState({ avatarSignedUrl: resolvedUrl });
      }
    } catch (err) { console.error('Error fetching user profile:', err); }
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    fetchUserProfile(cancelled);
    fetchTechnicianPerformance(cancelled);
    return () => { cancelled = true; };
  }, [fetchUserProfile, fetchTechnicianPerformance]);

  const handleSavePhone = async () => {
    if (!user) return;
    const cleaned = cleanPhoneNumber(phoneInput);
    if (!cleaned) { showToast({ title: 'Invalid Phone', message: 'Please enter a valid phone number.', type: 'error' }); return; }
    setState({ savingPhone: true });
    try {
      const { error } = await supabase.from('users').update({ phone: cleaned }).eq('id', user.id);
      if (error) throw error;
      setState({ phone: cleaned, editingPhone: false });
      await refreshProfile();
      showToast({ title: 'Phone Updated', message: 'Your phone number has been saved.', type: 'success' });
    } catch (err: any) {
      showToast({ title: 'Update Failed', message: err.message || 'Could not update phone number.', type: 'error' });
    } finally { setState({ savingPhone: false }); }
  };

  const handleSaveEmail = async () => {
    if (!user || !session?.user?.email) return;
    const trimmed = emailInput.trim();
    if (!trimmed || !trimmed.includes('@')) { showToast({ title: 'Invalid Email', message: 'Please enter a valid email address.', type: 'error' }); return; }
    setState({ savingEmail: true });
    try {
      const { error } = await supabase.auth.updateUser({ email: trimmed });
      if (error) throw error;
      await supabase.from('users').update({ email: trimmed }).eq('id', user.id);
      setState({ email: trimmed, editingEmail: false });
      await refreshProfile();
      showToast({ title: 'Confirmation Sent', message: 'Check your inbox and confirm your email change.', type: 'info' });
    } catch (err: any) {
      showToast({ title: 'Update Failed', message: err.message || 'Could not update email address.', type: 'error' });
    } finally { setState({ savingEmail: false }); }
  };

  const handleChangePassword = async () => {
    if (!session?.user?.email) return;
    if (!oldPassword || !newPassword || !confirmPassword) { showToast({ title: 'Missing Fields', message: 'Please fill in all password fields.', type: 'error' }); return; }
    if (newPassword !== confirmPassword) { showToast({ title: 'Password Mismatch', message: 'New password and confirm password do not match.', type: 'error' }); return; }
    if (newPassword.length < 8) { showToast({ title: 'Weak Password', message: 'New password must be at least 8 characters long.', type: 'error' }); return; }
    setState({ changingPassword: true });
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email: session.user.email, password: oldPassword });
      if (authError) { showToast({ title: 'Verification Failed', message: 'Incorrect old password.', type: 'error' }); setState({ changingPassword: false }); return; }
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      setState({ oldPassword: '', newPassword: '', confirmPassword: '' });
      showToast({ title: 'Success', message: 'Your password has been changed.', type: 'success' });
    } catch (err: any) {
      showToast({ title: 'Password Change Failed', message: err.message || 'Could not change password.', type: 'error' });
    } finally { setState({ changingPassword: false }); }
  };

  const handleSelectImage = async () => {
    setState({ photoModalVisible: false });
    if (!user) return;
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) { 
        showToast({ title: 'Permission Denied', message: 'Camera permission is required.', type: 'error' }); 
        return; 
      }
      const result = await ImagePicker.launchCameraAsync({ 
        cameraType: ImagePicker.CameraType.front,
        allowsEditing: true, 
        aspect: [1, 1], 
        quality: 0.8 
      });
      if (result.canceled || !result.assets[0]?.uri) return;
      setState({ avatarLoading: true });
      
      const compressedUri = await compressImage(result.assets[0].uri);
      const fileName = `${user.id}_${Date.now()}.jpg`;

      const avatarUrl = await uploadFileToSupabaseStorage(
        'avatars',
        fileName,
        compressedUri,
        'image/jpeg'
      );

      const { error: dbErr } = await supabase
        .from('users')
        .update({ avatar_url: avatarUrl })
        .eq('id', user.id);

      if (dbErr) throw dbErr;

      setState({ avatarSignedUrl: avatarUrl });
      await refreshProfile();
      showToast({ title: 'Success', message: 'Profile picture updated successfully.', type: 'success' });
    } catch (err: any) {
      console.error('Avatar upload failed:', err);
      showToast({ title: 'Upload Failed', message: err.message || 'Could not update profile picture.', type: 'error' });
    } finally {
      setState({ avatarLoading: false });
    }
  };

  const confirmLogout = async () => {
    setState({ logoutVisible: false });
    try { await signOut(); } catch (err) { console.error('Logout error', err); }
  };

  return (
    <View style={styles.container}>
      <AppHeader title="Profile" showBack={true} />

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPadding + spacing.xl }]}>

        <ProfileInfoCard
          avatarSignedUrl={avatarSignedUrl}
          avatarLoading={avatarLoading}
          displayName={displayName || 'Staff Member'}
          role={role || ''}
          phone={phone}
          email={email}
          editingPhone={editingPhone}
          editingEmail={editingEmail}
          phoneInput={phoneInput}
          emailInput={emailInput}
          savingPhone={savingPhone}
          savingEmail={savingEmail}
          onPressAvatarEdit={() => setState({ photoModalVisible: true })}
          onChangePhone={(v) => setState({ phoneInput: v })}
          onChangeEmail={(v) => setState({ emailInput: v })}
          onStartEditPhone={() => { setState({ phoneInput: phone, editingPhone: true }); }}
          onStartEditEmail={() => { setState({ emailInput: email, editingEmail: true }); }}
          onCancelEditPhone={() => setState({ editingPhone: false })}
          onCancelEditEmail={() => setState({ editingEmail: false })}
          onSavePhone={handleSavePhone}
          onSaveEmail={handleSaveEmail}
        />

        {role === 'technician' && (
          <View style={styles.perfCard}>
            <Text style={styles.sectionTitle}>My Performance</Text>
            <View style={styles.perfGrid}>
              <View style={styles.perfTile}>
                <Text style={styles.perfLabel}>Avg Rating</Text>
                <Text style={styles.perfValue}>
                  {techPerformance && techPerformance.feedback_count > 0
                    ? `${techPerformance.avg_technician_rating.toFixed(2)} ★`
                    : '—'}
                </Text>
              </View>
              <View style={styles.perfTile}>
                <Text style={styles.perfLabel}>Score</Text>
                <Text style={styles.perfValue}>
                  {techPerformance && techPerformance.feedback_count > 0
                    ? `${techPerformance.performance_score.toFixed(1)}%`
                    : '—'}
                </Text>
              </View>
              <View style={styles.perfTile}>
                <Text style={styles.perfLabel}>Feedback Count</Text>
                <Text style={styles.perfValue}>{techPerformance?.feedback_count ?? 0}</Text>
              </View>
              <View style={styles.perfTile}>
                <Text style={styles.perfLabel}>Completed Jobs</Text>
                <Text style={styles.perfValue}>{techPerformance?.completed_jobs ?? 0}</Text>
              </View>
            </View>
            <Text style={styles.perfHint}>
              Top ranking qualification requires at least {MIN_RANKING_REVIEWS} customer reviews.
            </Text>
          </View>
        )}

        <Text style={styles.sectionTitle}>Change Password</Text>
        <ProfilePasswordCard
          oldPassword={oldPassword} newPassword={newPassword} confirmPassword={confirmPassword}
          showOldPass={showOldPass} showNewPass={showNewPass} showConfirmPass={showConfirmPass}
          changingPassword={changingPassword}
          onChangeOld={(v) => setState({ oldPassword: v })} onChangeNew={(v) => setState({ newPassword: v })} onChangeConfirm={(v) => setState({ confirmPassword: v })}
          onToggleOld={() => setState({ showOldPass: !showOldPass })}
          onToggleNew={() => setState({ showNewPass: !showNewPass })}
          onToggleConfirm={() => setState({ showConfirmPass: !showConfirmPass })}
          onSubmit={handleChangePassword}
        />

        <Button label="Log Out" variant="destructive" onPress={() => setState({ logoutVisible: true })} style={styles.logoutBtn} />
      </ScrollView>

      <PhotoPickerModal
        visible={photoModalVisible}
        onCamera={() => handleSelectImage()}
        onClose={() => setState({ photoModalVisible: false })}
      />

      <BottomSheet visible={logoutVisible} onClose={() => setState({ logoutVisible: false })}>
        <Text style={{ ...typography.h2, marginBottom: spacing.sm }}>Log Out</Text>
        <Text style={{ ...typography.body, color: colors.textSecondary, marginBottom: spacing.xl }}>
          Are you sure you want to log out of Digital Solution?
        </Text>
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Button label="Cancel" variant="secondary" onPress={() => setState({ logoutVisible: false })} style={{ flex: 1 }} />
          <Button label="Log Out" onPress={confirmLogout} style={{ flex: 1, backgroundColor: colors.accentRed }} />
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scrollContent: { paddingTop: spacing.lg, paddingHorizontal: spacing.lg },
  sectionTitle: { ...typography.h3, color: colors.textPrimary, marginBottom: spacing.md },
  logoutBtn: { marginTop: spacing.xs },
  perfCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  perfGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  perfTile: {
    width: '48%',
    backgroundColor: colors.backgroundAlt,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  perfLabel: { ...typography.caption, color: colors.textSecondary },
  perfValue: { ...typography.h3, color: colors.textPrimary, marginTop: spacing.xs },
  perfHint: { ...typography.caption, color: colors.textMuted, marginTop: spacing.sm },
});
