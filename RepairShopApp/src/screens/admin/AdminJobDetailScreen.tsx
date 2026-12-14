import React, { useCallback, useState } from 'react';
import { View, StyleSheet, Text } from 'react-native';
import { AppPressable } from '../../components/common/AppPressable';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { ChevronRight } from 'lucide-react-native';

import { supabase } from '../../lib/supabase';
import { Job, JobMaterial } from '../../types/job';
import { mapErrorToUserMessage } from '../../utils/errorMessages';
import { POSTGREST_EXCLUDED_INVOICE_STATUS_LIST } from '@repairshop/shared';
import { useRealtimeSubscription } from '../../hooks/useRealtimeSubscription';

import JobDetailShell from '../../components/jobs/JobDetailShell';
import JobDetailActions, { ExistingInvoiceSummary } from '../../components/jobs/JobDetailActions';
import SectionLabel from '../../components/common/SectionLabel';
import TechnicianPicker from '../../components/jobs/TechnicianPicker';
import { SkeletonList } from '../../components/common/SkeletonCard';
import ErrorState from '../../components/common/ErrorState';
import LineItemTable from '../../components/shared/LineItemTable';
import AppHeader from '../../components/common/AppHeader';
import { colors, radius, spacing, shadow, typography } from '../../tokens';
import { useToast } from '../../context/ToastContext';

export default function AdminJobDetailScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const jobId = route.params?.jobId;
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [job, setJob] = useState<(Job & { technician_name?: string }) | null>(null);
  const [materials, setMaterials] = useState<JobMaterial[]>([]);
  const [existingInvoice, setExistingInvoice] = useState<ExistingInvoiceSummary | null>(null);
  const [showTechPicker, setShowTechPicker] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const fetchJobDetails = async () => {
    try {
      setLoading(true);
      setError(null);

      const { data: jobData, error: jobError } = await supabase
        .from('jobs')
        .select('*, technician:technician_id(name), customer:customers(id, name, phone, email, address)')
        .eq('id', jobId)
        .single();

      if (jobError) throw jobError;

      const { data: jobTechsData, error: jtError } = await supabase
        .from('job_technicians')
        .select('*, technician:users!job_technicians_technician_id_fkey(name)')
        .eq('job_id', jobId);

      if (jtError) throw jtError;

      const allTechNames = [
        jobData.technician?.name,
        ...(jobTechsData || []).map((jt: any) => jt.technician?.name),
      ].filter(Boolean);

      const uniqueTechNames = Array.from(new Set(allTechNames)).join(', ');

      setJob({ ...jobData, technician_name: uniqueTechNames || 'Unassigned' });

      const { data: matsData, error: matsError } = await supabase
        .from('job_materials')
        .select('*')
        .eq('job_id', jobId);

      if (matsError) throw matsError;
      setMaterials(matsData || []);

      // Check if an active invoice already exists for this job (exclude cancelled/amended)
      const { data: invData } = await supabase
        .from('invoices')
        .select('id, invoice_code, grand_total, amount_paid, status')
        .eq('job_id', jobId)
        .not('status', 'in', POSTGREST_EXCLUDED_INVOICE_STATUS_LIST)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      setExistingInvoice(invData || null);
    } catch (err: any) {
      setError(mapErrorToUserMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useRealtimeSubscription('jobs', fetchJobDetails, jobId ? `id=eq.${jobId}` : undefined);
  useRealtimeSubscription('job_materials', fetchJobDetails, jobId ? `job_id=eq.${jobId}` : undefined);
  useRealtimeSubscription('invoices', fetchJobDetails, jobId ? `job_id=eq.${jobId}` : undefined);

  useFocusEffect(
    useCallback(() => {
      fetchJobDetails();
    }, [jobId])
  );

  const handleReassign = async (technicianIds: string[]) => {
    try {
      const primaryId = technicianIds.length > 0 ? technicianIds[0] : null;

      const { error: updateError } = await supabase
        .from('jobs')
        .update({ technician_id: primaryId })
        .eq('id', jobId);

      if (updateError) throw updateError;

      // Clear old secondary techs
      await supabase.from('job_technicians').delete().eq('job_id', jobId);

      // Insert new secondary techs
      if (technicianIds.length > 1) {
        const additionalTechs = technicianIds.slice(1).map((id) => ({
          job_id: jobId,
          technician_id: id,
        }));
        const { error: additionalError } = await supabase.from('job_technicians').insert(additionalTechs);
        if (additionalError) throw additionalError;
      }

      setFeedbackMsg('Technician reassigned successfully.');
      setTimeout(() => setFeedbackMsg(null), 3000);
      fetchJobDetails();
    } catch (err: any) {
      showToast({ title: 'Reassign Failed', message: mapErrorToUserMessage(err), type: 'error' });
    }
  };

  const lineItems = React.useMemo(
    () =>
      materials.map((m) => ({
        id: m.id,
        name: m.material_name,
        qty: m.quantity,
        cost: m.total_cost / (m.quantity || 1),
      })),
    [materials]
  );

  if (loading)
    return (
      <View style={styles.container}>
        <AppHeader title="Job Details" showBack={true} />
        <SkeletonList count={3} />
      </View>
    );

  if (error || !job)
    return (
      <View style={styles.container}>
        <AppHeader title="Error" showBack={true} />
        <ErrorState message={error || 'Job not found'} onRetry={fetchJobDetails} />
      </View>
    );

  return (
    <View style={styles.container}>
      <JobDetailShell
        job={job}
        feedbackMessage={feedbackMsg}
        allowVisitTypeEdit
        onJobUpdated={fetchJobDetails}
      >
        {/* Materials */}
        <SectionLabel title="MATERIALS" />
        <View style={{ marginHorizontal: spacing.lg }}>
          {lineItems.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.mutedText}>No materials logged.</Text>
            </View>
          ) : (
            <LineItemTable items={lineItems} editable={false} />
          )}
        </View>

        {/* Technician reassignment */}
        <SectionLabel title="ASSIGNED TECHNICIAN" />
        <AppPressable
          style={[styles.card, styles.techCard, { marginBottom: spacing.lg }]}
          onPress={() => setShowTechPicker(true)}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.rowLabel}>Technician</Text>
            <Text style={[styles.rowValueText, { marginTop: 4, ...typography.h3, textAlign: 'left' }]}>
              {job.technician_name || 'Unassigned'}
            </Text>
          </View>
          <View style={styles.reassignBtn}>
            <Text style={styles.reassignBtnText}>Reassign</Text>
            <ChevronRight size={14} color={colors.textPrimary} />
          </View>
        </AppPressable>

        {/* Unified Actions section */}
        <JobDetailActions
          job={job}
          materials={materials}
          existingInvoice={existingInvoice}
        />
      </JobDetailShell>

      <TechnicianPicker
        visible={showTechPicker}
        onClose={() => setShowTechPicker(false)}
        onSelect={(ids) => {
          setShowTechPicker(false);
          handleReassign(ids);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  mutedText: {
    ...typography.body,
    color: colors.textMuted,
  },
  techCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  reassignBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.backgroundAlt,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  reassignBtnText: { ...typography.label, color: colors.textPrimary },
});
