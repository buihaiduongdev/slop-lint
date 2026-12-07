import fs from 'node:fs';

export function check({ files }) {
  const issues = [];
  for (const file of files) {
    if (!file.endsWith('.service.ts')) continue;
    const content = fs.readFileSync(file, 'utf8');
    const hasInjectRepo = /@InjectRepository\(/.test(content);
    const hasDataSourceInCtor =
      /constructor\s*\([^)]*\bDataSource\b/s.test(content);
    if (hasInjectRepo && hasDataSourceInCtor) {
      issues.push({
        file,
        rule: 'no-datasource-with-repo',
        message:
          'Service uses @InjectRepository(); open transactions via this.<repo>.manager.transaction(...) instead of injecting DataSource',
      });
    }
  }
  return issues;
}
