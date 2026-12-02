import { getStatusBadgeConfig, getPriorityBadgeConfig } from './badgeConfig';

describe('Badge Configuration & Styling (@repairshop/shared/badgeConfig.ts)', () => {
  describe('getStatusBadgeConfig', () => {
    it('maps repair job statuses to appropriate color badge variants', () => {
      expect(getStatusBadgeConfig('Received')).toEqual({ label: 'Received', variant: 'neutral' });
      expect(getStatusBadgeConfig('Assigned')).toEqual({ label: 'Assigned', variant: 'neutral' });
      expect(getStatusBadgeConfig('In Progress')).toEqual({ label: 'In Progress', variant: 'accent' });
      expect(getStatusBadgeConfig('Waiting for Materials')).toEqual({ label: 'Waiting for Materials', variant: 'warning' });
      expect(getStatusBadgeConfig('Completed')).toEqual({ label: 'Completed', variant: 'success' });
      expect(getStatusBadgeConfig('Not Repairable')).toEqual({ label: 'Not Repairable', variant: 'danger' });
      expect(getStatusBadgeConfig('Delivered')).toEqual({ label: 'Delivered', variant: 'accent' });
      expect(getStatusBadgeConfig('Cancelled')).toEqual({ label: 'Cancelled', variant: 'danger' });
    });

    it('defaults to neutral variant for unmapped statuses', () => {
      expect(getStatusBadgeConfig('UnknownStatus')).toEqual({ label: 'UnknownStatus', variant: 'neutral' });
    });
  });

  describe('getPriorityBadgeConfig', () => {
    it('maps priorities to danger, warning, and success badge variants', () => {
      expect(getPriorityBadgeConfig('Urgent')).toEqual({ label: 'Urgent', variant: 'danger' });
      expect(getPriorityBadgeConfig('High')).toEqual({ label: 'High', variant: 'warning' });
      expect(getPriorityBadgeConfig('Medium')).toEqual({ label: 'Medium', variant: 'warning' });
      expect(getPriorityBadgeConfig('Low')).toEqual({ label: 'Low', variant: 'success' });
    });

    it('defaults to neutral variant for Normal or unknown priority tags', () => {
      expect(getPriorityBadgeConfig('Normal')).toEqual({ label: 'Normal', variant: 'neutral' });
      expect(getPriorityBadgeConfig('Unknown')).toEqual({ label: 'Unknown', variant: 'neutral' });
    });
  });
});
