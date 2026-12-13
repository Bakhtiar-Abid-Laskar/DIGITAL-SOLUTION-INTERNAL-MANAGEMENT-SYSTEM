import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Job, User } from '@repairshop/shared';
import { Check } from 'lucide-react';
import { Button } from '../common/Button';
import { Modal } from '../common/Modal';

export default function ReassignTechnicianModal({ 
  job, 
  technicians, 
  onClose, 
  onSuccess 
}: { 
  job: Job; 
  technicians: User[]; 
  onClose: () => void; 
  onSuccess: () => void; 
}) {
  const initialTechs = job.job_technicians?.filter(jt => !jt.removed_at).map(jt => jt.technician_id) || (job.technician_id ? [job.technician_id] : []);
  const [selectedTechs, setSelectedTechs] = useState<string[]>(initialTechs);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const isCompleted = job.status === 'Completed';

  const toggleTech = (techId: string) => {
    // If completed, cannot remove originally assigned technicians
    if (isCompleted && initialTechs.includes(techId) && selectedTechs.includes(techId)) {
      setError('Cannot remove technicians from a completed job.');
      return;
    }
    setError('');

    if (selectedTechs.includes(techId)) {
      setSelectedTechs(prev => prev.filter(id => id !== techId));
    } else {
      setSelectedTechs(prev => [...prev, techId]);
    }
  };

  const handleSave = async () => {
    setLoading(true);
    setError('');

    try {
      const toAdd = selectedTechs.filter(id => !initialTechs.includes(id));
      const toRemove = initialTechs.filter(id => !selectedTechs.includes(id));

      if (toAdd.length > 0) {
        const { error: addErr } = await supabase
          .from('job_technicians')
          .insert(toAdd.map(id => ({ job_id: job.id, technician_id: id })));
        if (addErr) throw new Error(addErr.message);
      }

      if (toRemove.length > 0) {
        const { error: removeErr } = await supabase
          .from('job_technicians')
          .update({ removed_at: new Date().toISOString() })
          .in('technician_id', toRemove)
          .eq('job_id', job.id)
          .is('removed_at', null);
        if (removeErr) throw new Error(removeErr.message);
      }

      // Also update the legacy technician_id for backward compatibility
      if (toAdd.length > 0 || toRemove.length > 0) {
        const primaryTech = selectedTechs.length > 0 ? selectedTechs[0] : null;
        await supabase.from('jobs').update({ technician_id: primaryTech }).eq('id', job.id);
      }

      onSuccess();
    } catch (err: any) {
      setError(err.message || 'Failed to update technicians');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      title="Assign Technicians"
      size="md"
      closeOnOutsideClick={false}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={loading}
            isLoading={loading}
          >
            Save Assignments
          </Button>
        </>
      }
    >
      <p className="text-sm text-admin-text-secondary mb-4">
        Assigning to Job <strong className="font-mono text-admin-text-primary">{job.job_code}</strong> ({job.device_type || (job as any).device_type_id || 'Device'})
      </p>

      {error && (
        <div role="alert" className="mb-4 p-3 bg-admin-urgent-bg text-admin-urgent-fg rounded-md border border-admin-urgent-border text-sm">
          {error}
        </div>
      )}

      <div className="block text-sm font-medium text-admin-text-primary mb-3">Select Technicians</div>
      <div className="space-y-2">
        {technicians.map(t => {
          const isSelected = selectedTechs.includes(t.id);
          const isLocked = isCompleted && initialTechs.includes(t.id);

          return (
            <button
              key={t.id}
              type="button"
              disabled={isLocked}
              aria-pressed={isSelected}
              onClick={() => !isLocked && toggleTech(t.id)}
              className={`w-full text-left min-h-[44px] flex items-center justify-between p-3 border rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-admin-accent ${
                isLocked
                  ? 'bg-admin-bg-subtle border-admin-border opacity-70 cursor-not-allowed'
                  : isSelected
                    ? 'bg-admin-accent-subtle border-admin-accent cursor-pointer'
                    : 'bg-admin-bg-surface border-admin-border hover:border-admin-border-control cursor-pointer'
              }`}
            >
              <div>
                <div className="font-medium text-admin-text-primary">{t.name}</div>
                {isLocked && <div className="text-xs text-admin-text-muted mt-1">Locked (Job Completed)</div>}
              </div>
              {isSelected && (
                <div className="h-5 w-5 rounded-full bg-admin-accent flex items-center justify-center shrink-0">
                  <Check size={12} color="white" />
                </div>
              )}
            </button>
          );
        })}

        {technicians.length === 0 && (
          <div className="text-sm text-admin-text-muted py-4 text-center border border-dashed border-admin-border rounded-md">
            No active technicians found.
          </div>
        )}
      </div>
    </Modal>
  );
}
