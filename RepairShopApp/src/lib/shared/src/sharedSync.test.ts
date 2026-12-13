import fs from 'fs';
import path from 'path';

function findRepoRoot(startDir: string): string {
  let current = startDir;
  for (let i = 0; i < 8; i++) {
    const pkgDir = path.join(current, 'packages', 'shared', 'src');
    const mobileDir = path.join(current, 'RepairShopApp', 'src', 'lib', 'shared', 'src');
    if (fs.existsSync(pkgDir) && fs.existsSync(mobileDir)) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new Error(`Could not locate repository root starting from ${startDir}`);
}

function listFilesRecursive(baseDir: string, currentDir: string = baseDir): string[] {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFilesRecursive(baseDir, fullPath));
    } else if (entry.isFile()) {
      files.push(path.relative(baseDir, fullPath).replace(/\\/g, '/'));
    }
  }
  return files.sort();
}

function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, '\n');
}

describe('Shared package sync guard (Rule 6)', () => {
  it('keeps packages/shared/src and RepairShopApp/src/lib/shared/src identical with zero drift', () => {
    const repoRoot = findRepoRoot(__dirname);
    const pkgDir = path.join(repoRoot, 'packages', 'shared', 'src');
    const mobileDir = path.join(repoRoot, 'RepairShopApp', 'src', 'lib', 'shared', 'src');

    const pkgFiles = listFilesRecursive(pkgDir);
    const mobileFiles = listFilesRecursive(mobileDir);

    expect(mobileFiles).toEqual(pkgFiles);

    const driftedFiles: string[] = [];
    for (const relPath of pkgFiles) {
      const a = normalizeLineEndings(fs.readFileSync(path.join(pkgDir, relPath), 'utf8'));
      const b = normalizeLineEndings(fs.readFileSync(path.join(mobileDir, relPath), 'utf8'));
      if (a !== b) {
        driftedFiles.push(relPath);
      }
    }

    expect(driftedFiles).toEqual([]);
  });
});
