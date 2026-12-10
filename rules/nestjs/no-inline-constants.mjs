import fs from 'node:fs';

export const meta = {
  id: 'no-inline-constants',
  description:
    'Move large or multiple top-level constants (>2 vars or >4 lines) into constants/',
};

const CONST_START_RE = /^(?:export\s+)?const\s+([A-Z][A-Z0-9_]*)\s*(?::[^=]+)?=/;
const MAX_VARS = 2;
const MAX_LINES = 4;

export function check({ files }) {
  const issues = [];
  for (const file of files) {
    if (!/\.(service|controller)\.ts$/.test(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    let count = 0;
    let totalLines = 0;
    let firstLine;

    for (let i = 0; i < lines.length; i++) {
      if (!CONST_START_RE.test(lines[i])) continue;
      count++;
      if (firstLine === undefined) firstLine = i + 1;
      let end = i;
      while (end < lines.length - 1 && !lines[end].trimEnd().endsWith(';')) {
        end++;
      }
      totalLines += end - i + 1;
      i = end;
    }

    if (count > MAX_VARS || totalLines > MAX_LINES) {
      issues.push({
        file,
        line: firstLine,
        rule: meta.id,
        message: `Found ${count} top-level constants (${totalLines} lines); move to constants/`,
      });
    }
  }
  return issues;
}
