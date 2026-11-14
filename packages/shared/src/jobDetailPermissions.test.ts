import {
  JOB_DETAIL_ROLE_PERMISSIONS,
  canPerformJobAction,
  resolveJobBillingState,
  JobActionType,
  UserRole,
} from './jobDetailPermissions';

describe('Job Details Role Permissions & Actions Policy', () => {
  describe('Role-Based Action Visibility Map', () => {
    const actions: JobActionType[] = ['print_job_card', 'whatsapp', 'billing'];

    it('grants Admin complete superset permissions matching Receptionist', () => {
      actions.forEach((action) => {
        expect(JOB_DETAIL_ROLE_PERMISSIONS.admin[action]).toBe(true);
        expect(canPerformJobAction('admin', action)).toBe(true);
        expect(canPerformJobAction('ADMIN', action)).toBe(true);
      });
    });

    it('grants Receptionist permissions for job card, whatsapp, and billing', () => {
      actions.forEach((action) => {
        expect(JOB_DETAIL_ROLE_PERMISSIONS.receptionist[action]).toBe(true);
        expect(canPerformJobAction('receptionist', action)).toBe(true);
        expect(canPerformJobAction('Receptionist', action)).toBe(true);
      });
    });

    it('strictly forbids Technician from printing job card, whatsapp, and billing', () => {
      actions.forEach((action) => {
        expect(JOB_DETAIL_ROLE_PERMISSIONS.technician[action]).toBe(false);
        expect(canPerformJobAction('technician', action)).toBe(false);
        expect(canPerformJobAction('TECHNICIAN', action)).toBe(false);
      });
    });

    it('denies permissions when role is null, undefined, or invalid', () => {
      actions.forEach((action) => {
        expect(canPerformJobAction(null, action)).toBe(false);
        expect(canPerformJobAction(undefined, action)).toBe(false);
        expect(canPerformJobAction('' as any, action)).toBe(false);
        expect(canPerformJobAction('guest' as any, action)).toBe(false);
      });
    });
  });

  describe('resolveJobBillingState (Already-Billed and Status Parity)', () => {
    it('shows "Generate Bill" for unbilled job with normal active status', () => {
      const res = resolveJobBillingState(false, 'Received');
      expect(res.buttonLabel).toBe('Generate Bill');
      expect(res.buttonVariant).toBe('primary');
      expect(res.disabled).toBe(false);
      expect(res.hasInvoice).toBe(false);
    });

    it('shows "Generate Bill" for unbilled job with "Completed" status', () => {
      const res = resolveJobBillingState(false, 'Completed');
      expect(res.buttonLabel).toBe('Generate Bill');
      expect(res.buttonVariant).toBe('primary');
      expect(res.disabled).toBe(false);
      expect(res.hasInvoice).toBe(false);
    });

    it('shows "View Bill" when invoice exists, preventing duplicate creation', () => {
      const res = resolveJobBillingState(true, 'Received');
      expect(res.buttonLabel).toBe('View Bill');
      expect(res.buttonVariant).toBe('primary');
      expect(res.disabled).toBe(false);
      expect(res.hasInvoice).toBe(true);
    });

    it('shows "View Bill" when invoice exists for a completed job', () => {
      const res = resolveJobBillingState(true, 'Completed');
      expect(res.buttonLabel).toBe('View Bill');
      expect(res.buttonVariant).toBe('primary');
      expect(res.disabled).toBe(false);
      expect(res.hasInvoice).toBe(true);
    });

    it('disables billing action when job is Cancelled and unbilled', () => {
      const res = resolveJobBillingState(false, 'Cancelled');
      expect(res.buttonLabel).toBe('Job Cancelled');
      expect(res.buttonVariant).toBe('secondary');
      expect(res.disabled).toBe(true);
      expect(res.hasInvoice).toBe(false);
    });

    it('still allows viewing bill if job was already billed prior to cancellation', () => {
      const res = resolveJobBillingState(true, 'Cancelled');
      expect(res.buttonLabel).toBe('View Bill');
      expect(res.disabled).toBe(false);
      expect(res.hasInvoice).toBe(true);
    });
  });
});
