import { OPEN_JOB_STATUSES } from './jobFilters';
import { JobStatus } from './types';

export type WorkloadLevel = 'idle' | 'light' | 'moderate' | 'swamped';
export type WorkloadBadgeVariant = 'accent' | 'success' | 'warning' | 'danger';

export interface WorkloadThresholds {
  idleMax: number;
  lightMax: number;
  moderateMax: number;
  swampedMin: number;
}

/**
 * Single configurable threshold definition for technician workload levels.
 * Idle (blue): 0 active jobs, Light (green): 1-5 active jobs,
 * Moderate (yellow): 6-10 active jobs, Swamped (red): 11+ active jobs.
 */
export const TECHNICIAN_WORKLOAD_THRESHOLDS: Readonly<WorkloadThresholds> = {
  idleMax: 0,
  lightMax: 5,
  moderateMax: 10,
  swampedMin: 11,
} as const;

export const WORKLOAD_ACTIVE_JOB_STATUSES: readonly JobStatus[] = OPEN_JOB_STATUSES;

const ACTIVE_STATUS_CANONICAL_BY_KEY = new Map<string, JobStatus>(
  WORKLOAD_ACTIVE_JOB_STATUSES.map((status) => [status.trim().toLowerCase(), status]),
);

export interface TechnicianWorkloadStatus {
  level: WorkloadLevel;
  label: 'Idle' | 'Light' | 'Moderate' | 'Swamped';
  badgeVariant: WorkloadBadgeVariant;
  barPercent: number;
}

export interface WorkloadTechnicianInput {
  id: string;
  name: string;
  is_active?: boolean | null;
}

export interface WorkloadJobInput {
  id: string;
  status: string;
  technician_id?: string | null;
  job_technicians?: Array<{
    technician_id: string;
    removed_at?: string | null;
  }> | null;
}

export interface TechnicianWorkloadEntry<T extends WorkloadTechnicianInput = WorkloadTechnicianInput> {
  technician: T;
  activeCount: number;
  breakdown: Record<string, number>;
  workload: TechnicianWorkloadStatus;
}

/**
 * Normalizes and validates whether a job status counts toward active technician workload.
 * Excludes terminal states ('Completed', 'Not Repairable', 'Delivered', 'Cancelled').
 */
export function getCanonicalWorkloadStatus(status: string | null | undefined): JobStatus | null {
  if (!status) return null;
  return ACTIVE_STATUS_CANONICAL_BY_KEY.get(status.trim().toLowerCase()) ?? null;
}

export function isWorkloadActiveJobStatus(status: string | null | undefined): boolean {
  return getCanonicalWorkloadStatus(status) !== null;
}

/**
 * Maps an active job count to its workload level, display label, semantic badge variant,
 * and proportional progress percentage capped at 100%.
 */
export function getTechnicianWorkloadStatus(
  activeCount: number,
  thresholds: Readonly<WorkloadThresholds> = TECHNICIAN_WORKLOAD_THRESHOLDS,
): TechnicianWorkloadStatus {
  const safeCount = Number.isFinite(activeCount) ? Math.max(0, Math.floor(activeCount)) : 0;

  if (safeCount <= thresholds.idleMax) {
    return {
      level: 'idle',
      label: 'Idle',
      badgeVariant: 'accent',
      barPercent: 0,
    };
  }

  const denominator = Math.max(1, thresholds.swampedMin);

  if (safeCount <= thresholds.lightMax) {
    return {
      level: 'light',
      label: 'Light',
      badgeVariant: 'success',
      barPercent: Math.min(100, Math.round((safeCount / denominator) * 100)),
    };
  }

  if (safeCount <= thresholds.moderateMax) {
    return {
      level: 'moderate',
      label: 'Moderate',
      badgeVariant: 'warning',
      barPercent: Math.min(100, Math.round((safeCount / denominator) * 100)),
    };
  }

  return {
    level: 'swamped',
    label: 'Swamped',
    badgeVariant: 'danger',
    barPercent: 100,
  };
}

/**
 * Aggregates active workload per active technician across both single-technician
 * (`technician_id`) and multi-technician (`job_technicians`) assignments, counting
 * each job at most once per technician and excluding deactivated technicians.
 */
export function computeTechnicianWorkloads<T extends WorkloadTechnicianInput>(
  technicians: readonly T[],
  jobs: readonly WorkloadJobInput[],
  thresholds: Readonly<WorkloadThresholds> = TECHNICIAN_WORKLOAD_THRESHOLDS,
): TechnicianWorkloadEntry<T>[] {
  const activeTechnicians = technicians.filter((tech) => tech.is_active !== false);
  const techMap = new Map<
    string,
    {
      technician: T;
      seenJobIds: Set<string>;
      breakdown: Record<string, number>;
    }
  >();

  for (const technician of activeTechnicians) {
    if (!techMap.has(technician.id)) {
      techMap.set(technician.id, {
        technician,
        seenJobIds: new Set<string>(),
        breakdown: {},
      });
    }
  }

  for (const job of jobs) {
    const canonicalStatus = getCanonicalWorkloadStatus(job.status);
    if (!canonicalStatus) continue;

    const assignedTechIds = new Set<string>();
    if (job.technician_id) {
      assignedTechIds.add(job.technician_id);
    }
    for (const jt of job.job_technicians || []) {
      if (jt.technician_id && !jt.removed_at) {
        assignedTechIds.add(jt.technician_id);
      }
    }

    for (const techId of assignedTechIds) {
      const entry = techMap.get(techId);
      if (!entry || entry.seenJobIds.has(job.id)) continue;
      entry.seenJobIds.add(job.id);
      entry.breakdown[canonicalStatus] = (entry.breakdown[canonicalStatus] || 0) + 1;
    }
  }

  return Array.from(techMap.values())
    .map(({ technician, seenJobIds, breakdown }) => {
      const activeCount = seenJobIds.size;
      return {
        technician,
        activeCount,
        breakdown,
        workload: getTechnicianWorkloadStatus(activeCount, thresholds),
      };
    })
    .sort((a, b) => {
      if (b.activeCount !== a.activeCount) {
        return b.activeCount - a.activeCount;
      }
      return a.technician.name.localeCompare(b.technician.name);
    });
}
