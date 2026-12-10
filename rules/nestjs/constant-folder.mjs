import path from 'node:path';

export const meta = {
  id: 'constant-folder',
  description: 'Keep *.constant.ts files inside constants/',
};

export function check({ files }) {
  const issues = [];
  for (const file of files) {
    if (!file.endsWith('.constant.ts')) continue;
    if (!path.dirname(file).split(path.sep).includes('constants')) {
      issues.push({
        file,
        rule: meta.id,
        message: 'Move *.constant.ts into constants/',
      });
    }
  }
  return issues;
}
