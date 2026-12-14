"use client";

import { useEffect, useState, use, useCallback, useReducer } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { Job, canCompleteJobMaterials, canEditJobVisitType, canMarkJobDelivered, POSTGREST_EXCLUDED_INVOICE_STATUS_LIST } from '@repairshop/shared';
import { useAuth } from "@/context/AuthContext";
import { PageHeader } from "@/components/common/PageHeader";
import { Card } from "@/components/common/Card";
import { Button } from "@/components/common/Button";
import { JobDetailSkeleton } from "@/components/common/Skeleton";
import { EmptyState } from "@/components/common/EmptyState";
import { ErrorState } from "@/components/common/ErrorState";
import { ConfirmationModal } from "@/components/common/ConfirmationModal";
import { useToast } from "@/components/common/ToastProvider";
import { ArrowLeft, Printer } from "lucide-react";
import { openJobCardPrint } from "@/lib/jobCardClient";
import { PrintProgressModal, PrintProgressState } from "@/components/common/PrintProgressModal";

import { jobDetailReducer, initialState } from './reducer';
import { JobInfoCard } from '@/components/jobs/detail/JobInfoCard';
import { JobConfigCard } from '@/components/jobs/detail/JobConfigCard';
import { JobMaterialsCard } from '@/components/jobs/detail/JobMaterialsCard';
import { JobBillingCard } from '@/components/jobs/detail/JobBillingCard';
import { JobNotesCard } from '@/components/jobs/detail/JobNotesCard';
import { OnsiteDetailsCard } from '@/components/jobs/detail/OnsiteDetailsCard';
import ReassignTechnicianModal from '@/components/jobs/ReassignTechnicianModal';

export default function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const { id } = use(params);
  const { showToast } = useToast();
  const { role } = useAuth();

  const [state, dispatch] = useReducer(jobDetailReducer, initialState);
  const [jobCardPrintState, setJobCardPrintState] = useState<PrintProgressState | null>(null);

  const handlePrintJobCard = async () => {
    if (!state.job) return;
    setJobCardPrintState({ isOpen: true, percent: 15, message: 'Preparing operational Job Card...' });
    try {
      await openJobCardPrint({
        jobId: id,
        preloadedJob: state.job,
        materials: state.materials,
        onProgress: (percent, message) => setJobCardPrintState({ isOpen: true, percent, message }),
      });
      setJobCardPrintState({ isOpen: true, percent: 100, message: 'Print dialog opened', isComplete: true });
      setTimeout(() => setJobCardPrintState(null), 1200);
    } catch (e: any) {
      setJobCardPrintState(null);
      showToast(e.message || 'Failed to print Job Card', 'error');
    }
  };

  const fetchData = useCallback(async (cancelled = false) => {
    if (!cancelled) dispatch({ type: 'FETCH_START' });
    try {
      const [jobRes, matRes, billRes, techRes, deviceTypesRes, onsiteVisitsRes] = await Promise.all([
        supabase.from('jobs').select('*, customer:customers(address, gstin, email, phone, name), technician:users!jobs_technician_id_fkey(name, phone), job_technicians(*, technician:users!job_technicians_technician_id_fkey(name, phone)), job_type_ref:job_types!jobs_job_type_ref_id_fkey(id, title, customer_charge_amount), receptionist:users!jobs_receptionist_id_fkey(name)').eq('id', id).single(),
        supabase.from('job_materials').select('*').eq('job_id', id),
        supabase.from('invoices').select('*, invoice_items(*)').eq('job_id', id).not('status', 'in', POSTGREST_EXCLUDED_INVOICE_STATUS_LIST).order('created_at', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('users').select('*').eq('role', 'technician').eq('is_active', true),
        supabase.rpc('get_unique_device_types'),
        supabase.from('onsite_visits').select('id, arrival_time, arrival_gps_lat, arrival_gps_lng, arrival_selfie_drive_file_id, arrival_photo_drive_link, departure_time, departure_gps_lat, departure_gps_lng, departure_selfie_drive_file_id, departure_photo_drive_link, device_photo_drive_file_id, device_photo_drive_link').eq('job_id', id)
      ]);

      if (cancelled) return;
      if (jobRes.error) throw jobRes.error;
      
      const normalizedJob = jobRes.data ? {
        ...jobRes.data,
        customer_address: jobRes.data.customer_address || jobRes.data.customer?.address || null,
        customer_gstin: jobRes.data.customer_gstin || jobRes.data.customer?.gstin || null,
        customer_email: jobRes.data.customer_email || jobRes.data.customer?.email || null,
        device_type: jobRes.data.device_type || jobRes.data.device_type_id || '',
        device_type_id: jobRes.data.device_type_id || jobRes.data.device_type || null,
        remarks: jobRes.data.remarks || '',
      } : jobRes.data;

      dispatch({ 
        type: 'FETCH_SUCCESS', 
        payload: { 
          job: normalizedJob, 
          materials: matRes.data || [], 
          technicians: techRes.data || [], 
          billing: billRes.data,
          deviceTypes: (deviceTypesRes.data || []).map((d: any) => d.device_type),
          onsiteVisits: onsiteVisitsRes.data || []
        } 
      });
    } catch (err: any) {
      if (cancelled) return;
      console.error(err);
      dispatch({ type: 'FETCH_ERROR', error: err.message || 'Failed to load job details' });
    }
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    fetchData(cancelled);

    const channel = supabase
      .channel(`admin-job-detail-${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs', filter: `id=eq.${id}` }, () => {
        fetchData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'job_materials', filter: `job_id=eq.${id}` }, () => {
        fetchData();
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [id, fetchData]);

  if (state.loading) return <JobDetailSkeleton />;
  if (state.error || !state.job) return <div className="p-10"><ErrorState message={state.error || 'Job not found'} /></div>;

  const handleSaveJob = async () => {
    if (!state.job) return;
    try {
      if (!state.editForm.customer_name?.trim() || !state.editForm.customer_contact?.trim()) {
        showToast("Name and Contact are required.", "error");
        return;
      }
      
      const nextJobType = state.editForm.job_type;
      const visitTypeChanged = nextJobType !== undefined && nextJobType !== state.job.job_type;
      if (visitTypeChanged && !canEditJobVisitType(role, state.job.status)) {
        showToast(
          state.job.status === 'Delivered'
            ? 'Visit type cannot be changed once a job is Delivered.'
            : 'Technicians cannot change visit type.',
          'error'
        );
        return;
      }

      if (
        state.editForm.status === 'Delivered' &&
        state.job.status !== 'Delivered' &&
        !canMarkJobDelivered(role, state.job.status)
      ) {
        showToast('Only jobs with status Completed can be marked as Delivered.', 'error');
        return;
      }

      const updateData: any = {
        customer_name: state.editForm.customer_name,
        customer_contact: state.editForm.customer_contact,
        customer_email: state.editForm.customer_email || null,
        device_type_id: state.editForm.device_type || (state.editForm as any).device_type_id,
        reported_issue: state.editForm.reported_issue,
        remarks: state.editForm.remarks || null,
        priority: state.editForm.priority,
        status: state.editForm.status,
        technician_id: state.editForm.technician_id
      };

      if (visitTypeChanged && canEditJobVisitType(role, state.job.status)) {
        updateData.job_type = nextJobType;
      }

      if (state.editForm.status === 'Completed' && state.job?.status !== 'Completed') {
        updateData.completed_at = new Date().toISOString();
      }

      const { error } = await supabase.from('jobs').update(updateData).eq('id', id);
      if (error) throw error;
      
      dispatch({ type: 'SET_EDITING', isEditing: false });
      showToast("Job updated successfully", "success");
      fetchData();
    } catch (err: any) {
      showToast(err.message, "error");
    }
  };

  return (
    <div className="space-y-6 h-full flex flex-col pb-10 max-w-7xl mx-auto w-full">
      <PageHeader 
        title={`Job ${state.job.job_code}`} 
        description="Manage customer job details, assignment, and billing."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={handlePrintJobCard} leftIcon={<Printer size={16} />}>
              Print Job Card
            </Button>
            <Button variant="ghost" onClick={() => router.push('/jobs')} leftIcon={<ArrowLeft size={16} />}>
              Back to Jobs
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_440px] gap-6 mt-2 w-full">
        
        {/* === LEFT COLUMN === */}
        <div className="min-w-0 space-y-6">
          <JobInfoCard 
            job={state.job}
            technicians={state.technicians}
            isEditing={state.isEditing}
            setIsEditing={(val) => dispatch({ type: 'SET_EDITING', isEditing: val })}
            onJobUpdated={(job) => dispatch({ type: 'UPDATE_JOB', job })}
            billing={state.billing}
            deviceTypes={state.deviceTypes}
            materials={state.materials}
            onUpdateMaterials={(materials) => dispatch({ type: 'UPDATE_MATERIALS', materials })}
          />

          <JobMaterialsCard
            jobId={id}
            job={state.job}
            materials={state.materials}
            newMaterial={state.newMaterial}
            addingMaterial={state.addingMaterial}
            onUpdateMaterials={(materials) => dispatch({ type: 'UPDATE_MATERIALS', materials })}
            onUpdateNewMaterial={(payload) => dispatch({ type: 'UPDATE_NEW_MATERIAL', payload })}
            onResetNewMaterial={() => dispatch({ type: 'RESET_NEW_MATERIAL' })}
            onSetAddingMaterial={(adding) => dispatch({ type: 'SET_ADDING_MATERIAL', adding })}
            setConfirmModal={(modal) => dispatch({ type: 'SET_CONFIRM_MODAL', modal })}
          />

          {state.job.job_type === 'Onsite' && (
            <OnsiteDetailsCard
              onsiteVisits={state.onsiteVisits}
              job={state.job}
              onJobUpdated={() => fetchData()}
            />
          )}

          <JobNotesCard
            jobId={id}
            notes={state.notes}
            notesSaving={state.notesSaving}
            onUpdateNotes={(notes) => dispatch({ type: 'UPDATE_NOTES', notes })}
            onSetNotesSaving={(saving) => dispatch({ type: 'SET_NOTES_SAVING', saving })}
            onJobNotesSaved={(notes) => dispatch({ type: 'UPDATE_NOTES', notes })}
          />

        </div>

        {/* === RIGHT COLUMN (Sticky) === */}
        <div className="min-w-0 space-y-6">
          <div className="sticky top-6 space-y-6">
            
            <JobConfigCard
              job={state.job}
              isEditing={state.isEditing}
              setIsEditing={(val) => dispatch({ type: 'SET_EDITING', isEditing: val })}
              editForm={state.editForm}
              setEditForm={(form) => dispatch({ type: 'UPDATE_EDIT_FORM', payload: form })}
              technicians={state.technicians}
              onSaveJob={handleSaveJob}
              onManageTechnicians={() => dispatch({ type: 'SET_REASSIGN_MODAL', isOpen: true })}
            />

            <JobBillingCard
              jobId={id}
              job={state.job}
              jobCode={state.job.job_code}
              materials={state.materials}
              billing={state.billing}
              billingForm={state.billingForm}
              billingSaving={state.billingSaving}
              onUpdateBillingForm={(payload) => dispatch({ type: 'UPDATE_BILLING_FORM', payload })}
              onSetBillingSaving={(saving) => dispatch({ type: 'SET_BILLING_SAVING', saving })}
              onUpdateBilling={(billing) => dispatch({ type: 'UPDATE_BILLING', billing })}
              setConfirmModal={(modal) => dispatch({ type: 'SET_CONFIRM_MODAL', modal })}
            />

          </div>
        </div>

      </div>

      {state.confirmModal && (
        <ConfirmationModal
          title={state.confirmModal.title}
          message={state.confirmModal.message}
          onConfirm={state.confirmModal.onConfirm}
          onCancel={() => dispatch({ type: 'SET_CONFIRM_MODAL', modal: null })}
          isDestructive={!!state.confirmModal.isDestructive}
        />
      )}

      {state.isReassignModalOpen && state.job && (
        <ReassignTechnicianModal
          job={state.job}
          technicians={state.technicians}
          onClose={() => dispatch({ type: 'SET_REASSIGN_MODAL', isOpen: false })}
          onSuccess={() => {
            dispatch({ type: 'SET_REASSIGN_MODAL', isOpen: false });
            fetchData();
          }}
        />
      )}

      {/* Modern Print Progress Modal for Job Card */}
      <PrintProgressModal state={jobCardPrintState} onClose={() => setJobCardPrintState(null)} />
    </div>
  );
}
