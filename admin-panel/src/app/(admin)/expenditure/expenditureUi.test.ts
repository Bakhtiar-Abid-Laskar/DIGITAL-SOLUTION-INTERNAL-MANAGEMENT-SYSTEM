import fs from 'node:fs';
import path from 'node:path';
import { FILTER_FIELD_CLASSES } from '@/components/common/SearchFilterBar';

describe('Expenditure & Salary inverse text + layout tokens (#12)', () => {
  const srcRoot = path.resolve(__dirname, '../../..');

  it('defines --color-admin-text-inverse in globals.css so salary/expenditure CSS buttons have white text', () => {
    const css = fs.readFileSync(path.join(srcRoot, 'app/globals.css'), 'utf8');
    expect(css).toContain('--color-admin-text-inverse: #FFFFFF;');
  });

  it('widens month filter class to avoid clipping long month names like September, 2026', () => {
    expect(FILTER_FIELD_CLASSES.month).toContain('min-w-[235px]');
  });

  it('does not gate Add Expenditure button or form behind profile && on ExpenditurePage', () => {
    const src = fs.readFileSync(path.join(__dirname, 'page.tsx'), 'utf8');
    expect(src).not.toMatch(/\{profile\s*&&\s*\(\s*<Button[\s\S]*Add Expenditure/);
    expect(src).not.toMatch(/\{profile\s*&&\s*isModalOpen\s*&&/);
  });
});
