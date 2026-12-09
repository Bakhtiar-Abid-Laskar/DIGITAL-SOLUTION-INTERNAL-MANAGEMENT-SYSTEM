import React, { useState, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { AppPressable } from '../../components/common/AppPressable';
import { useRoute, useNavigation, useFocusEffect } from '@react-navigation/native';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { Job, JobMaterial, JobStatus } from '../../types/job';
import JobDetailShell from '../../components/jobs/JobDetailShell';
import { SkeletonList } from '../../components/common/SkeletonCard';
import ErrorState from '../../components/common/ErrorState';
import EmptyState from '../../components/common/EmptyState';
import SectionLabel from '../../components/common/SectionLabel';
import Button from '../../components/common/Button';
import AddMaterialModal from '../../components/materials/AddMaterialModal';
import MaterialList from '../../components/materials/MaterialList';
import BottomSheet from '../../components/common/BottomSheet';
import StatusBadge from '../../components/jobs/StatusBadge';
import Dropdown, { DropdownOption } from '../../components/shared/Dropdown';
import { CompletionSelfieBanner } from '../../components/work/CompletionSelfieBanner';
import { ArrivalSelfieBanner } from '../../components/work/ArrivalSelfieBanner';
import { MaterialUsageModal } from '../../components/work/MaterialUsageModal';
import { colors, radius, spacing, shadow, typography } from '../../tokens';
import { useToast } from '../../context/ToastContext';
import {
  formatCurrency,
  canCompleteJobMaterials,
  isJobLockedForRole,
  getTechnicianJobLockMessage,
} from '@repairshop/shared';
import { Plus, ChevronDown, Package, Tag, CheckCircle2, AlertTriangle, Wrench, Lock } from 'lucide-react-native';
import { mapErrorToUserMessage } from '../../utils/errorMessages';
import { assertJobUnlockedForActor, isJobLockedError } from '../../utils/jobLockGuard';

const ALL_STATUS_OPTIONS: JobStatus[] = [
  'In Progress',
  'Waiting for Materials',
  'Delay for Customer Response',
  'Not Repairable',
  'Other',
  'Completed',
];

interface CatalogItem {
  id: string;
  title: string;
  customer_charge_amount: number;
}

export default function UpdateWorkScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { user, role } = useAuth();
  const jobId = route.params?.jobId;
  const { showToast } = useToast();

  const [state, setState] = React.useReducer(
    (prev: any, next: any) => ({ ...prev, ...next }),
    {
      loading: true,
      error: null as string | null,
      job: null as Job | null,
      materials: [] as JobMaterial[],
      catalogItems: [] as CatalogItem[],
      catalogLoading: false,
      selectedCatalogId: '',
      savingServiceType: false,
      notes: '',
      notesFocused: false,
      showMaterialModal: false,
      updating: false,
      statusSelectorVisible: false,
      selectedStatus: 'In Progress' as JobStatus,
      deleteConfirmVisible: false,
      materialToDelete: null as string | null,
      confirmingMaterialsVisible: false,
      usageQuantities: {} as Record<string, string>,
      arrivalRequired: false,
      completionSelfieRequired: false,
      visitData: null as any,
      otherReasonModalVisible: false,
      otherReasonText: '',
      pinInput: '',
      pinSending: false,
      pinVerifying: false,
      pinCooldown: 0,
      pinExpiresAt: null as string | null,
      pinAttemptsRemaining: null as number | null,
      pinMaskedPhone: null as string | null,
      pinError: null as string | null,
      pinLockedUntil: null as string | null,
    }
  );

  const {
    loading,
    error,
    job,
    materials,
    catalogItems,
    catalogLoading,
    selectedCatalogId,
    savingServiceType,
    notes,
    notesFocused,
    showMaterialModal,
    updating,
    statusSelectorVisible,
    selectedStatus,
    deleteConfirmVisible,
    materialToDelete,
    confirmingMaterialsVisible,
    usageQuantities,
    arrivalRequired,
    completionSelfieRequired,
    otherReasonModalVisible,
    otherReasonText,
    pinInput,
    pinSending,
    pinVerifying,
    pinCooldown,
    pinExpiresAt,
    pinAttemptsRemaining,
    pinMaskedPhone,
    pinError,
    pinLockedUntil,
  } = state;

  const fetchCatalog = useCallback(async () => {
    try {
      setState({ catalogLoading: true });
      const { data, error: catErr } = await supabase
        .from('job_types')
        .select('id, title, customer_charge_amount')
        .eq('is_active', true)
        .order('title', { ascending: true });

      if (catErr) {
        console.error('Error loading job_types catalog:', catErr.message);
      } else if (data) {
        setState({ catalogItems: data as CatalogItem[] });
      }
    } catch (e: any) {
      console.error('Exception loading job_types catalog:', e);
    } finally {
      setState({ catalogLoading: false });
    }
  }, []);

  const fetchJobData = async () => {
    if (!user) return;
    if (!jobId) {
      setState({ loading: false, error: 'No Job ID provided.' });
      return;
    }

    try {
      setState({ loading: true, error: null });
      
      const { data: jobData, error: jobError } = await supabase
        .from('jobs')
        .select('*, customer:customers(id, name, phone, email, address)')
        .eq('id', jobId)
        .single();

      if (jobError || !jobData) {
        throw new Error('Job not found.');
      }

      // Fetch linked job_type catalog entry if present
      let jobTypeRef = null;
      if (jobData.job_type_ref_id) {
        const { data: jtData } = await supabase
          .from('job_types')
          .select('id, title, customer_charge_amount')
          .eq('id', jobData.job_type_ref_id)
          .maybeSingle();
        jobTypeRef = jtData;
      }

      // Fetch assigned technicians
      const { data: jobTechsData } = await supabase
        .from('job_technicians')
        .select('technician_id, removed_at')
        .eq('job_id', jobId)
        .is('removed_at', null);

      // Check if user is assigned or has staff privileges (Admin/Receptionist)
      const isAssigned =
        role === 'admin' ||
        role === 'receptionist' ||
        jobData.technician_id === user.id ||
        (jobTechsData && jobTechsData.some((jt: any) => jt.technician_id === user.id));

      if (!isAssigned) {
        throw new Error('This job is not assigned to you.');
      }

      const fullJob: Job = {
        ...jobData,
        job_type_ref: jobTypeRef,
        job_technicians: jobTechsData || [],
      };

      // Server-side authoritative verification of onsite check-in gate
      let isArrivalRequired = false;
      let isCompletionRequired = false;
      let visitRecord = null;

      if (jobData.job_type === 'Onsite' && role === 'technician') {
        const { data: visitData, error: visitErr } = await supabase
          .from('onsite_visits')
          .select('*')
          .eq('job_id', jobId)
          .eq('technician_id', user.id)
          .order('arrival_time', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (visitErr) {
          console.error('[UpdateWorkScreen fetchJobData] visit fetch error:', visitErr);
        }

        visitRecord = visitData;
        const hasArrivalSelfie = !!(
          jobData.onsite_arrival_at ||
          jobData.onsite_arrival_selfie_id ||
          visitData?.arrival_selfie_drive_file_id ||
          visitData?.arrival_selfie_url ||
          visitData?.arrival_time
        );
        const hasDepartureSelfie = !!(
          jobData.onsite_completion_at ||
          jobData.onsite_completion_selfie_id ||
          visitData?.departure_selfie_drive_file_id ||
          visitData?.departure_selfie_url ||
          visitData?.departure_time
        );

        if (!hasArrivalSelfie) {
          isArrivalRequired = true;
        } else if (!hasDepartureSelfie && !isJobLockedForRole(role, jobData.status)) {
          isCompletionRequired = true;
        }
      }

      setState({
        job: fullJob,
        notes: jobData.work_notes || '',
        selectedStatus: jobData.status,
        selectedCatalogId: jobData.job_type_ref_id || '',
        arrivalRequired: isArrivalRequired,
        completionSelfieRequired: isCompletionRequired,
        visitData: visitRecord,
      });

      if (
        jobData.job_type === 'Onsite' &&
        !isArrivalRequired &&
        !isCompletionRequired &&
        !jobData.onsite_pin_verified_at &&
        !jobData.onsite_pin_override_at &&
        !isJobLockedForRole(role, jobData.status)
      ) {
        const { data: pinStatus } = await supabase.functions.invoke('onsite-completion-pin', {
          body: { action: 'status', jobId },
        });
        if (pinStatus?.success) {
          setState({
            pinCooldown: pinStatus.cooldownRemainingSeconds || 0,
            pinExpiresAt: pinStatus.pendingPin?.expiresAt || null,
            pinAttemptsRemaining: pinStatus.pendingPin?.attemptsRemaining ?? null,
            pinLockedUntil: pinStatus.lockedUntil || null,
          });
        }
      }

      const { data: matsData } = await supabase
        .from('job_materials')
        .select('*')
        .eq('job_id', jobId);

      if (matsData) setState({ materials: matsData });

      // If arrival check-in is required on an unlocked job, route technician to OnsiteVisitScreen
      if (isArrivalRequired && !isJobLockedForRole(role, jobData.status)) {
        navigation.replace('OnsiteVisit', { jobId });
        return;
      }
    } catch (err: any) {
      console.error('[UpdateWorkScreen fetchJobData]', err);
      setState({ error: mapErrorToUserMessage(err) });
    } finally {
      setState({ loading: false });
    }
  };

  useFocusEffect(
    useCallback(() => {
      if (!jobId) return;
      fetchJobData();
      fetchCatalog();
      const channel = supabase
        .channel(`update-work-${jobId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs', filter: `id=eq.${jobId}` }, fetchJobData)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'job_materials', filter: `job_id=eq.${jobId}` }, fetchJobData)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'onsite_visits', filter: `job_id=eq.${jobId}` }, fetchJobData)
        .subscribe();
      return () => {
        supabase.removeChannel(channel);
      };
    }, [jobId, fetchCatalog])
  );

  const totalCost = useMemo(() =>
    materials.reduce((sum: number, mat: any) => sum + (mat.total_cost || (mat.quantity * mat.unit_cost)), 0),
  [materials]);

  const confirmDeleteMaterial = (matId: string) => {
    setState({ materialToDelete: matId, deleteConfirmVisible: true });
  };

  const deleteMaterial = async () => {
    if (!materialToDelete) return;
    if (role !== 'admin') {
      showToast({ title: 'Action Prohibited', message: 'Materials cannot be deleted once added. Only an administrator may reverse materials.', type: 'error' });
      return;
    }
    setState({ deleteConfirmVisible: false });
    try {
      const { error } = await supabase.from('job_materials').delete().eq('id', materialToDelete);
      if (error) throw error;
      await fetchJobData();
    } catch (err: any) {
      showToast({ title: 'Error', message: mapErrorToUserMessage(err), type: 'error' });
    }
  };

  const handleAssignServiceType = async () => {
    if (isJobLockedForRole(role, job?.status)) {
      showToast({
        title: 'Job Locked',
        message: getTechnicianJobLockMessage(job?.status),
        type: 'error',
      });
      return;
    }
    if (!selectedCatalogId) {
      showToast({
        title: 'Select Service Type',
        message: 'Please select a service / repair type from the catalog.',
        type: 'error',
      });
      return;
    }
    setState({ savingServiceType: true });
    try {
      await assertJobUnlockedForActor(jobId, role);
      const { error: rpcError } = await supabase.rpc('set_job_service_type', {
        p_job_id: jobId,
        p_job_type_ref_id: selectedCatalogId,
        p_user_id: user!.id,
      });
      if (rpcError) throw rpcError;
      showToast({
        title: 'Service Type Assigned',
        message: 'Diagnosis confirmed. You can now log parts and update progress.',
        type: 'success',
      });
      await fetchJobData();
    } catch (err: any) {
      showToast({
        title: isJobLockedError(err) ? 'Job Locked' : 'Assignment Failed',
        message: mapErrorToUserMessage(err),
        type: 'error',
      });
      if (isJobLockedError(err)) {
        await fetchJobData();
      }
    } finally {
      setState({ savingServiceType: false });
    }
  };

  const handleOpenAddMaterial = async () => {
    if (isJobLockedForRole(role, job?.status)) {
      showToast({
        title: 'Job Locked',
        message: getTechnicianJobLockMessage(job?.status),
        type: 'error',
      });
      return;
    }
    if (!job?.job_type_ref_id) {
      showToast({
        title: 'Diagnosis Required',
        message: 'Please select and confirm the Service / Repair Type before adding materials.',
        type: 'error',
      });
      return;
    }
    try {
      await assertJobUnlockedForActor(jobId, role);
      setState({ showMaterialModal: true });
    } catch (err: any) {
      showToast({
        title: 'Job Locked',
        message: mapErrorToUserMessage(err),
        type: 'error',
      });
      if (isJobLockedError(err)) {
        await fetchJobData();
      }
    }
  };

  const finalizeUpdate = async () => {
    if (!job) return;
    try {
      setState({ updating: true });
      await assertJobUnlockedForActor(jobId, role);

      const unconfirmed = materials.filter((m: any) => m.checkout_status === 'checked_out');

      if (selectedStatus === 'Completed' && unconfirmed.length > 0) {
        const materialPayload = unconfirmed.map((mat: any) => {
          const usedQty = parseFloat(usageQuantities[mat.id] ?? String(mat.added_qty ?? mat.qty_taken ?? mat.quantity));
          const maxAllowed = Number(mat.added_qty ?? mat.qty_taken ?? mat.quantity);
          if (isNaN(usedQty) || usedQty < 0 || usedQty > maxAllowed) {
            throw new Error(`Invalid quantity for ${mat.material_name}. Must be between 0 and ${maxAllowed}.`);
          }
          return {
            material_id: mat.id,
            used_qty: usedQty,
            serial_number: mat.serial_number || '',
          };
        });

        // Call atomic completion RPC (reconciles materials AND marks job Completed atomically)
        const { error: rpcError } = await supabase.rpc('complete_job_materials', {
          p_job_id: jobId,
          p_materials: materialPayload,
          p_work_notes: notes.trim() || null,
          p_technician_id: user!.id,
        });

        if (rpcError) throw rpcError;
      } else {
        const updates: any = { work_notes: notes, status: selectedStatus };
        if (selectedStatus === 'Completed') {
          updates.completed_at = new Date().toISOString();
        }
        const { error } = await supabase.from('jobs').update(updates).eq('id', jobId);
        if (error) throw error;
      }

      setState({ confirmingMaterialsVisible: false });
      showToast({ title: 'Success', message: 'Job updated successfully.', type: 'success' });
      await fetchJobData();
    } catch (err: any) {
      showToast({
        title: isJobLockedError(err) ? 'Job Locked' : 'Update Failed',
        message: mapErrorToUserMessage(err),
        type: 'error',
      });
      if (isJobLockedError(err)) {
        setState({ confirmingMaterialsVisible: false });
        await fetchJobData();
      }
    } finally {
      setState({ updating: false });
    }
  };

  React.useEffect(() => {
    if (pinCooldown <= 0) return;
    const t = setTimeout(() => setState({ pinCooldown: Math.max(0, pinCooldown - 1) }), 1000);
    return () => clearTimeout(t);
  }, [pinCooldown]);

  const extractFunctionError = async (error: any, fallback: string) => {
    try {
      const ctx = error?.context;
      if (ctx && typeof ctx.json === 'function') {
        const body = await ctx.json();
        if (body?.error) return { message: String(body.error), data: body };
      }
    } catch {
      // ignore parse failure
    }
    return { message: error?.message || fallback, data: null };
  };

  const handleSendCompletionPin = async () => {
    if (!job || pinSending || pinCooldown > 0) return;
    if (isJobLockedForRole(role, job.status)) {
      showToast({ title: 'Job Locked', message: getTechnicianJobLockMessage(job.status), type: 'error' });
      return;
    }
    setState({ pinSending: true, pinError: null });
    try {
      await assertJobUnlockedForActor(jobId, role);
      const actionName = pinExpiresAt ? 'resend' : 'generate_and_send';
      const { data, error } = await supabase.functions.invoke('onsite-completion-pin', {
        body: { action: actionName, jobId },
      });

      if (error || !data?.success) {
        const parsed = error
          ? await extractFunctionError(error, 'Failed to send completion PIN.')
          : { message: data?.error || 'Failed to send completion PIN.', data };
        if (parsed.data?.cooldownRemainingSeconds) {
          setState({ pinCooldown: parsed.data.cooldownRemainingSeconds });
        }
        if (parsed.data?.lockedUntil) {
          setState({ pinLockedUntil: parsed.data.lockedUntil });
        }
        setState({ pinError: parsed.message });
        showToast({ title: 'PIN Send Failed', message: parsed.message, type: 'error' });
        return;
      }

      if (data.alreadyVerified) {
        await fetchJobData();
        return;
      }

      setState({
        pinCooldown: data.cooldownSeconds || 60,
        pinExpiresAt: data.expiresAt || null,
        pinMaskedPhone: data.maskedPhone || null,
        pinAttemptsRemaining: 5,
        pinError: null,
        pinLockedUntil: null,
      });
      showToast({
        title: 'Completion PIN Sent',
        message: `6-digit PIN sent to customer WhatsApp (${data.maskedPhone || 'on file'}).`,
        type: 'success',
      });
    } catch (err: any) {
      const msg = mapErrorToUserMessage(err);
      setState({ pinError: msg });
      showToast({ title: 'Error', message: msg, type: 'error' });
    } finally {
      setState({ pinSending: false });
    }
  };

  const handleVerifyCompletionPin = async () => {
    const cleanPin = pinInput.trim();
    if (!/^\d{6}$/.test(cleanPin)) {
      setState({ pinError: 'Enter the 6-digit PIN shared by the customer.' });
      return;
    }
    setState({ pinVerifying: true, pinError: null });
    try {
      await assertJobUnlockedForActor(jobId, role);
      const { data, error } = await supabase.functions.invoke('onsite-completion-pin', {
        body: { action: 'verify', jobId, pin: cleanPin },
      });

      if (error || !data?.success) {
        const parsed = error
          ? await extractFunctionError(error, 'PIN verification failed.')
          : { message: data?.error || 'PIN verification failed.', data };
        setState({
          pinError: parsed.message,
          pinAttemptsRemaining: parsed.data?.attemptsRemaining ?? pinAttemptsRemaining,
          pinLockedUntil: parsed.data?.lockedUntil ?? pinLockedUntil,
        });
        showToast({ title: 'Verification Failed', message: parsed.message, type: 'error' });
        return;
      }

      setState({ pinInput: '', pinError: null });
      showToast({
        title: 'PIN Verified',
        message: 'Customer completion PIN verified. You can now mark this job Completed.',
        type: 'success',
      });
      await fetchJobData();
    } catch (err: any) {
      const msg = mapErrorToUserMessage(err);
      setState({ pinError: msg });
      showToast({ title: 'Error', message: msg, type: 'error' });
    } finally {
      setState({ pinVerifying: false });
    }
  };

  const handleUpdate = async () => {
    if (!job) return;
    if (isJobLockedForRole(role, job.status)) {
      showToast({
        title: 'Job Locked',
        message: getTechnicianJobLockMessage(job.status),
        type: 'error',
      });
      return;
    }
    if (!job.job_type_ref_id) {
      showToast({
        title: 'Diagnosis Required',
        message: 'Please select and confirm the Service / Repair Type before updating status or completing work.',
        type: 'error',
      });
      return;
    }
    if (selectedStatus === 'Completed' && completionSelfieRequired) {
      showToast({
        title: 'Completion Selfie Required',
        message: 'You must capture a departure selfie at the customer location before completing this job.',
        type: 'error',
      });
      return;
    }
    if (
      selectedStatus === 'Completed' &&
      job.job_type === 'Onsite' &&
      !job.onsite_pin_verified_at &&
      !job.onsite_pin_override_at
    ) {
      showToast({
        title: 'Completion PIN Required',
        message: 'Send and verify the customer 6-digit completion PIN (or ask Admin to override) before completing this Onsite job.',
        type: 'error',
      });
      return;
    }
    if (selectedStatus === 'Other' && !otherReasonText.trim() && !job.other_status_reason) {
      setState({ otherReasonModalVisible: true });
      return;
    }

    setState({ statusSelectorVisible: false });

    if (selectedStatus === 'Completed' && job.status !== 'Completed') {
      const unconfirmed = materials.filter((m: any) => m.checkout_status === 'checked_out');
      if (unconfirmed.length > 0) {
        const initialQs: Record<string, string> = {};
        unconfirmed.forEach((m: any) => { initialQs[m.id] = String(m.qty_taken || m.quantity); });
        setState({ usageQuantities: initialQs, confirmingMaterialsVisible: true });
        return;
      }
    }
    await finalizeUpdate();
  };

  if (loading) return <View style={styles.container}><SkeletonList count={4} /></View>;
  if (error || !job) return <View style={styles.container}><ErrorState message={error || 'Failed to load'} onRetry={fetchJobData} /></View>;

  if (arrivalRequired && !isJobLockedForRole(role, job.status)) {
    return (
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <JobDetailShell job={job}>
          <ArrivalSelfieBanner onNavigate={() => navigation.navigate('OnsiteVisit', { jobId })} />
        </JobDetailShell>
      </KeyboardAvoidingView>
    );
  }

  const isJobLocked = isJobLockedForRole(role, job.status);
  const hasServiceType = !!job.job_type_ref_id;
  const isOnsite = job.job_type === 'Onsite';
  const isOnsitePinVerified = !isOnsite || Boolean(job.onsite_pin_verified_at || job.onsite_pin_override_at);
  const statusOptions =
    completionSelfieRequired || !isOnsitePinVerified
      ? ALL_STATUS_OPTIONS.filter(s => s !== 'Completed')
      : ALL_STATUS_OPTIONS;
  const unconfirmedMaterials = materials.filter((m: any) => m.checkout_status === 'checked_out');

  const catalogOptions: DropdownOption[] = catalogItems.map((item: CatalogItem) => ({
    label: `${item.title} (Customer Rate: ₹${item.customer_charge_amount})`,
    value: item.id,
  }));

  const selectedCatalogItem = catalogItems.find((item: CatalogItem) => item.id === selectedCatalogId);

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <JobDetailShell job={job}>

        {isJobLocked && (
          <View style={styles.lockBanner} accessibilityRole="text">
            <Lock size={16} color={colors.textSecondary} />
            <Text style={styles.lockBannerText}>{getTechnicianJobLockMessage(job.status)}</Text>
          </View>
        )}

        {/* JOB LOCATION TYPE (Read-only for technicians; managed by reception/admin) */}
        <SectionLabel title="JOB LOCATION" />
        <View style={styles.card}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ ...typography.caption, color: colors.textSecondary }}>Visit Type</Text>
            <Text style={{ ...typography.bodyBold, color: colors.textPrimary }}>{job.job_type}</Text>
          </View>
          <Text style={{ ...typography.caption, color: colors.textMuted, marginTop: spacing.xs }}>
            Visit type is locked for technicians. Contact reception or admin to change it.
          </Text>
        </View>

        {/* SERVICE / REPAIR TYPE SECTION */}
        <SectionLabel
          title="SERVICE / REPAIR TYPE"
          rightElement={
            !hasServiceType ? (
              <View style={styles.pendingBadge}>
                <AlertTriangle size={12} color={colors.warningAmber} />
                <Text style={styles.pendingBadgeText}>Action Required</Text>
              </View>
            ) : (
              <View style={styles.confirmedBadge}>
                <CheckCircle2 size={12} color={colors.accentGreen} />
                <Text style={styles.confirmedBadgeText}>Diagnosed</Text>
              </View>
            )
          }
        />
        <View style={[styles.card, !hasServiceType && !isJobLocked && styles.cardHighlight]}>
          {!hasServiceType && isJobLocked ? (
            <Text style={styles.diagnosisHelperText}>
              No service / repair type was recorded before this job became {job.status}.
            </Text>
          ) : !hasServiceType ? (
            <View style={{ gap: spacing.md }}>
              <Text style={styles.diagnosisHelperText}>
                Diagnose the device and assign the Service / Repair Type to establish baseline labor and customer pricing.
              </Text>
              <Dropdown
                options={catalogOptions}
                selectedValue={selectedCatalogId}
                onSelect={(val) => setState({ selectedCatalogId: val })}
                placeholder={catalogLoading ? "Loading repair catalog..." : "Select Service / Repair Type"}
                icon={<Tag size={18} color={colors.textMuted} />}
              />
              {selectedCatalogItem && (
                <View style={styles.catalogPreview}>
                  <View style={styles.previewRow}>
                    <Text style={styles.previewLabel}>Customer Rate:</Text>
                    <Text style={styles.previewValue}>₹{selectedCatalogItem.customer_charge_amount}</Text>
                  </View>
                </View>
              )}
              <Button
                label="Confirm Service Type & Start Work"
                onPress={handleAssignServiceType}
                loading={savingServiceType}
                disabled={!selectedCatalogId || savingServiceType}
                variant="primary"
                style={{ marginTop: spacing.xs }}
              />
            </View>
          ) : (
            <View style={{ gap: spacing.xs }}>
              <View style={styles.serviceTitleRow}>
                <Wrench size={18} color={colors.primary} />
                <Text style={styles.serviceTitleText}>
                  {job.job_type_ref?.title || 'Standard Service'}
                </Text>
              </View>
              <View style={styles.serviceDetailsRow}>
                <Text style={styles.serviceDetailText}>
                  Customer Rate: ₹{job.job_type_ref?.customer_charge_amount || 0}
                </Text>
              </View>
            </View>
          )}
        </View>

        {/* MATERIALS */}
        <SectionLabel
          title="MATERIALS / PARTS USED"
          rightElement={!isJobLocked ? (
            <AppPressable style={styles.addBtnChip} onPress={handleOpenAddMaterial}
              accessibilityRole="button" accessibilityLabel="Add Material">
              <Plus size={14} color={colors.textInverse} style={{ marginRight: 4 }} />
              <Text style={styles.addBtnChipText}>Add Item</Text>
            </AppPressable>
          ) : undefined}
        />
        <View style={styles.card}>
          {materials.length === 0 ? (
            <EmptyState icon={Package} message="No materials added yet"
              subMessage={!isJobLocked ? 'Tap Add Item above to log parts or materials' : undefined} compact />
          ) : (
            <>
              <MaterialList materials={materials} onDelete={role === 'admin' && !isJobLocked ? confirmDeleteMaterial : undefined} canEdit={!isJobLocked} hidePricing />
            </>
          )}
        </View>

        {/* WORK NOTES */}
        <SectionLabel title="WORK NOTES" />
        <View style={styles.card}>
          <TextInput
            style={[styles.notesInput, notesFocused && { borderColor: colors.textPrimary }]}
            placeholder="Type your work notes here…"
            placeholderTextColor={colors.textMuted}
            multiline value={notes} onChangeText={(v) => setState({ notes: v })}
            editable={!isJobLocked}
            onFocus={() => setState({ notesFocused: true })}
            onBlur={() => setState({ notesFocused: false })}
          />
        </View>

        {/* COMPLETION SELFIE GATE */}
        {completionSelfieRequired && !isJobLocked && (
          <CompletionSelfieBanner onNavigate={() => navigation.navigate('OnsiteVisit', { jobId })} />
        )}

        {/* STEP 4: CUSTOMER 6-DIGIT COMPLETION PIN GATE (ONSITE ONLY AFTER COMPLETION SELFIE) */}
        {isOnsite && !completionSelfieRequired && (!isJobLocked || isOnsitePinVerified) && (
          <>
            <SectionLabel title="CUSTOMER COMPLETION PIN" />
            <View
              style={[
                styles.card,
                isOnsitePinVerified
                  ? { borderColor: colors.accentGreen, backgroundColor: colors.statusCompletedBg }
                  : styles.cardHighlight,
              ]}
            >
              {isOnsitePinVerified ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <CheckCircle2 size={20} color={colors.accentGreen} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ ...typography.bodyBold, color: colors.accentGreen }}>
                      {job.onsite_pin_override_at ? 'Completion PIN Overridden by Admin' : 'Customer Completion PIN Verified'}
                    </Text>
                    <Text style={{ ...typography.caption, color: colors.textSecondary, marginTop: 2 }}>
                      {job.onsite_pin_override_at
                        ? `Reason: ${job.onsite_pin_override_reason || 'Admin override'}`
                        : 'Customer handover confirmed. You can mark this job Completed.'}
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={{ gap: spacing.md }}>
                  <Text style={styles.diagnosisHelperText}>
                    Ask the customer for the 6-digit completion PIN sent to their WhatsApp to unlock job completion.
                  </Text>

                  <Button
                    label={
                      pinCooldown > 0
                        ? `Resend PIN (${pinCooldown}s)`
                        : pinExpiresAt
                          ? 'Resend PIN to Customer'
                          : 'Send Completion PIN to Customer'
                    }
                    onPress={handleSendCompletionPin}
                    loading={pinSending}
                    disabled={pinSending || pinCooldown > 0 || !!pinLockedUntil}
                    variant={pinExpiresAt ? 'secondary' : 'primary'}
                  />

                  {pinExpiresAt && (
                    <Text style={{ ...typography.caption, color: colors.textSecondary }}>
                      PIN sent to customer WhatsApp{pinMaskedPhone ? ` (${pinMaskedPhone})` : ''}.
                      {pinAttemptsRemaining !== null ? ` Attempts remaining: ${pinAttemptsRemaining}.` : ''}
                    </Text>
                  )}

                  {pinError && (
                    <Text style={{ ...typography.caption, color: colors.error, fontWeight: '600' }}>
                      {pinError}
                    </Text>
                  )}

                  <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
                    <TextInput
                      style={[
                        styles.notesInput,
                        {
                          flex: 1,
                          minHeight: 48,
                          maxHeight: 48,
                          textAlignVertical: 'center',
                          fontSize: 18,
                          letterSpacing: 6,
                          textAlign: 'center',
                          fontWeight: '700',
                        },
                      ]}
                      placeholder="6-digit PIN"
                      placeholderTextColor={colors.textMuted}
                      keyboardType="number-pad"
                      maxLength={6}
                      value={pinInput}
                      onChangeText={(t) => setState({ pinInput: t.replace(/\D/g, '').slice(0, 6), pinError: null })}
                      editable={!pinVerifying}
                    />
                    <Button
                      label="Verify PIN"
                      onPress={handleVerifyCompletionPin}
                      loading={pinVerifying}
                      disabled={pinVerifying || pinInput.trim().length !== 6 || !!pinLockedUntil}
                      style={{ minWidth: 112, height: 48 }}
                    />
                  </View>
                </View>
              )}
            </View>
          </>
        )}

        {/* STATUS */}
        <SectionLabel title="STATUS" />
        <View style={styles.card}>
          <AppPressable
            style={[styles.statusDropdown, isJobLocked && styles.dropdownDisabled]}
            onPress={() => !isJobLocked && setState({ statusSelectorVisible: true })}
            disabled={isJobLocked}
            accessibilityRole="button" accessibilityLabel="Change Status"
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <StatusBadge status={selectedStatus} />
              {!isJobLocked && <Text style={styles.statusHint}>Tap to change</Text>}
            </View>
            {!isJobLocked ? <ChevronDown size={20} color={colors.textSecondary} /> : <Lock size={16} color={colors.textMuted} />}
          </AppPressable>
        </View>

        {/* UPDATE BUTTON */}
        {!isJobLocked && (
          <View style={styles.footerWrap}>
            <Button label="Update & Notify" onPress={handleUpdate} loading={updating} disabled={updating} variant="primary" style={styles.primaryBtn} />
          </View>
        )}
      </JobDetailShell>

      <AddMaterialModal visible={showMaterialModal} jobId={jobId} onClose={() => setState({ showMaterialModal: false })} onAdded={fetchJobData} />

      {/* Status Selector Sheet */}
      <BottomSheet visible={statusSelectorVisible} onClose={() => setState({ statusSelectorVisible: false })}>
        <Text style={{ ...typography.h2, marginBottom: spacing.lg }}>Select Status</Text>
        {statusOptions.map((status) => (
          <AppPressable key={status} style={styles.statusOption}
            onPress={() => setState({ selectedStatus: status, statusSelectorVisible: false })}>
            <Text style={[styles.statusOptionText, selectedStatus === status && { color: colors.primary, ...typography.bodyBold }]}>
              {status}
            </Text>
          </AppPressable>
        ))}
      </BottomSheet>

      {/* Delete Confirm Sheet */}
      <BottomSheet visible={deleteConfirmVisible} onClose={() => setState({ deleteConfirmVisible: false })}>
        <Text style={{ ...typography.h2, marginBottom: spacing.sm }}>Delete Material</Text>
        <Text style={{ ...typography.body, color: colors.textSecondary, marginBottom: spacing.xl }}>
          Are you sure you want to delete this material?
        </Text>
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Button label="Cancel" variant="secondary" onPress={() => setState({ deleteConfirmVisible: false })} style={{ flex: 1 }} />
          <Button label="Delete" onPress={deleteMaterial} style={{ flex: 1, backgroundColor: colors.accentRed }} />
        </View>
      </BottomSheet>

      {/* Material Usage Modal */}
      <MaterialUsageModal
        visible={confirmingMaterialsVisible}
        materials={unconfirmedMaterials}
        usageQuantities={usageQuantities}
        updating={updating}
        onChangeQty={(id, val) => setState({ usageQuantities: { ...usageQuantities, [id]: val } })}
        onCancel={() => setState({ confirmingMaterialsVisible: false })}
        onConfirm={finalizeUpdate}
      />

      {/* R-18: Other Status Reason Modal */}
      <BottomSheet visible={otherReasonModalVisible} onClose={() => setState({ otherReasonModalVisible: false })}>
        <Text style={{ ...typography.h2, marginBottom: spacing.xs }}>Delay / Other Reason</Text>
        <Text style={{ ...typography.body, color: colors.textSecondary, marginBottom: spacing.md }}>
          Please describe why this job is on hold or delayed:
        </Text>
        <TextInput
          style={{
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: radius.md,
            padding: spacing.md,
            fontSize: 14,
            minHeight: 80,
            textAlignVertical: 'top',
            marginBottom: spacing.lg,
          }}
          placeholder="Enter reason for delay..."
          placeholderTextColor={colors.textMuted}
          value={otherReasonText}
          onChangeText={(val) => setState({ otherReasonText: val })}
          multiline
        />
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Button
            label="Cancel"
            variant="secondary"
            onPress={() => setState({ otherReasonModalVisible: false })}
            style={{ flex: 1 }}
          />
          <Button
            label="Save Reason"
            onPress={async () => {
              if (!otherReasonText.trim()) return;
              try {
                await assertJobUnlockedForActor(jobId, role);
                setState({ otherReasonModalVisible: false });
                const { error: reasonErr } = await supabase
                  .from('jobs')
                  .update({ other_status_reason: otherReasonText.trim() })
                  .eq('id', jobId);
                if (reasonErr) throw reasonErr;
                await finalizeUpdate();
              } catch (err: any) {
                setState({ otherReasonModalVisible: false });
                showToast({
                  title: isJobLockedError(err) ? 'Job Locked' : 'Update Failed',
                  message: mapErrorToUserMessage(err),
                  type: 'error',
                });
                if (isJobLockedError(err)) {
                  await fetchJobData();
                }
              }
            }}
            disabled={!otherReasonText.trim()}
            style={{ flex: 1.5 }}
          />
        </View>
      </BottomSheet>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  lockBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginBottom: spacing.lg,
  },
  lockBannerText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
    flex: 1,
    lineHeight: 18,
  },
  card: {
    backgroundColor: colors.surface, padding: spacing.md, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border, marginBottom: spacing.lg,
  },
  cardHighlight: {
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  pendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.warningAmberBg,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  pendingBadgeText: {
    ...typography.micro,
    color: colors.warningAmber,
    fontWeight: '700',
  },
  confirmedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.statusCompletedBg,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  confirmedBadgeText: {
    ...typography.micro,
    color: colors.accentGreen,
    fontWeight: '700',
  },
  diagnosisHelperText: {
    ...typography.caption,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  catalogPreview: {
    backgroundColor: colors.backgroundAlt,
    borderRadius: radius.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
  },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewLabel: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  previewValue: {
    ...typography.bodyBold,
    color: colors.textPrimary,
  },
  serviceTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  serviceTitleText: {
    ...typography.bodyBold,
    color: colors.textPrimary,
    fontSize: 16,
  },
  serviceDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: 2,
  },
  serviceDetailText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  serviceDetailDot: {
    color: colors.textMuted,
  },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.md },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLabel: { ...typography.bodyBold, color: colors.textSecondary },
  totalValue: { ...typography.bodyBold, color: colors.textPrimary },
  notesInput: {
    backgroundColor: colors.backgroundAlt, color: colors.textPrimary, ...typography.body,
    padding: spacing.md, borderRadius: radius.md, minHeight: 100, maxHeight: 180,
    textAlignVertical: 'top', borderWidth: 1, borderColor: colors.border,
  },
  statusDropdown: {
    backgroundColor: colors.backgroundAlt, padding: spacing.md, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border, flexDirection: 'row',
    justifyContent: 'space-between', alignItems: 'center',
  },
  dropdownDisabled: { opacity: 0.7 },
  statusHint: { ...typography.caption, color: colors.textMuted },
  statusOption: {
    paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border,
    minHeight: 44, justifyContent: 'center',
  },
  statusOptionText: { ...typography.body, color: colors.textPrimary },
  footerWrap: { marginHorizontal: spacing.lg, marginTop: spacing.sm, marginBottom: spacing.xl },
  primaryBtn: { backgroundColor: colors.success },
  addBtnChip: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.primary,
    paddingHorizontal: spacing.md, paddingVertical: spacing.xs,
    borderRadius: radius.pill, minHeight: 44,
  },
  addBtnChipText: { ...typography.caption, color: colors.textInverse, fontWeight: '600' },
});
