import fs from 'node:fs';

import { lineNumber, maskComments } from '../line-number.mjs';

export const meta = {
  id: 'no-service-mapper',
  description:
    'Move pure data mapper helpers (view, to*Response) out of services into schemas/',
};

const MAPPER_DEF_RE =
  /^\s*(?:private\s+(?:static\s+)?|(?:export\s+)?function\s+)(view|to[A-Z]\w*(?:Response|View|Dto)|map[A-Z]\w*(?:Response|View|Dto)|serialize[A-Z]\w*)\s*\(/m;

export function check({ files }) {
  const issues = [];
  for (const file of files) {
    if (!file.endsWith('.service.ts')) continue;
    const content = fs.readFileSync(file, 'utf8');
    const masked = maskComments(content);
    const match = masked.match(MAPPER_DEF_RE);
    if (match) {
      issues.push({
        file,
        line: lineNumber(content, match.index),
        rule: meta.id,
        message: `Move mapper helper "${match[1]}" out of service into schemas/`,
      });
    }
  }
  return issues;
}
