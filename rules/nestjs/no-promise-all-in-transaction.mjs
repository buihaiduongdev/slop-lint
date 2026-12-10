import fs from 'node:fs';
import { lineNumber } from '../line-number.mjs';

export const meta = {
  id: 'no-promise-all-in-transaction',
  description:
    'Do not use Promise.all with transaction manager inside .transaction(); run read checks beforehand',
};

function maskStringsAndComments(content) {
  return content.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`/g,
    (match) => match.replace(/[^\n]/g, ' '),
  );
}

function findClosingParen(content, openIndex) {
  let depth = 0;
  for (let i = openIndex; i < content.length; i++) {
    if (content[i] === '(') depth++;
    if (content[i] === ')' && --depth === 0) return i;
  }
  return -1;
}

export function check({ files }) {
  const issues = [];
  for (const file of files) {
    if (!file.endsWith('.service.ts')) continue;
    const content = maskStringsAndComments(fs.readFileSync(file, 'utf8'));
    const txRegex = /\.transaction\s*\(\s*async\s*\(\s*(\w+)\s*\)\s*=>/g;
    for (const match of content.matchAll(txRegex)) {
      const managerName = match[1];
      const txOpen = content.indexOf('(', match.index);
      const txEnd = findClosingParen(content, txOpen);
      if (txEnd === -1) continue;
      const callback = content.slice(match.index + match[0].length, txEnd);
      const managerCall = new RegExp(`\\b${managerName}\\s*\\.`);
      const promiseAll = /\bPromise\s*\.\s*all\s*\(/g;
      for (const call of callback.matchAll(promiseAll)) {
        const open = call.index + call[0].lastIndexOf('(');
        const end = findClosingParen(callback, open);
        if (end !== -1 && managerCall.test(callback.slice(open + 1, end))) {
          issues.push({
            file,
            line: lineNumber(content, match.index + match[0].length + call.index),
            rule: meta.id,
            message: `Do not use Promise.all with ${managerName} inside a transaction; run read checks before opening the transaction`,
          });
        }
      }
    }
  }
  return issues;
}
