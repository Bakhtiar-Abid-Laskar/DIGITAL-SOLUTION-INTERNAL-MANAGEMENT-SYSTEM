/**
 * scripts/check-touch-targets.ts
 * Flags small interactive target sizing patterns across Web TSX and Mobile StyleSheet files:
 *  - Web: `h-7`, `h-8 w-8`, `w-8 h-8`
 *  - Mobile: style rules for buttons/chips/pressables with explicit width/height < 44 and no hitSlop nearby
 * Run with Node 22+: node scripts/check-touch-targets.ts
 */
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next') continue;
      out.push(...walk(full));
    } else if (/\.(tsx|ts)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const webFindings: string[] = [];
for (const file of walk(path.join(repoRoot, 'admin-panel/src'))) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const rel = path.relative(repoRoot, file);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/\bh-7\b|\bh-8\s+w-8\b|\bw-8\s+h-8\b/.test(line)) {
      const ctx = lines.slice(Math.max(0, i - 4), Math.min(lines.length, i + 4)).join(' ');
      if (/<button|<Button|<Link|<a\b|onClick=|role=["']button["']/i.test(ctx)) {
        webFindings.push(`${rel}:${i + 1}: ${line.trim().slice(0, 100)}`);
      }
    }
  }
}

const mobileFindings: string[] = [];
const SMALL_INTERACTIVE_STYLE =
  /(\w*(?:btn|button|chip|eye|close|toggle|clear|stepper|action)\w*)\s*:\s*\{[^}]*?\b(?:width|height|minHeight|minWidth)\s*:\s*([1-3]?\d|4[0-3])\b[^}]*\}/gi;

for (const file of walk(path.join(repoRoot, 'RepairShopApp/src'))) {
  const content = fs.readFileSync(file, 'utf8');
  const rel = path.relative(repoRoot, file);
  const styleIdx = content.indexOf('StyleSheet.create');
  if (styleIdx < 0) continue;
  const styleBlock = content.slice(styleIdx);
  for (const m of styleBlock.matchAll(SMALL_INTERACTIVE_STYLE)) {
    const styleName = m[1];
    // Check if hitSlop is wired alongside styles.<styleName>
    const hitSlopRe = new RegExp(`style=\\{?\\[?styles\\.${styleName}[\\s\\S]{0,120}hitSlop`);
    const hitSlopBeforeRe = new RegExp(`hitSlop[\\s\\S]{0,120}styles\\.${styleName}`);
    if (!hitSlopRe.test(content) && !hitSlopBeforeRe.test(content)) {
      mobileFindings.push(`${rel} -> styles.${styleName} (${m[2]}dp)`);
    }
  }
}

console.log(`Touch target scan -> Web hits: ${webFindings.length}, Mobile hits: ${mobileFindings.length}`);
for (const f of webFindings.slice(0, 25)) console.log(`  [WEB] ${f}`);
if (webFindings.length > 25) console.log(`  [WEB] ... +${webFindings.length - 25} more`);
for (const f of mobileFindings.slice(0, 25)) console.log(`  [MOB] ${f}`);
if (mobileFindings.length > 25) console.log(`  [MOB] ... +${mobileFindings.length - 25} more`);

process.exit(webFindings.length + mobileFindings.length > 0 ? 1 : 0);
