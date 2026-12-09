export type UserRole = 'admin' | 'receptionist' | 'technician';

export const TECHNICIAN_LOCKED_STATUSES = [
  'Completed',
  'Not Repairable',
  'Delivered',
] as const;

export function normalizeJobStatusKey(status?: string | null): string {
  return (status || '').trim().toLowerCase().replace(/_/g, ' ');
}

/**
 * Returns true if the job status belongs to the technician read-only lock set
 * ('Completed', 'Not Repairable', 'Delivered').
 */
export function isTechnicianLockedStatus(jobStatus?: string | null): boolean {
  const normalized = normalizeJobStatusKey(jobStatus);
  return TECHNICIAN_LOCKED_STATUSES.some((s) => normalizeJobStatusKey(s) === normalized);
}

/**
 * Returns true when the given role is locked from mutating a job (status, notes,
 * service type, onsite photos, or materials). Only technicians are locked;
 * admin and receptionist retain full edit/delivery capabilities.
 */
export function isJobLockedForRole(
  role: string | null | undefined,
  jobStatus?: string | null
): boolean {
  if (!role || role.trim().toLowerCase() !== 'technician') return false;
  return isTechnicianLockedStatus(jobStatus);
}

export function getTechnicianJobLockMessage(jobStatus?: string | null): string {
  const label = (jobStatus || '').trim() || 'Completed';
  return `This job is ${label} and can no longer be modified.`;
}

export type JobActionType = 'print_job_card' | 'whatsapp' | 'billing' | 'edit_visit_type' | 'mark_delivered';

export interface JobActionPermissionConfig {
  print_job_card: boolean;
  whatsapp: boolean;
  billing: boolean;
  edit_visit_type: boolean;
  mark_delivered: boolean;
}

/**
 * Single permission map defining which roles can perform actions on the Job Details screen.
 * Admin has complete superset capabilities matching and exceeding Receptionist.
 * Technicians have strict role boundaries: no printing job card, no WhatsApp, no billing, no visit type edits, no marking Delivered.
 */
export const JOB_DETAIL_ROLE_PERMISSIONS: Record<UserRole, JobActionPermissionConfig> = {
  admin: {
    print_job_card: true,
    whatsapp: true,
    billing: true,
    edit_visit_type: true,
    mark_delivered: true,
  },
  receptionist: {
    print_job_card: true,
    whatsapp: true,
    billing: true,
    edit_visit_type: true,
    mark_delivered: true,
  },
  technician: {
    print_job_card: false,
    whatsapp: false,
    billing: false,
    edit_visit_type: false,
    mark_delivered: false,
  },
};

/**
 * Checks whether a role has permission to perform a specific action on Job Details.
 */
export function canPerformJobAction(
  role: string | null | undefined,
  action: JobActionType
): boolean {
  if (!role) return false;
  const normalizedRole = role.toLowerCase() as UserRole;
  const permissions = JOB_DETAIL_ROLE_PERMISSIONS[normalizedRole];
  if (!permissions) return false;
  return !!permissions[action];
}

/**
 * Visit type (Inhouse / Onsite) can only be edited by admin or receptionist,
 * and only while the job has not reached 'Delivered' status (even if In Progress).
 */
export function canEditJobVisitType(
  role: string | null | undefined,
  jobStatus?: string | null
): boolean {
  if (!canPerformJobAction(role, 'edit_visit_type')) return false;
  return (jobStatus || '').trim().toLowerCase() !== 'delivered';
}

/**
 * Only admin and receptionist can mark a job as Delivered,
 * and strictly only when the job's current status is 'Completed'.
 */
export function canMarkJobDelivered(
  role: string | null | undefined,
  jobStatus?: string | null
): boolean {
  if (!canPerformJobAction(role, 'mark_delivered')) return false;
  return (jobStatus || '').trim().toLowerCase() === 'completed';
}

export interface JobBillingState {
  hasInvoice: boolean;
  isCancelled: boolean;
  buttonLabel: string;
  buttonVariant: 'primary' | 'secondary';
  disabled: boolean;
  hintText?: string;
}

/**
 * Resolves the billing button state based on whether an invoice exists
 * and the current status of the job.
 *
 * - If already billed: shows 'View Bill' (preventing duplicate bill creation).
 * - If not billed and Cancelled: disables button with 'Job Cancelled'.
 * - If not billed and active/completed: shows 'Generate Bill'.
 */
export function resolveJobBillingState(
  hasInvoice: boolean,
  jobStatus?: string | null
): JobBillingState {
  const isCancelled = (jobStatus || '').toLowerCase() === 'cancelled';

  if (hasInvoice) {
    return {
      hasInvoice: true,
      isCancelled,
      buttonLabel: 'View Bill',
      buttonVariant: 'primary',
      disabled: false,
      hintText: 'Bill already generated for this job',
    };
  }

  if (isCancelled) {
    return {
      hasInvoice: false,
      isCancelled: true,
      buttonLabel: 'Job Cancelled',
      buttonVariant: 'secondary',
      disabled: true,
      hintText: 'Cannot bill a cancelled job',
    };
  }

  return {
    hasInvoice: false,
    isCancelled: false,
    buttonLabel: 'Generate Bill',
    buttonVariant: 'primary',
    disabled: false,
  };
}
