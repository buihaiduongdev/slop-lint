import fs from 'node:fs';
import path from 'node:path';

export function check({ targetDir, ignoreDirs }) {
  const issues = [];
  for (const entry of fs.readdirSync(targetDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || ignoreDirs.has(entry.name)) continue;
    const typesDir = path.join(targetDir, entry.name, 'types');
    if (!fs.existsSync(typesDir)) continue;

    const typeFiles = fs
      .readdirSync(typesDir)
      .filter((f) => f.endsWith('.ts') && f !== 'index.ts');
    if (typeFiles.length <= 1) {
      issues.push({
        file: typesDir,
        rule: 'no-single-file-types-dir',
        message: 'Avoid types/ folder for 0-1 file; colocate in schemas/',
      });
    }
  }
  return issues;
}
