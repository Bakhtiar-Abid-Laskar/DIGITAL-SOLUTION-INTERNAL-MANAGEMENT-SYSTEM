import {
  normalizeNumericBlur,
  parseNumericDraft,
  resolveTaxPercent,
  sanitizeNumericDraft,
} from './numericInput';

describe('numericInput helpers', () => {
  it('preserves empty drafts and valid partial decimals while typing', () => {
    expect(sanitizeNumericDraft('')).toBe('');
    expect(sanitizeNumericDraft('0')).toBe('0');
    expect(sanitizeNumericDraft('12.50')).toBe('12.50');
    expect(sanitizeNumericDraft('.5')).toBe('.5');
    expect(sanitizeNumericDraft('12.3.4')).toBe('12.34');
    expect(sanitizeNumericDraft('abc12.5xyz')).toBe('12.5');
    expect(sanitizeNumericDraft('12.5', false)).toBe('125');
  });

  it('parses drafts cleanly without rejecting zero', () => {
    expect(parseNumericDraft('0', 18)).toBe(0);
    expect(parseNumericDraft('0.00', 1)).toBe(0);
    expect(parseNumericDraft('', 5)).toBe(5);
    expect(parseNumericDraft('.', 1)).toBe(1);
    expect(parseNumericDraft('42.75', 0)).toBe(42.75);
    expect(parseNumericDraft(0, 18)).toBe(0);
  });

  it('preserves 0% tax instead of coercing to 18%', () => {
    expect(resolveTaxPercent(0)).toBe(0);
    expect(resolveTaxPercent('0')).toBe(0);
    expect(resolveTaxPercent('0.0')).toBe(0);
    expect(resolveTaxPercent('5')).toBe(5);
    expect(resolveTaxPercent('')).toBe(18);
    expect(resolveTaxPercent(null)).toBe(18);
    expect(resolveTaxPercent(undefined)).toBe(18);
  });

  it('normalizes on blur and supports keeping empty drafts for placeholders', () => {
    expect(normalizeNumericBlur('', { min: 0, keepEmptyOnBlur: true })).toEqual({
      text: '',
      value: 0,
    });
    expect(normalizeNumericBlur('', { min: 1, fallback: 1 })).toEqual({
      text: '1',
      value: 1,
    });
    expect(normalizeNumericBlur('005', { min: 1 })).toEqual({
      text: '5',
      value: 5,
    });
    expect(normalizeNumericBlur('0', { min: 0, keepEmptyOnBlur: true })).toEqual({
      text: '0',
      value: 0,
    });
    expect(normalizeNumericBlur('150', { min: 0, max: 100 })).toEqual({
      text: '100',
      value: 100,
    });
  });
});
