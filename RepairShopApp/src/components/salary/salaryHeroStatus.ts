export type SalaryHeroDisplayStatus = 'preview' | 'paid' | 'draft' | 'not_processed';

/**
 * Derives SalaryHeroCard display status from record state/status instead of net_salary === 0,
 * so legitimate ₹0.00 paid or draft salary rows are not mislabeled "Not Processed".
 */
export function deriveSalaryHeroStatus(record: {
  id?: string | null;
  salary_id?: string | null;
  is_preview?: boolean;
  status?: string | null;
} | null | undefined): SalaryHeroDisplayStatus {
  if (!record) return 'not_processed';
  if (record.is_preview) return 'preview';
  if (record.status === 'paid') return 'paid';
  if (record.status === 'draft' || Boolean(record.id) || Boolean(record.salary_id)) return 'draft';
  return 'not_processed';
}
