import fs from 'node:fs';
import path from 'node:path';

export const meta = {
  id: 'no-split-input-schema',
  description: 'Merge *-input.schema.ts into the main module schema file',
};

export function check({ files }) {
  const issues = [];
  const checkedDirs = new Set();

  for (const file of files) {
    if (!file.endsWith('-input.schema.ts')) continue;
    const dir = path.dirname(file);
    if (path.basename(dir) !== 'schemas') continue;

    if (!checkedDirs.has(dir)) {
      checkedDirs.add(dir);
    }
    const siblings = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.ts') && f !== 'index.ts');
    const inputCount = siblings.filter((f) =>
      f.endsWith('-input.schema.ts'),
    ).length;
    if (siblings.length > inputCount) {
      issues.push({
        file,
        rule: meta.id,
        message: `Merge ${path.basename(file)} into the main module schema file`,
      });
    }
  }
  return issues;
}
