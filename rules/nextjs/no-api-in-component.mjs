import fs from 'node:fs';
import path from 'node:path';
import { lineNumber, maskComments } from '../line-number.mjs';

export const meta = {
  id: 'no-api-in-component',
  description: 'Move direct fetch, axios, and apiClient calls from feature components to services',
};

export function check({ files }) {
  const issues = [];
  for (const file of files) {
    if (!file.endsWith('.tsx')) continue;
    const parts = file.split(path.sep);
    const featureIndex = parts.lastIndexOf('features');
    if (featureIndex < 0 || parts[featureIndex + 2] !== 'components') continue;
    const content = maskComments(fs.readFileSync(file, 'utf8'));
    const apiCall = /\b(?:window\.)?fetch\s*\(|\b(?:axios|apiClient)\s*(?:\([^)]*\)|\.\s*(?:get|post|put|patch|delete|request|head|options)\s*\()/gi;
    for (const match of content.matchAll(apiCall)) {
      issues.push({ file, line: lineNumber(content, match.index), rule: meta.id, message: 'Move direct API calls to a service' });
    }
  }
  return issues;
}
