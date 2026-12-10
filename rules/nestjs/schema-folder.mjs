import path from 'node:path';

export const meta = {
  id: 'schema-folder',
  description: 'Keep *.schema.ts files inside schemas/',
};

export function check({ files }) {
  const issues = [];
  for (const file of files) {
    if (!file.endsWith('.schema.ts')) continue;
    if (!path.dirname(file).split(path.sep).includes('schemas')) {
      issues.push({
        file,
        rule: meta.id,
        message: 'Move *.schema.ts into schemas/',
      });
    }
  }
  return issues;
}
