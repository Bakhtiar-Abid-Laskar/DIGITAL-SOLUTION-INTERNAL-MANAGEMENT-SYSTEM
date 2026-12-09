import {
  JOB_DETAIL_ROLE_PERMISSIONS,
  TECHNICIAN_LOCKED_STATUSES,
  canPerformJobAction,
  canEditJobVisitType,
  canMarkJobDelivered,
  isTechnicianLockedStatus,
  isJobLockedForRole,
  getTechnicianJobLockMessage,
  resolveJobBillingState,
  JobActionType,
  UserRole,
} from './jobDetailPermissions';

describe('Job Details Role Permissions & Actions Policy', () => {
  describe('Role-Based Action Visibility Map', () => {
    const actions: JobActionType[] = ['print_job_card', 'whatsapp', 'billing', 'edit_visit_type', 'mark_delivered'];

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

  describe('canEditJobVisitType (Visit Type Lock Rules)', () => {
    const editableStatuses = ['Received', 'In Progress', 'Waiting for Materials', 'Completed', 'Cancelled'];

    it('allows Admin and Receptionist to edit visit type at every non-Delivered status', () => {
      editableStatuses.forEach((status) => {
        expect(canEditJobVisitType('admin', status)).toBe(true);
        expect(canEditJobVisitType('receptionist', status)).toBe(true);
      });
    });

    it('locks visit type for Admin and Receptionist once status is Delivered', () => {
      expect(canEditJobVisitType('admin', 'Delivered')).toBe(false);
      expect(canEditJobVisitType('receptionist', 'Delivered')).toBe(false);
      expect(canEditJobVisitType('admin', 'delivered')).toBe(false);
    });

    it('strictly forbids Technicians from editing visit type regardless of status', () => {
      [...editableStatuses, 'Delivered'].forEach((status) => {
        expect(canEditJobVisitType('technician', status)).toBe(false);
      });
    });

    it('denies missing or invalid roles', () => {
      expect(canEditJobVisitType(null, 'In Progress')).toBe(false);
      expect(canEditJobVisitType(undefined, 'Received')).toBe(false);
    });
  });

  describe('canMarkJobDelivered (Delivered Role & Strict Completed Guard)', () => {
    it('allows Admin and Receptionist to mark ONLY Completed jobs as Delivered', () => {
      ['Completed', 'completed', ' Completed '].forEach((status) => {
        expect(canMarkJobDelivered('admin', status)).toBe(true);
        expect(canMarkJobDelivered('receptionist', status)).toBe(true);
      });
    });

    it('denies Mark as Delivered for all non-Completed statuses', () => {
      [
        'Received',
        'In Progress',
        'Waiting for Materials',
        'Delay for Customer Response',
        'Other',
        'Not Repairable',
        'Delivered',
        'Cancelled',
        '',
        null,
        undefined,
      ].forEach((status) => {
        expect(canMarkJobDelivered('admin', status)).toBe(false);
        expect(canMarkJobDelivered('receptionist', status)).toBe(false);
      });
    });

    it('strictly forbids Technicians from marking any job Delivered', () => {
      ['Received', 'Completed', 'Not Repairable', 'Delivered'].forEach((status) => {
        expect(canMarkJobDelivered('technician', status)).toBe(false);
      });
    });
  });

  describe('isJobLockedForRole & isTechnicianLockedStatus (Technician Job Lock)', () => {
    it('defines Completed, Not Repairable, and Delivered as locked statuses', () => {
      expect(TECHNICIAN_LOCKED_STATUSES).toEqual(['Completed', 'Not Repairable', 'Delivered']);
    });

    it('locks Technicians for Completed, Not Repairable (including underscore/case variants), and Delivered', () => {
      ['Completed', 'completed', 'Not Repairable', 'not_repairable', 'Delivered', ' delivered '].forEach(
        (status) => {
          expect(isTechnicianLockedStatus(status)).toBe(true);
          expect(isJobLockedForRole('technician', status)).toBe(true);
          expect(isJobLockedForRole('TECHNICIAN', status)).toBe(true);
        }
      );
    });

    it('does NOT lock Technicians for active statuses so transitions TO Completed/Not Repairable work', () => {
      ['Received', 'In Progress', 'Waiting for Materials', 'Delay for Customer Response', 'Other', 'Cancelled', null].forEach(
        (status) => {
          expect(isTechnicianLockedStatus(status)).toBe(false);
          expect(isJobLockedForRole('technician', status)).toBe(false);
        }
      );
    });

    it('never locks Admin or Receptionist regardless of job status', () => {
      ['Received', 'In Progress', 'Completed', 'Not Repairable', 'Delivered', 'Cancelled'].forEach(
        (status) => {
          expect(isJobLockedForRole('admin', status)).toBe(false);
          expect(isJobLockedForRole('receptionist', status)).toBe(false);
        }
      );
    });

    it('formats clear read-only lock banner text', () => {
      expect(getTechnicianJobLockMessage('Completed')).toBe(
        'This job is Completed and can no longer be modified.'
      );
      expect(getTechnicianJobLockMessage('Not Repairable')).toBe(
        'This job is Not Repairable and can no longer be modified.'
      );
    });
  });
});
