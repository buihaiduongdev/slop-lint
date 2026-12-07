import fs from 'node:fs';
import path from 'node:path';

export function check({ targetDir, ignoreDirs }) {
  const issues = [];
  for (const entry of fs.readdirSync(targetDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || ignoreDirs.has(entry.name)) continue;
    const modDir = path.join(targetDir, entry.name);
    for (const item of fs.readdirSync(modDir, { withFileTypes: true })) {
      if (item.isFile() && item.name.endsWith('.constant.ts')) {
        issues.push({
          file: path.join(modDir, item.name),
          rule: 'constant-folder',
          message: 'Move *.constant.ts into constants/',
        });
      }
    }
  }
  return issues;
}
