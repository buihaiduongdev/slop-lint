import fs from 'node:fs';

import { lineNumber, maskComments } from '../line-number.mjs';

export const meta = {
  id: 'no-inline-zod',
  description:
    'Do not import zod outside *.schema.ts files; move schemas into schemas/',
};

const ZOD_RUNTIME_IMPORT_RE =
  /^[ \t]*import\s+(?!type\b)[^;\n]*\bfrom\s+['"]zod['"]/m;

export function check({ files }) {
  const issues = [];
  for (const file of files) {
    if (file.endsWith('.schema.ts') || /\.(spec|test)\.tsx?$/.test(file)) {
      continue;
    }
    const content = fs.readFileSync(file, 'utf8');
    const match = maskComments(content).match(ZOD_RUNTIME_IMPORT_RE);
    if (match) {
      issues.push({
        file,
        line: lineNumber(content, match.index),
        rule: meta.id,
        message: 'Do not import zod outside *.schema.ts; move schemas into schemas/',
      });
    }
  }
  return issues;
}
