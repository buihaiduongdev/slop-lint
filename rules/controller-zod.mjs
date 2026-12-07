import fs from 'node:fs';

export function checkControllerZod({ moduleFiles }) {
  const issues = [];
  for (const file of moduleFiles) {
    if (!file.endsWith('.controller.ts')) continue;
    const content = fs.readFileSync(file, 'utf8');
    if (/from\s+['"]zod['"]/.test(content)) {
      issues.push({
        file,
        rule: 'no-zod-in-controller',
        message: 'Do not import zod in controllers; move schemas into schemas/',
      });
    }
  }
  return issues;
}
