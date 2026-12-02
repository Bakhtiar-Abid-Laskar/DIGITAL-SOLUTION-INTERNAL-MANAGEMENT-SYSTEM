/**
 * scripts/check-hardcoded-colors.ts
 * Flags raw hex literals (#RGB / #RRGGBB / #RRGGBBAA) outside token definition files
 * and standalone HTML/SVG/PDF print templates.
 * Run with Node 22+: node scripts/check-hardcoded-colors.ts
 */
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const scanRoots = [
  path.join(repoRoot, 'admin-panel/src'),
  path.join(repoRoot, 'RepairShopApp/src'),
  path.join(repoRoot, 'packages/shared/src'),
];

const IGNORE_EXACT_SUFFIXES = [
  path.normalize('admin-panel/src/app/globals.css'),
  path.normalize('RepairShopApp/src/tokens.ts'),
  path.normalize('packages/shared/src/tokens/tokens.ts'),
  path.normalize('packages/shared/src/tokens/tokens.json'),
  path.normalize('packages/shared/src/tokens/index.ts'),
  path.normalize('RepairShopApp/src/lib/shared/src/tokens/tokens.ts'),
  path.normalize('RepairShopApp/src/lib/shared/src/tokens/tokens.json'),
  path.normalize('RepairShopApp/src/lib/shared/src/tokens/index.ts'),
  // Print / PDF / SVG / HTML templates permitted by spec 4.1 (ISS-08):
  path.normalize('packages/shared/src/jobCardTemplate.ts'),
  path.normalize('RepairShopApp/src/lib/shared/src/jobCardTemplate.ts'),
  path.normalize('admin-panel/src/utils/receiptHtml.ts'),
  path.normalize('admin-panel/src/utils/salarySlipHtml.ts'),
  path.normalize('admin-panel/src/lib/invoiceClient.ts'),
  path.normalize('RepairShopApp/src/lib/invoiceService.ts'),
  path.normalize('RepairShopApp/src/utils/jobCardPrinter.ts'),
  // Restored branded login & recovery pages exempted per Section 1 (non-generic navy/blue gradient showcase):
  path.normalize('admin-panel/src/app/login/page.tsx'),
  path.normalize('admin-panel/src/app/reset-password/page.tsx'),
];

const HEX_RE = /(?<!&)#(?:[0-9a-fA-F]{3,8})\b/g;

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'lib') {
        // Note: RepairShopApp/src/lib contains business services; do not skip src/lib!
        if (entry.name === 'node_modules' || entry.name === '.next') continue;
      }
      out.push(...walk(full));
    } else if (/\.(ts|tsx|css)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

let totalHits = 0;
const byFile: Array<{ file: string; count: number; samples: string[] }> = [];

for (const root of scanRoots) {
  for (const file of walk(root)) {
    const rel = path.relative(repoRoot, file);
    if (IGNORE_EXACT_SUFFIXES.some((s) => path.normalize(rel) === s)) continue;

    const lines = fs.readFileSync(file, 'utf8').split('\n');
    const samples: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Skip comments & URL hash fragments (#Intent, #access_token, etc. won't match pure hex except #fff)
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue;
      const matches = line.match(HEX_RE);
      if (matches) {
        // Exclude ID selectors inside regexes or anchors like #access_token (hex regex strictly 3-8 hex chars)
        totalHits += matches.length;
        if (samples.length < 4) {
          samples.push(`L${i + 1}: ${matches.join(', ')}`);
        }
      }
    }
    if (samples.length > 0) {
      byFile.push({ file: rel, count: samples.length, samples });
    }
  }
}

console.log(`Hardcoded hex scan across ${scanRoots.map((r) => path.relative(repoRoot, r)).join(', ')}`);
console.log(`Files with raw hex literals: ${byFile.length} (total occurrences: ${totalHits})`);
for (const entry of byFile.slice(0, 35)) {
  console.log(`  - ${entry.file}: ${entry.samples.join(' | ')}`);
}
if (byFile.length > 35) {
  console.log(`  ... +${byFile.length - 35} more files`);
}
process.exit(totalHits > 0 ? 1 : 0);
