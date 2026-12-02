import React from 'react';
import { Job, User, canEditJobVisitType, canMarkJobDelivered, GRAVITAS_TOKENS } from '@repairshop/shared';
import { Card } from "@/components/common/Card";
import { Button } from "@/components/common/Button";
import { Select } from "@/components/common/Select";
import { StatusBadge } from "@/components/common/StatusBadge";
import { PriorityBadge } from "@/components/common/PriorityBadge";
import { Edit, Save, CheckCircle2, AlertCircle } from "lucide-react";
import { useAppConfig } from "@/context/AppConfigContext";
import { useAuth } from "@/context/AuthContext";

interface JobConfigCardProps {
  job: Job;
  isEditing: boolean;
  setIsEditing: (val: boolean) => void;
  editForm: Partial<Job>;
  setEditForm: (form: Partial<Job>) => void;
  technicians: User[];
  onSaveJob: () => void;
  onManageTechnicians: () => void;
  saving?: boolean;
}

export function JobConfigCard({
  job, isEditing, setIsEditing, editForm, setEditForm, technicians, onSaveJob, onManageTechnicians, saving = false
}: JobConfigCardProps) {
  const { config } = useAppConfig();
  const { role } = useAuth();
  const visitTypeEditable = canEditJobVisitType(role, job.status);

  const isDirty = React.useMemo(() => {
    if (!editForm) return false;
    return (
      (editForm.status !== undefined && editForm.status !== job.status) ||
      (editForm.priority !== undefined && editForm.priority !== job.priority) ||
      (visitTypeEditable && editForm.job_type !== undefined && editForm.job_type !== job.job_type)
    );
  }, [editForm, job, visitTypeEditable]);

  if (isEditing) {
    return (
      <Card noAccentLine className="overflow-hidden">
        <div className="p-6 border-b border-admin-border flex justify-between items-center">
          <h3 className="text-lg font-semibold leading-none tracking-tight">Edit Job Config</h3>
          {isDirty ? (
            <span className="flex items-center gap-1.5 text-xs text-admin-waiting-text font-semibold bg-admin-waiting-bg px-2.5 py-0.5 rounded-full border border-admin-waiting-border">
              <span className="w-1.5 h-1.5 rounded-full bg-admin-waiting-text" />
              Unsaved changes
            </span>
          ) : (
            <span className="flex items-center gap-1 text-xs text-admin-text-secondary font-medium">
              <CheckCircle2 size={12} className="text-admin-completed-text" />
              In sync
            </span>
          )}
        </div>
        <div className="p-6 pt-0 space-y-4 mt-4">
          <div>
            <label className="block text-sm font-medium text-admin-text-secondary mb-1">Status</label>
            <Select 
              value={editForm.status} 
              onChange={e => setEditForm({...editForm, status: e.target.value as any})}
              disabled={saving}
            >
              {(config.jobStatuses.some(s => s.id === 'Not Repairable')
                ? config.jobStatuses
                : [...config.jobStatuses, { id: 'Not Repairable', color_hex: GRAVITAS_TOKENS.color.status.danger.text, sort_order: 7 }]
              )
                .filter(s => s.id !== 'Delivered' || job.status === 'Delivered' || canMarkJobDelivered(role, job.status))
                .map(s => (
                  <option key={s.id} value={s.id}>{s.id}</option>
                ))}
            </Select>
          </div>
          <div>
            <label className="block text-sm font-medium text-admin-text-secondary mb-1">Priority</label>
            <Select 
              value={editForm.priority} 
              onChange={e => setEditForm({...editForm, priority: e.target.value as any})}
              disabled={saving}
            >
              {config.priorities.map(p => (
                <option key={p.id} value={p.id}>{p.id}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-sm font-medium text-admin-text-secondary mb-1">Job Type</label>
            {visitTypeEditable ? (
              <Select 
                value={editForm.job_type} 
                onChange={e => setEditForm({...editForm, job_type: e.target.value as any})}
                disabled={saving}
              >
                {config.serviceLocations.map(l => (
                  <option key={l.id} value={l.id}>{l.id}</option>
                ))}
              </Select>
            ) : (
              <div className="px-3 py-2 rounded-lg border border-admin-border bg-admin-bg-subtle text-sm font-medium text-admin-text-primary">
                {job.job_type}
                <p className="text-xs font-normal text-admin-text-muted mt-0.5">
                  {job.status === 'Delivered'
                    ? 'Visit type cannot be changed once Delivered.'
                    : 'Only reception or admin can change visit type.'}
                </p>
              </div>
            )}
          </div>
        </div>
        <div className="flex justify-between items-center border-t border-admin-border p-4 bg-admin-bg-subtle rounded-b-xl">
          <Button 
            variant="ghost" 
            onClick={() => { setIsEditing(false); setEditForm(job); }} 
            size="sm"
            disabled={saving}
          >
            Cancel
          </Button>
          <div className="flex items-center gap-2">
            <Button 
              onClick={onSaveJob} 
              leftIcon={<Save size={15} />} 
              size="sm"
              disabled={!isDirty || saving}
              isLoading={saving}
            >
              {isDirty ? 'Save Changes' : 'Saved'}
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <div className="flex flex-row justify-between items-center p-6 border-b border-admin-border">
        <h3 className="text-lg font-semibold leading-none tracking-tight">Job Config</h3>
        <Button variant="ghost" onClick={() => setIsEditing(true)} leftIcon={<Edit size={16} />} size="sm">Edit</Button>
      </div>
      <div className="p-6 pt-0 space-y-4 text-sm mt-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="text-admin-text-muted mb-1 text-xs uppercase tracking-wider">Status</div>
            <StatusBadge status={job.status} />
          </div>
          <div>
            <div className="text-admin-text-muted mb-1 text-xs uppercase tracking-wider">Priority</div>
            <PriorityBadge priority={job.priority} />
          </div>
          <div>
            <div className="text-admin-text-muted mb-1 text-xs uppercase tracking-wider">Job Type</div>
            <div className="font-medium text-admin-text-primary">{job.job_type}</div>
          </div>
          <div>
            <div className="text-admin-text-muted mb-1 text-xs uppercase tracking-wider">Created At</div>
            <div className="font-medium text-admin-text-primary">{new Date(job.created_at).toLocaleDateString()}</div>
          </div>
        </div>
        <div className="bg-admin-bg-subtle p-4 rounded-lg border border-admin-border mt-2">
          <div className="flex justify-between items-center mb-2">
            <div className="text-admin-text-muted text-xs uppercase tracking-wider">Assigned Technicians</div>
            <Button variant="ghost" size="sm" onClick={onManageTechnicians} className="h-6 text-xs px-2">Manage</Button>
          </div>
          
          <div className="space-y-2">
            {job.job_technicians && job.job_technicians.filter(jt => !(jt as any).removed_at).length > 0 ? (
              job.job_technicians.filter(jt => !(jt as any).removed_at).map(jt => (
                <div key={jt.technician_id}>
                  <div className="font-bold text-admin-text-primary text-base">{jt.technician?.name || 'Unknown'}</div>
                  {(jt.technician as any)?.phone && (
                    <div className="text-admin-text-secondary text-xs mt-0.5">
                      <a href={`tel:${(jt.technician as any).phone}`} className="hover:text-admin-text-primary transition-colors">
                        {(jt.technician as any).phone}
                      </a>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div className="font-bold text-admin-text-primary text-base">Unassigned</div>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
