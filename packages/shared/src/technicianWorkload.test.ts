import {
  TECHNICIAN_WORKLOAD_THRESHOLDS,
  computeTechnicianWorkloads,
  getTechnicianWorkloadStatus,
  isWorkloadActiveJobStatus,
} from './technicianWorkload';

describe('technicianWorkload', () => {
  it('classifies boundary counts accurately using centralized step-of-5 thresholds & 4 colors', () => {
    expect(TECHNICIAN_WORKLOAD_THRESHOLDS).toEqual({
      idleMax: 0,
      lightMax: 5,
      moderateMax: 10,
      swampedMin: 11,
    });

    expect(getTechnicianWorkloadStatus(0)).toEqual({
      level: 'idle',
      label: 'Idle',
      badgeVariant: 'accent',
      barPercent: 0,
    });

    expect(getTechnicianWorkloadStatus(1)).toEqual({
      level: 'light',
      label: 'Light',
      badgeVariant: 'success',
      barPercent: 9,
    });

    expect(getTechnicianWorkloadStatus(5)).toEqual({
      level: 'light',
      label: 'Light',
      badgeVariant: 'success',
      barPercent: 45,
    });

    expect(getTechnicianWorkloadStatus(6)).toEqual({
      level: 'moderate',
      label: 'Moderate',
      badgeVariant: 'warning',
      barPercent: 55,
    });

    expect(getTechnicianWorkloadStatus(10)).toEqual({
      level: 'moderate',
      label: 'Moderate',
      badgeVariant: 'warning',
      barPercent: 91,
    });

    expect(getTechnicianWorkloadStatus(11)).toEqual({
      level: 'swamped',
      label: 'Swamped',
      badgeVariant: 'danger',
      barPercent: 100,
    });

    expect(getTechnicianWorkloadStatus(40)).toEqual({
      level: 'swamped',
      label: 'Swamped',
      badgeVariant: 'danger',
      barPercent: 100,
    });
  });

  it('guards against negative or non-finite active counts', () => {
    expect(getTechnicianWorkloadStatus(-3)).toEqual({
      level: 'idle',
      label: 'Idle',
      badgeVariant: 'accent',
      barPercent: 0,
    });
    expect(getTechnicianWorkloadStatus(Number.NaN).level).toBe('idle');
  });

  it('excludes Completed, Not Repairable, Delivered, and Cancelled statuses case-insensitively', () => {
    expect(isWorkloadActiveJobStatus('Received')).toBe(true);
    expect(isWorkloadActiveJobStatus(' in progress ')).toBe(true);
    expect(isWorkloadActiveJobStatus('Waiting for Materials')).toBe(true);
    expect(isWorkloadActiveJobStatus('Delay for Customer Response')).toBe(true);
    expect(isWorkloadActiveJobStatus('Other')).toBe(true);

    expect(isWorkloadActiveJobStatus('Completed')).toBe(false);
    expect(isWorkloadActiveJobStatus('completed')).toBe(false);
    expect(isWorkloadActiveJobStatus('Not Repairable')).toBe(false);
    expect(isWorkloadActiveJobStatus('Delivered')).toBe(false);
    expect(isWorkloadActiveJobStatus('Cancelled')).toBe(false);
  });

  it('deduplicates multi-technician jobs, ignores removed assignments, and excludes deactivated techs', () => {
    const technicians = [
      { id: 't1', name: 'Aman', is_active: true },
      { id: 't2', name: 'Bikram', is_active: true },
      { id: 't3', name: 'Chirag', is_active: true },
      { id: 't4', name: 'Deepak', is_active: false },
    ];

    const jobs = [
      // t1 appears in both technician_id and job_technicians -> must count once for t1, plus once for t2
      {
        id: 'j1',
        status: 'In Progress',
        technician_id: 't1',
        job_technicians: [
          { technician_id: 't1', removed_at: null },
          { technician_id: 't2', removed_at: null },
          { technician_id: 't3', removed_at: '2026-12-01T10:00:00Z' },
        ],
      },
      // 4 more active jobs for t1 -> total 5 (Light / green, <=5)
      { id: 'j2', status: 'Received', technician_id: 't1', job_technicians: [] },
      { id: 'j3', status: 'Waiting for Materials', technician_id: 't1', job_technicians: [] },
      { id: 'j4', status: 'Delay for Customer Response', technician_id: 't1', job_technicians: [] },
      { id: 'j5', status: 'Other', technician_id: 't1', job_technicians: [] },
      // Terminal jobs for t3 & t2 -> must NOT count toward active workload
      { id: 'j6', status: 'Completed', technician_id: 't3', job_technicians: [] },
      { id: 'j7', status: 'Not Repairable', technician_id: 't3', job_technicians: [] },
      { id: 'j8', status: 'Delivered', technician_id: 't3', job_technicians: [] },
      { id: 'j9', status: 'Cancelled', technician_id: 't2', job_technicians: [] },
      // Active job on deactivated tech -> tech excluded
      { id: 'j10', status: 'In Progress', technician_id: 't4', job_technicians: [] },
    ];

    const result = computeTechnicianWorkloads(technicians, jobs);
    expect(result.map((entry) => entry.technician.id)).toEqual(['t1', 't2', 't3']);

    expect(result[0]).toMatchObject({
      technician: { id: 't1', name: 'Aman' },
      activeCount: 5,
      workload: { level: 'light', label: 'Light', badgeVariant: 'success', barPercent: 45 },
      breakdown: {
        'In Progress': 1,
        Received: 1,
        'Waiting for Materials': 1,
        'Delay for Customer Response': 1,
        Other: 1,
      },
    });

    expect(result[1]).toMatchObject({
      technician: { id: 't2', name: 'Bikram' },
      activeCount: 1,
      workload: { level: 'light', label: 'Light', badgeVariant: 'success', barPercent: 9 },
      breakdown: { 'In Progress': 1 },
    });

    expect(result[2]).toMatchObject({
      technician: { id: 't3', name: 'Chirag' },
      activeCount: 0,
      workload: { level: 'idle', label: 'Idle', badgeVariant: 'accent', barPercent: 0 },
      breakdown: {},
    });
  });
});
