import fs from 'node:fs';
import { lineNumber, maskComments } from '../line-number.mjs';

export const meta = {
  id: 'repeated-http-client',
  description: 'Repeated response.data unwrapping: consider a shared request helper',
};

export function check({ files }) {
  const issues = [];
  for (const file of files) {
    if (!/\.tsx?$/.test(file)) continue;
    const content = maskComments(fs.readFileSync(file, 'utf8'));
    const clients = new Set();
    for (const match of content.matchAll(/\bimport\s+([\s\S]*?)\s+from\s*['"]([^'"]+)['"]/g)) {
      const [, bindings, source] = match;
      if (!/(?:^|[/._-])(?:api|http|axios|client)(?:$|[/._-])/i.test(source)) continue;
      const defaultBinding = bindings.match(/^\s*([\w$]+)/)?.[1];
      if (defaultBinding && defaultBinding !== 'type') clients.add(defaultBinding);
      const named = bindings.match(/\{([^}]+)\}/)?.[1];
      if (named) {
        for (const binding of named.split(',')) {
          const name = binding.trim().match(/^(?!type\b)[\w$]+(?:\s+as\s+([\w$]+))?$/);
          if (name) clients.add(name[1] ?? binding.trim());
        }
      }
    }
    const matches = [];
    for (const client of clients) {
      const request = `${client}\\s*\\.\\s*(?:get|post|put|patch|delete|request|head|options)\\s*(?:<[^;\\n]*?>\\s*)?\\(`;
      const pattern = new RegExp(
        `\\b(?:const|let)\\s+(?:\\{\\s*data(?:\\s*:\\s*([\\w$]+))?\\s*\\}|([\\w$]+))\\s*=\\s*await\\s+${request}[^;]*?;\\s*return\\s+([\\w$]+)(\\s*\\.\\s*data)?\\s*(?=;|})`,
        'g',
      );
      for (const match of content.matchAll(pattern)) {
        const [, alias, response, returned, dataProperty] = match;
        if (response ? returned === response && dataProperty : returned === (alias ?? 'data') && !dataProperty) {
          matches.push(match.index);
        }
      }
    }
    if (matches.length >= 2) {
      issues.push({ file, line: lineNumber(content, Math.min(...matches)), rule: meta.id, message: 'Consider a shared request helper' });
    }
  }
  return issues;
}
