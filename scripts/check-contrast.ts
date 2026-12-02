/**
 * scripts/check-contrast.ts
 * Audits every foreground/background and UI-boundary color pair in the active token source
 * against WCAG 2.2 AA (>= 4.5:1 normal text, >= 3.0:1 UI control boundaries).
 * Run with Node 22+: node scripts/check-contrast.ts
 */
const fs = require('node:fs');
const path = require('node:path');

interface ContrastPair {
  name: string;
  fg: string;
  bg: string;
  minRatio: number;
  category: 'text' | 'boundary';
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full.slice(0, 6), 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relLuminance([r, g, b]: [number, number, number]): number {
  const toLin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relLuminance(hexToRgb(fgHex));
  const l2 = relLuminance(hexToRgb(bgHex));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

const repoRoot = path.resolve(__dirname, '..');
const consolidatedJsonPath = path.join(repoRoot, 'packages/shared/src/tokens/tokens.json');
const fallbackJsonPath = path.join(repoRoot, 'ui-ux-discovery/design-tokens.json');
const tokenPath = fs.existsSync(consolidatedJsonPath) ? consolidatedJsonPath : fallbackJsonPath;
const tokens = JSON.parse(fs.readFileSync(tokenPath, 'utf8'));

let pairs: ContrastPair[] = [];

if (fs.existsSync(consolidatedJsonPath)) {
  // Single consolidated Gravitas token format (packages/shared/src/tokens/tokens.json)
  const c = tokens.color;
  pairs = [
    { name: 'textPrimary on bgSurface', fg: c.text.primary, bg: c.canvas.surface, minRatio: 4.5, category: 'text' },
    { name: 'textPrimary on bgCanvas', fg: c.text.primary, bg: c.canvas.base, minRatio: 4.5, category: 'text' },
    { name: 'textSecondary on bgSurface', fg: c.text.secondary, bg: c.canvas.surface, minRatio: 4.5, category: 'text' },
    { name: 'textSecondary on bgSubtle', fg: c.text.secondary, bg: c.canvas.subtle, minRatio: 4.5, category: 'text' },
    { name: 'textMuted on bgSurface', fg: c.text.muted, bg: c.canvas.surface, minRatio: 4.5, category: 'text' },
    { name: 'textMutedSubtle on bgSubtle', fg: c.text.mutedOnSubtle, bg: c.canvas.subtle, minRatio: 4.5, category: 'text' },
    { name: 'accentText on bgSurface', fg: c.accent.text, bg: c.canvas.surface, minRatio: 4.5, category: 'text' },
    { name: 'textInverse on accent fill', fg: c.text.inverse, bg: c.accent.primary, minRatio: 4.5, category: 'text' },
    { name: 'textInverse on accentHover fill', fg: c.text.inverse, bg: c.accent.hover, minRatio: 4.5, category: 'text' },
    { name: 'textInverse on darkSidebar bg', fg: c.sidebar.activeText, bg: c.sidebar.bg, minRatio: 4.5, category: 'text' },
    { name: 'sidebarText on darkSidebar bg', fg: c.sidebar.inactiveText, bg: c.sidebar.bg, minRatio: 4.5, category: 'text' },
    { name: 'status.success text/fill', fg: c.status.success.text, bg: c.status.success.fill, minRatio: 4.5, category: 'text' },
    { name: 'status.warning text/fill', fg: c.status.warning.text, bg: c.status.warning.fill, minRatio: 4.5, category: 'text' },
    { name: 'status.info text/fill', fg: c.status.info.text, bg: c.status.info.fill, minRatio: 4.5, category: 'text' },
    { name: 'status.danger text/fill', fg: c.status.danger.text, bg: c.status.danger.fill, minRatio: 4.5, category: 'text' },
    { name: 'status.neutral text/fill', fg: c.status.neutral.text, bg: c.status.neutral.fill, minRatio: 4.5, category: 'text' },
    { name: 'input/control border on bgSurface', fg: c.border.control, bg: c.canvas.surface, minRatio: 3.0, category: 'boundary' },
    { name: 'input/control border on bgSubtle', fg: c.border.control, bg: c.canvas.subtle, minRatio: 3.0, category: 'boundary' },
  ];
} else {
  // Pre-Phase-C baseline (ui-ux-discovery/design-tokens.json)
  const c = tokens.color;
  pairs = [
    { name: 'textPrimary on bgSurface', fg: c.text.primary.value, bg: c.canvas.bgSurface.value, minRatio: 4.5, category: 'text' },
    { name: 'textSecondary on bgSurface', fg: c.text.secondary.value, bg: c.canvas.bgSurface.value, minRatio: 4.5, category: 'text' },
    { name: 'textMuted on bgSubtle', fg: c.text.muted.value, bg: c.canvas.bgSubtle.value, minRatio: 4.5, category: 'text' },
    { name: 'textInverse on primaryIndigo (#6366F1)', fg: c.text.inverse.value, bg: c.accent.primaryIndigo.value, minRatio: 4.5, category: 'text' },
    { name: 'textInverse on darkIndigo (#4F46E5)', fg: c.text.inverse.value, bg: c.accent.darkIndigo.value, minRatio: 4.5, category: 'text' },
    { name: 'status.success fg/bg', fg: c.semantic.success.fg, bg: c.semantic.success.bg, minRatio: 4.5, category: 'text' },
    { name: 'status.warning fg/bg', fg: c.semantic.warning.fg, bg: c.semantic.warning.bg, minRatio: 4.5, category: 'text' },
    { name: 'status.progress fg/bg', fg: c.semantic.progress.fg, bg: c.semantic.progress.bg, minRatio: 4.5, category: 'text' },
    { name: 'status.danger fg/bg', fg: c.semantic.danger.fg, bg: c.semantic.danger.bg, minRatio: 4.5, category: 'text' },
    { name: 'toast white on success (#10B981)', fg: c.text.inverse.value, bg: c.semantic.success.value, minRatio: 4.5, category: 'text' },
    { name: 'toast white on danger (#EF4444)', fg: c.text.inverse.value, bg: c.semantic.danger.value, minRatio: 4.5, category: 'text' },
    { name: 'control border (#E2E8F0) on bgSurface', fg: c.border.default.value, bg: c.canvas.bgSurface.value, minRatio: 3.0, category: 'boundary' },
  ];
}

let failures = 0;
console.log(`Contrast audit source: ${path.relative(repoRoot, tokenPath)}`);
console.log('Pair                                      | Ratio   | Min   | Status');
console.log('------------------------------------------|---------|-------|-------');
for (const p of pairs) {
  const ratio = contrastRatio(p.fg, p.bg);
  const ok = ratio >= p.minRatio;
  if (!ok) failures++;
  console.log(`${p.name.padEnd(41)} | ${String(ratio.toFixed(2) + ':1').padEnd(7)} | ${p.minRatio.toFixed(1)}:1 | ${ok ? 'PASS' : 'FAIL'}`);
}
console.log(`\nTotal pairs: ${pairs.length}, Failures: ${failures}`);
process.exit(failures > 0 ? 1 : 0);
