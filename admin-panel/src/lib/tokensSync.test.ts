import fs from 'node:fs';
import path from 'node:path';
import tokensJson from '../../../packages/shared/src/tokens/tokens.json';

describe('Gravitas design tokens parity across platforms (Phase C)', () => {
  const repoRoot = path.resolve(__dirname, '../../..');

  it('keeps mirrored RepairShopApp/src/lib/shared/src/tokens/tokens.json identical', () => {
    const mobileCopy = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, 'RepairShopApp/src/lib/shared/src/tokens/tokens.json'),
        'utf8'
      )
    );
    expect(mobileCopy).toEqual(tokensJson);
  });

  it('mirrors color, radius, shadow and accent values into admin-panel/src/app/globals.css', () => {
    const css = fs.readFileSync(
      path.join(repoRoot, 'admin-panel/src/app/globals.css'),
      'utf8'
    );
    const c = tokensJson.color;
    expect(css).toContain(`--color-admin-bg-base: ${c.canvas.base};`);
    expect(css).toContain(`--color-admin-bg-surface: ${c.canvas.surface};`);
    expect(css).toContain(`--color-admin-bg-subtle: ${c.canvas.subtle};`);
    expect(css).toContain(`--color-admin-accent: ${c.accent.primary};`);
    expect(css).toContain(`--color-admin-accent-dark: ${c.accent.hover};`);
    expect(css).toContain(`--color-admin-border: ${c.border.default};`);
    expect(css).toContain(`--color-admin-border-control: ${c.border.control};`);
    expect(css).toContain(`--color-admin-completed-fg: ${c.status.success.text};`);
    expect(css).toContain(`--color-admin-pending-fg: ${c.status.warning.text};`);
    expect(css).toContain(`--color-admin-progress-fg: ${c.status.info.text};`);
    expect(css).toContain(`--color-admin-urgent-fg: ${c.status.danger.text};`);
    expect(css).toContain(`--radius-sm: ${tokensJson.radius.sm}px;`);
    expect(css).toContain(`--radius-md: ${tokensJson.radius.md}px;`);
    expect(css).toContain(`--radius-lg: ${tokensJson.radius.lg}px;`);
    expect(css).not.toContain('jetbrains-mono');
  });

  it('deletes deprecated admin-panel/src/constants/colors.ts and lib/tokens.ts', () => {
    expect(fs.existsSync(path.join(repoRoot, 'admin-panel/src/constants/colors.ts'))).toBe(false);
    expect(fs.existsSync(path.join(repoRoot, 'admin-panel/src/lib/tokens.ts'))).toBe(false);
  });

  it('keeps ui-ux-discovery/design-tokens.json synced with tokens.json', () => {
    const discoveryJson = JSON.parse(
      fs.readFileSync(path.join(repoRoot, 'ui-ux-discovery/design-tokens.json'), 'utf8')
    );
    expect(discoveryJson).toEqual(tokensJson);
  });
});
