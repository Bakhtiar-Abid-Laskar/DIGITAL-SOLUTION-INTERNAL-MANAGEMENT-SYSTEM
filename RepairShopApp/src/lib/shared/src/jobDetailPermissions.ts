export type UserRole = 'admin' | 'receptionist' | 'technician';

export type JobActionType = 'print_job_card' | 'whatsapp' | 'billing';

export interface JobActionPermissionConfig {
  print_job_card: boolean;
  whatsapp: boolean;
  billing: boolean;
}

/**
 * Single permission map defining which roles can perform actions on the Job Details screen.
 * Admin has complete superset capabilities matching and exceeding Receptionist.
 * Technicians have strict role boundaries: no printing job card, no WhatsApp, no billing.
 */
export const JOB_DETAIL_ROLE_PERMISSIONS: Record<UserRole, JobActionPermissionConfig> = {
  admin: {
    print_job_card: true,
    whatsapp: true,
    billing: true,
  },
  receptionist: {
    print_job_card: true,
    whatsapp: true,
    billing: true,
  },
  technician: {
    print_job_card: false,
    whatsapp: false,
    billing: false,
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
