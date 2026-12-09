import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, StyleProp, ViewStyle, Alert, ActivityIndicator, TextInput } from 'react-native';
import { AppPressable } from '../common/AppPressable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { MapPin, MessageCircle, Navigation, Phone } from 'lucide-react-native';
import { Job, JobType } from '../../types/job';
import {
  canEditJobVisitType,
  formatDate,
  formatFieldOrFallback,
  formatTime,
  resolveJobCustomerDetails,
} from '@repairshop/shared';
import { openWhatsAppChat } from '../../utils/openWhatsAppChat';
import { openAddressInMaps, openPhoneDialer } from '../../utils/customerContactActions';
import AppHeader from '../common/AppHeader';
import SectionLabel from '../common/SectionLabel';
import DetailRow from '../common/DetailRow';
import StatusBadge from './StatusBadge';
import PriorityBadge from './PriorityBadge';
import SegmentedControl from '../shared/SegmentedControl';
import BottomSheet from '../common/BottomSheet';
import Button from '../common/Button';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { supabase } from '../../lib/supabase';
import { mapErrorToUserMessage } from '../../utils/errorMessages';
import { ANIM, colors, radius, spacing, shadow, getStatusCard, typography, BOTTOM_TAB_HEIGHT } from '../../tokens';
import { useBottomInsetPadding } from '../../hooks/useBottomInsetPadding';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export interface JobDetailShellProps {
  job: Job;
  feedbackMessage?: string | null;
  allowVisitTypeEdit?: boolean;
  onJobUpdated?: () => void;
  children?: React.ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
}

export default function JobDetailShell({
  job,
  feedbackMessage,
  allowVisitTypeEdit = false,
  onJobUpdated,
  children,
  contentContainerStyle,
}: JobDetailShellProps) {
  const insets = useSafeAreaInsets();
  const bottomPadding = useBottomInsetPadding('nav');
  const reducedMotion = useReducedMotion();
  const { role } = useAuth();
  const { showToast } = useToast();
  const [savingVisitType, setSavingVisitType] = useState(false);
  const [overrideSheetVisible, setOverrideSheetVisible] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [overrideSubmitting, setOverrideSubmitting] = useState(false);

  const canEditVisitType = allowVisitTypeEdit && canEditJobVisitType(role, job?.status);
  const canAdminOverridePin =
    allowVisitTypeEdit &&
    role === 'admin' &&
    job?.job_type === 'Onsite' &&
    job?.status !== 'Delivered' &&
    Boolean(job?.onsite_arrival_at || job?.onsite_arrival_selfie_id) &&
    Boolean(job?.onsite_completion_at || job?.onsite_completion_selfie_id) &&
    !job?.onsite_pin_verified_at &&
    !job?.onsite_pin_override_at;

  const handleAdminOverridePin = async () => {
    const cleanReason = overrideReason.trim();
    if (cleanReason.length < 5) {
      showToast({ title: 'Reason Required', message: 'Enter at least 5 characters.', type: 'error' });
      return;
    }
    try {
      setOverrideSubmitting(true);
      const { data, error } = await supabase.functions.invoke('onsite-completion-pin', {
        body: { action: 'admin_override', jobId: job.id, reason: cleanReason },
      });
      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || 'Override failed');
      }
      showToast({ title: 'PIN Overridden', message: 'Customer completion PIN overridden.', type: 'success' });
      setOverrideSheetVisible(false);
      setOverrideReason('');
      onJobUpdated?.();
    } catch (err: any) {
      showToast({ title: 'Override Failed', message: mapErrorToUserMessage(err), type: 'error' });
    } finally {
      setOverrideSubmitting(false);
    }
  };

  const handleVisitTypeSelect = (nextValue: string) => {
    const nextType = nextValue as JobType;
    if (savingVisitType || !job || nextType === job.job_type) return;
    if (!canEditJobVisitType(role, job.status)) return;

    const note =
      nextType === 'Onsite'
        ? 'Remaining onsite steps (arrival/completion selfie checks) will apply from now on.'
        : 'Any pending unused onsite completion PIN will be cleared.';

    Alert.alert(
      'Change Visit Type',
      `Switch ${job.job_code} from ${job.job_type} to ${nextType}?\n\n${note}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: `Switch to ${nextType}`,
          onPress: async () => {
            try {
              setSavingVisitType(true);
              const { error } = await supabase
                .from('jobs')
                .update({ job_type: nextType })
                .eq('id', job.id);
              if (error) throw error;
              showToast({
                title: 'Visit Type Updated',
                message: `Changed to ${nextType}.`,
                type: 'success',
              });
              onJobUpdated?.();
            } catch (err: any) {
              showToast({
                title: 'Update Failed',
                message: mapErrorToUserMessage(err),
                type: 'error',
              });
            } finally {
              setSavingVisitType(false);
            }
          },
        },
      ]
    );
  };
  
  const { fill, ink } = getStatusCard(job?.status || 'Received');
  const customerDetails = resolveJobCustomerDetails(job);

  const handleCallCustomer = async () => {
    const res = await openPhoneDialer(customerDetails.phone);
    if (!res.success) {
      showToast({ title: 'Call Unavailable', message: res.error || 'Could not start phone call.', type: 'error' });
    }
  };

  const handleWhatsAppCustomer = async () => {
    if (!customerDetails.phone) return;
    const customerLabel = customerDetails.name || 'Customer';
    const draft = `Hello ${customerLabel}, this is regarding service job ${job.job_code}.`;
    const res = await openWhatsAppChat(customerDetails.phone, draft);
    if (!res.success) {
      showToast({ title: 'WhatsApp Error', message: res.error || 'Could not open WhatsApp.', type: 'error' });
    }
  };

  const handleOpenMaps = async () => {
    const res = await openAddressInMaps(customerDetails.address);
    if (!res.success) {
      showToast({ title: 'Maps Unavailable', message: res.error || 'Could not open Maps.', type: 'error' });
    }
  };

  return (
    <View style={styles.container}>
      <AppHeader title={job?.job_code || 'Job Details'} showBack={true} />

      {/* Sticky Pastel status header */}
      <View style={[styles.statusHeader, { backgroundColor: fill }]}>
        <Text style={[styles.statusJobCode, { color: colors.textPrimary }]}>{job?.job_code || ''}</Text>
        <View style={styles.badgeRow}>
          <StatusBadge status={job?.status || 'Received'} isUrgent={job?.priority === 'Urgent' && job?.status !== 'Completed'} />
          {job.priority !== 'Urgent' && job.priority !== 'Normal' && (
            <PriorityBadge priority={job.priority} />
          )}
          {job.job_type === 'Onsite' && (
            <View style={[styles.typeBadge, { backgroundColor: ink + '1C' }]}>
              <Navigation size={11} color={colors.textPrimary} />
              <Text style={[styles.typeBadgeText, { color: colors.textPrimary }]}>Onsite</Text>
            </View>
          )}
        </View>
        {job.completed_at && (
          <Text style={[styles.completedAt, { color: ink + 'B3' }]}>
            Completed {formatDate(job.completed_at)} at {formatTime(job.completed_at)}
          </Text>
        )}
      </View>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: bottomPadding }, contentContainerStyle]}>
        
        {/* Feedback strip */}
        {feedbackMessage && (
          <Animated.View entering={reducedMotion ? undefined : FadeInUp.duration(ANIM.duration_standard)} style={styles.feedbackStrip}>
            <Text style={styles.feedbackText}>{feedbackMessage}</Text>
          </Animated.View>
        )}

        {/* Customer Details */}
        <SectionLabel title="CUSTOMER DETAILS" />
        <View style={styles.card}>
          <DetailRow label="Job Ref" value={formatFieldOrFallback(job.job_code)} showDivider />
          <DetailRow
            label="Name"
            value={formatFieldOrFallback(customerDetails.name)}
            valueColor={!customerDetails.name ? colors.textMuted : undefined}
            showDivider
          />
          <View style={styles.phoneSection}>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Primary Phone</Text>
              {customerDetails.phone ? (
                <AppPressable
                  style={styles.phoneTextPressable}
                  onPress={handleCallCustomer}
                  accessibilityRole="button"
                  accessibilityLabel={`Call ${customerDetails.name || 'customer'}`}
                >
                  <Text style={[styles.rowValueText, styles.link, { color: colors.statusInProgressFg }]}>
                    {customerDetails.phone}
                  </Text>
                </AppPressable>
              ) : (
                <Text style={[styles.rowValueText, styles.mutedText]}>Not provided</Text>
              )}
            </View>
            {customerDetails.phone ? (
              <View style={styles.contactActionsRow}>
                <AppPressable
                  style={[styles.contactActionBtn, styles.callActionBtn]}
                  onPress={handleCallCustomer}
                  accessibilityRole="button"
                  accessibilityLabel="Call customer"
                >
                  <Phone size={15} color={colors.primary} />
                  <Text style={styles.callActionBtnText}>Call</Text>
                </AppPressable>
                <AppPressable
                  style={[styles.contactActionBtn, styles.whatsappActionBtn]}
                  onPress={handleWhatsAppCustomer}
                  accessibilityRole="button"
                  accessibilityLabel="Message customer on WhatsApp"
                >
                  <MessageCircle size={15} color={colors.statusCompletedFg} />
                  <Text style={styles.whatsappActionBtnText}>WhatsApp</Text>
                </AppPressable>
              </View>
            ) : null}
          </View>
          <View style={styles.divider} />
          <DetailRow
            label="Email"
            value={formatFieldOrFallback(customerDetails.email)}
            valueColor={!customerDetails.email ? colors.textMuted : undefined}
            showDivider
          />
          <View style={styles.addressSection}>
            <Text style={styles.addressLabel}>Address</Text>
            <Text style={[styles.addressText, !customerDetails.address && styles.mutedText]}>
              {formatFieldOrFallback(customerDetails.address)}
            </Text>
            {customerDetails.address ? (
              <AppPressable
                style={styles.mapsActionBtn}
                onPress={handleOpenMaps}
                accessibilityRole="button"
                accessibilityLabel="Open customer address in Maps"
              >
                <MapPin size={15} color={colors.primary} />
                <Text style={styles.mapsActionBtnText}>Open in Maps</Text>
              </AppPressable>
            ) : null}
          </View>
        </View>

        {/* Device & Issue */}
        <SectionLabel title="DEVICE & ISSUE" />
        <View style={[styles.card, styles.cardSpaced]}>
          <DetailRow label="Device" value={formatFieldOrFallback(job.device_type_id)} showDivider />
          <DetailRow
            label="Serial No."
            value={formatFieldOrFallback(job.serial_number)}
            valueColor={!job.serial_number ? colors.textMuted : undefined}
            showDivider
          />
          {canEditVisitType ? (
            <View style={{ paddingVertical: spacing.xs }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xs }}>
                <Text style={styles.rowLabel}>Visit Type</Text>
                {savingVisitType && <ActivityIndicator size="small" color={colors.primary} />}
              </View>
              <SegmentedControl
                options={[
                  { label: 'Inhouse', value: 'Inhouse' },
                  { label: 'Onsite', value: 'Onsite' },
                ]}
                selectedValue={job.job_type}
                onValueChange={handleVisitTypeSelect}
              />
            </View>
          ) : (
            <DetailRow label="Visit Type" value={formatFieldOrFallback(job.job_type)} />
          )}
          <Text style={styles.subLabel}>Reported Issue</Text>
          <View style={styles.box}>
            <Text style={[styles.boxText, !job.reported_issue?.trim() && styles.mutedText]}>
              {formatFieldOrFallback(job.reported_issue)}
            </Text>
          </View>
          {job.items_received?.trim() ? (
            <>
              <Text style={styles.subLabel}>Items Received</Text>
              <View style={styles.box}>
                <Text style={styles.boxText}>{job.items_received.trim()}</Text>
              </View>
            </>
          ) : null}
          <Text style={styles.subLabel}>Job Notes / Special Instructions</Text>
          <View style={styles.box}>
            <Text style={[styles.boxText, !job.remarks?.trim() && styles.mutedText]}>
              {formatFieldOrFallback(job.remarks)}
            </Text>
          </View>
        </View>

        {allowVisitTypeEdit && job.job_type === 'Onsite' && (
          <>
            <SectionLabel title="ONSITE VERIFICATION" />
            <View style={[styles.card, styles.cardSpaced]}>
              <DetailRow
                label="Arrival Selfie"
                value={job.onsite_arrival_at ? `Captured ${formatTime(job.onsite_arrival_at)}` : 'Pending'}
                showDivider
              />
              <DetailRow
                label="Completion Selfie"
                value={job.onsite_completion_at ? `Captured ${formatTime(job.onsite_completion_at)}` : 'Pending'}
                showDivider
              />
              <DetailRow
                label="Completion PIN"
                value={
                  job.onsite_pin_verified_at
                    ? `Verified ${formatTime(job.onsite_pin_verified_at)}`
                    : job.onsite_pin_override_at
                      ? 'Admin Overridden'
                      : 'Pending'
                }
              />
              {canAdminOverridePin && (
                <View style={{ marginTop: spacing.md }}>
                  <Button
                    label="Override Completion PIN"
                    variant="secondary"
                    onPress={() => setOverrideSheetVisible(true)}
                  />
                </View>
              )}
            </View>
          </>
        )}

        {/* Custom Role Content */}
        {children}

      </ScrollView>

      <BottomSheet visible={overrideSheetVisible} onClose={() => !overrideSubmitting && setOverrideSheetVisible(false)}>
        <Text style={{ ...typography.h2, marginBottom: spacing.xs }}>Override Completion PIN</Text>
        <Text style={{ ...typography.caption, color: colors.textSecondary, marginBottom: spacing.md }}>
          Use only when the customer cannot share the WhatsApp PIN. This action is audited.
        </Text>
        <TextInput
          style={[styles.box, styles.boxText, { minHeight: 80, textAlignVertical: 'top', marginBottom: spacing.md }]}
          placeholder="Enter override reason (min 5 chars)..."
          placeholderTextColor={colors.textMuted}
          value={overrideReason}
          onChangeText={setOverrideReason}
          multiline
          editable={!overrideSubmitting}
        />
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Button
            label="Cancel"
            variant="secondary"
            onPress={() => setOverrideSheetVisible(false)}
            disabled={overrideSubmitting}
            style={{ flex: 1 }}
          />
          <Button
            label="Confirm Override"
            onPress={handleAdminOverridePin}
            loading={overrideSubmitting}
            disabled={overrideSubmitting || overrideReason.trim().length < 5}
            style={{ flex: 1.4 }}
          />
        </View>
      </BottomSheet>
    </View>
  );
}


const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flexGrow: 1,
  },
  statusHeader: {
    padding: spacing.xl,
    gap: spacing.sm,
  },
  statusJobCode: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  typeBadgeText: {
    ...typography.label,
    fontSize: 10,
  },
  completedAt: {
    ...typography.caption,
    marginTop: spacing.xs,
  },
  feedbackStrip: {
    backgroundColor: colors.statusCompletedBg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  feedbackText: {
    ...typography.caption,
    color: colors.statusCompletedFg,
    fontWeight: '600',
  },
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  // Extra top margin between consecutive cards (e.g. Customer -> Device & Issue)
  cardSpaced: {
    marginBottom: spacing.md,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  rowLabel: {
    ...typography.caption,
    color: colors.textSecondary,
    flex: 1,
  },
  rowValueText: {
    ...typography.bodyBold,
    color: colors.textPrimary,
    flex: 2,
    textAlign: 'right',
  },
  link: {
    textDecorationLine: 'underline',
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.xs,
  },
  subLabel: {
    ...typography.label,
    color: colors.textMuted,
    marginTop: spacing.base,
    marginBottom: spacing.xs,
  },
  box: {
    backgroundColor: colors.backgroundAlt,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  boxText: {
    ...typography.body,
    color: colors.textPrimary,
  },
  mutedText: {
    color: colors.textMuted,
  },
  phoneSection: {
    paddingVertical: spacing.xs,
    gap: spacing.xs,
  },
  phoneTextPressable: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'flex-end',
    flex: 2,
  },
  contactActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  contactActionBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  callActionBtn: {
    backgroundColor: colors.tintBlue,
    borderColor: colors.primary + '33',
  },
  callActionBtnText: {
    ...typography.bodyBold,
    fontSize: 13,
    color: colors.primary,
  },
  whatsappActionBtn: {
    backgroundColor: colors.statusCompletedBg,
    borderColor: colors.statusCompletedFg + '33',
  },
  whatsappActionBtnText: {
    ...typography.bodyBold,
    fontSize: 13,
    color: colors.statusCompletedFg,
  },
  addressSection: {
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  addressLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  addressText: {
    ...typography.body,
    color: colors.textPrimary,
    lineHeight: 20,
  },
  mapsActionBtn: {
    marginTop: spacing.xs,
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary + '33',
    backgroundColor: colors.tintBlue,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  mapsActionBtnText: {
    ...typography.bodyBold,
    fontSize: 13,
    color: colors.primary,
  },
});
