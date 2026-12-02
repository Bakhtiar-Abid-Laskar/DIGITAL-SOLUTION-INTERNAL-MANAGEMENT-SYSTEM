export type BadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'neutral' | 'accent';

export interface BadgeConfig {
  label: string;
  variant: BadgeVariant;
}

export function getStatusBadgeConfig(status: string): BadgeConfig {
  let variant: BadgeVariant = 'neutral';

  switch (status) {
    case 'Received':
    case 'Assigned':
    case 'Other':
      variant = 'neutral';
      break;
    case 'In Progress':
    case 'Delivered':
      variant = 'accent';
      break;
    case 'Waiting for Materials':
    case 'Delay for Customer Response':
      variant = 'warning';
      break;
    case 'Completed':
      variant = 'success';
      break;
    case 'Not Repairable':
    case 'Cancelled':
      variant = 'danger';
      break;
  }

  return { label: status, variant };
}

export function getPriorityBadgeConfig(priority: string): BadgeConfig {
  let variant: BadgeVariant = 'neutral';

  switch (priority) {
    case 'Urgent':
      variant = 'danger';
      break;
    case 'High':
    case 'Medium':
      variant = 'warning';
      break;
    case 'Low':
      variant = 'success';
      break;
    case 'Normal':
    default:
      variant = 'neutral';
      break;
  }

  return { label: priority, variant };
}
