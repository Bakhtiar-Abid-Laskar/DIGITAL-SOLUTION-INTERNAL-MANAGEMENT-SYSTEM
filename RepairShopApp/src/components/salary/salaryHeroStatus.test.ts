import { deriveSalaryHeroStatus } from './salaryHeroStatus';

describe('deriveSalaryHeroStatus (#14)', () => {
  it('returns paid when status is paid even if net_salary is 0', () => {
    expect(deriveSalaryHeroStatus({ id: 'sal-1', status: 'paid', net_salary: 0 } as any)).toBe('paid');
  });

  it('returns paid when status is paid and net_salary is positive', () => {
    expect(deriveSalaryHeroStatus({ id: 'sal-2', status: 'paid', net_salary: 15000 } as any)).toBe('paid');
  });

  it('returns draft when status is draft even if net_salary is 0', () => {
    expect(deriveSalaryHeroStatus({ id: 'sal-3', status: 'draft', net_salary: 0 } as any)).toBe('draft');
  });

  it('returns preview when is_preview is true regardless of status', () => {
    expect(deriveSalaryHeroStatus({ is_preview: true, status: 'draft', net_salary: 0 } as any)).toBe('preview');
  });

  it('returns not_processed only when record is absent or unprocessed', () => {
    expect(deriveSalaryHeroStatus(null)).toBe('not_processed');
    expect(deriveSalaryHeroStatus({ status: null, net_salary: 0 } as any)).toBe('not_processed');
  });
});
