import fs from 'node:fs';

export function checkTypeormService({ moduleFiles }) {
  const issues = [];
  for (const file of moduleFiles) {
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

    const txRegex = /\.transaction\s*\(\s*async\s*\(\s*(\w+)\s*\)\s*=>/g;
    for (const match of content.matchAll(txRegex)) {
      const managerName = match[1];
      const slice = content.slice(match.index, match.index + 2500);
      const promiseAllWithManager = new RegExp(
        `Promise\\.all\\s*\\([\\s\\S]{0,600}\\b${managerName}\\.`,
      );
      if (promiseAllWithManager.test(slice)) {
        issues.push({
          file,
          rule: 'no-promise-all-in-transaction',
          message: `Do not use Promise.all with ${managerName} inside a transaction; run read checks before opening the transaction`,
        });
      }
    }
  }
  return issues;
}
