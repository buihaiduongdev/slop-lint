import fs from 'node:fs';
import { lineNumber } from '../line-number.mjs';

export const meta = {
  id: 'no-datasource-with-repo',
  description:
    'Services with @InjectRepository() must use repo.manager.transaction() instead of injecting DataSource',
};

export function check({ files }) {
  const issues = [];
  for (const file of files) {
    if (!file.endsWith('.service.ts')) continue;
    const content = fs.readFileSync(file, 'utf8');
    const hasInjectRepo = /@InjectRepository\(/.test(content);
    const constructorMatch = /constructor\s*\([^)]*\bDataSource\b/s.exec(content);
    if (hasInjectRepo && constructorMatch) {
      issues.push({
        file,
        line: lineNumber(content, constructorMatch.index + constructorMatch[0].lastIndexOf('DataSource')),
        rule: meta.id,
        message:
          'Service uses @InjectRepository(); open transactions via this.<repo>.manager.transaction(...) instead of injecting DataSource',
      });
    }
  }
  return issues;
}
