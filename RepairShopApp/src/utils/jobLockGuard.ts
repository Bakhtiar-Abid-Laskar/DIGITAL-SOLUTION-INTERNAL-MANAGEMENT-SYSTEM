import {
  getTechnicianJobLockMessage,
  isJobLockedForRole,
} from '@repairshop/shared';
import { supabase } from '../lib/supabase';

/**
 * Typed error raised when a technician attempts to mutate a job whose current
 * server status is Completed, Not Repairable, or Delivered.
 */
export class JobLockedError extends Error {
  readonly code = 'JOB_LOCKED';
  readonly status: string;

  constructor(status: string, message?: string) {
    super(message || getTechnicianJobLockMessage(status));
    this.name = 'JobLockedError';
    this.status = status;
  }
}

export function isJobLockedError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof JobLockedError) return true;
  const msg =
    typeof err === 'string'
      ? err
      : typeof (err as { message?: unknown })?.message === 'string'
        ? (err as { message: string }).message
        : '';
  return msg.includes('JOB_LOCKED') || msg.toLowerCase().includes('job is locked');
}

/**
 * Queries the authoritative job status from Supabase before performing any
 * technician mutation (status update, material insert/confirm, or selfie upload),
 * rejecting immediately if locked.
 */
export async function assertJobUnlockedForActor(
  jobId: string,
  role?: string | null
): Promise<string> {
  if (!role || role.trim().toLowerCase() !== 'technician') {
    return '';
  }

  const { data, error } = await supabase
    .from('jobs')
    .select('id, status')
    .eq('id', jobId)
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Unable to verify current job status.');
  }

  if (isJobLockedForRole(role, data.status)) {
    throw new JobLockedError(data.status);
  }

  return data.status;
}
