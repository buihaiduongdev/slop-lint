import fs from 'node:fs';
import { lineNumber } from '../line-number.mjs';

export const meta = {
  id: 'no-duplicate-imports',
  description:
    'Merge multiple import / import type statements from the same module into one',
};

const IMPORT_FROM_RE =
  /(?:^|\n)import\s+(?!\*\s+as\b)([\w${},\s*\n]+?)\s+from\s+(['"])([^'"]+)\2/g;

export function check({ files }) {
  const issues = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    const seen = new Set();
    for (const match of content.matchAll(IMPORT_FROM_RE)) {
      const clause = match[1];
      const source = match[3];
      if (clause.includes('*')) continue;
      if (seen.has(source)) {
        const start = match.index + (match[0].startsWith('\n') ? 1 : 0);
        issues.push({ file, line: lineNumber(content, start), rule: meta.id, message: `Duplicate imports from: ${source}` });
      }
      seen.add(source);
    }

  }
  return issues;
}
