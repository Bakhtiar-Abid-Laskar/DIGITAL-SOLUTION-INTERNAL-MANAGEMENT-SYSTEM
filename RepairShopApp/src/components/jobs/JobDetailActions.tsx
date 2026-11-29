import React, { useState } from 'react';
import { View, StyleSheet, Text, StyleProp, ViewStyle } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Printer, MessageCircle } from 'lucide-react-native';

import { AppPressable } from '../common/AppPressable';
import Button from '../common/Button';
import SectionLabel from '../common/SectionLabel';
import { colors, radius, spacing, typography } from '../../tokens';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { printJobCard } from '../../lib/jobCardService';
import { openWhatsAppChat } from '../../utils/openWhatsAppChat';
import { buildWhatsAppMessage, canPerformJobAction, resolveJobBillingState, WhatsAppEventType } from '@repairshop/shared';
import { Job, JobMaterial } from '../../types/job';

export interface ExistingInvoiceSummary {
  id: string;
  invoice_code?: string | null;
  grand_total?: number | string | null;
  amount_paid?: number | string | null;
  status?: string | null;
}

export interface JobDetailActionsProps {
  job: Job;
  materials?: JobMaterial[];
  existingInvoice?: ExistingInvoiceSummary | null;
  style?: StyleProp<ViewStyle>;
}

/**
 * Unified Actions component for Job Details screen.
 * Used by Admin and Receptionist, driven by single permission map.
 * Respects existing invoice status (showing 'View Bill' vs 'Generate Bill').
 */
export default function JobDetailActions({
  job,
  materials = [],
  existingInvoice,
  style,
}: JobDetailActionsProps) {
  const navigation = useNavigation<any>();
  const { role } = useAuth();
  const { showToast } = useToast();
  const [printing, setPrinting] = useState(false);

  const canPrint = canPerformJobAction(role, 'print_job_card');
  const canWhatsApp = canPerformJobAction(role, 'whatsapp');
  const canBill = canPerformJobAction(role, 'billing');

  const billingState = resolveJobBillingState(!!existingInvoice?.id, job?.status);

  // If role is not allowed any action (e.g. Technician), render nothing
  if (!canPrint && !canWhatsApp && !canBill) {
    return null;
  }

  const handlePrint = async () => {
    if (!job) return;
    try {
      setPrinting(true);
      await printJobCard({
        jobId: job.id,
        preloadedJob: job,
        materials: materials,
      });
    } catch (err: any) {
      showToast({
        title: 'Print Failed',
        message: err?.message || 'Failed to print Job Card',
        type: 'error',
      });
    } finally {
      setPrinting(false);
    }
  };

  const handleWhatsApp = async () => {
    if (!job) return;
    if (!job.customer_contact || !job.customer_contact.trim()) {
      showToast({
        title: 'Missing Contact',
        message: 'No contact number available for this customer.',
        type: 'info',
      });
      return;
    }

    const grandTotal = existingInvoice?.grand_total ? Number(existingInvoice.grand_total) : undefined;
    const balanceDue = grandTotal && grandTotal > 0
      ? Math.max(0, grandTotal - Number(existingInvoice?.amount_paid || 0))
      : undefined;

    const msg = buildWhatsAppMessage(WhatsAppEventType.READY_FOR_PICKUP, {
      customerName: job.customer_name,
      jobCode: job.job_code,
      device: job.device_type_id || (job as any).device_type,
      grandTotal,
      balanceDue,
    });
    const res = await openWhatsAppChat(job.customer_contact, msg);
    if (!res.success) {
      showToast({
        title: 'WhatsApp Error',
        message: res.error || 'Could not open WhatsApp.',
        type: 'error',
      });
    }
  };

  const handleBilling = () => {
    if (!job) return;
    navigation.navigate('Billing', { jobId: job.id });
  };

  return (
    <View style={[styles.container, style]}>
      <SectionLabel title="ACTIONS" />
      <View style={styles.actionBlock}>
        {(canPrint || canWhatsApp) && (
          <View style={styles.secondaryActions}>
            {canPrint && (
              <AppPressable
                style={[styles.secondaryBtn, printing && styles.btnDisabled]}
                onPress={handlePrint}
                disabled={printing}
                accessibilityRole="button"
                accessibilityLabel="Print Job Card"
              >
                <Printer size={18} color={colors.textPrimary} />
                <Text style={styles.secondaryBtnText}>
                  {printing ? 'Printing...' : 'Job Card'}
                </Text>
              </AppPressable>
            )}

            {canWhatsApp && (
              <AppPressable
                style={styles.secondaryBtn}
                onPress={handleWhatsApp}
                accessibilityRole="button"
                accessibilityLabel="Send WhatsApp Message"
              >
                <MessageCircle size={18} color={colors.textPrimary} />
                <Text style={styles.secondaryBtnText}>WhatsApp</Text>
              </AppPressable>
            )}
          </View>
        )}

        {canBill && (
          <Button
            label={billingState.buttonLabel}
            onPress={handleBilling}
            variant={billingState.buttonVariant}
            disabled={billingState.disabled}
            style={styles.primaryBtn}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: spacing.xs,
  },
  actionBlock: {
    paddingHorizontal: spacing.lg,
    marginTop: spacing.sm,
  },
  secondaryActions: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    height: 52,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  secondaryBtnText: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
  primaryBtn: {
    height: 52,
    width: '100%',
  },
});
