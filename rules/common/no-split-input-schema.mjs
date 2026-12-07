import fs from 'node:fs';
import path from 'node:path';

export function check({ targetDir, ignoreDirs }) {
  const issues = [];
  for (const entry of fs.readdirSync(targetDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || ignoreDirs.has(entry.name)) continue;
    const schemasDir = path.join(targetDir, entry.name, 'schemas');
    if (!fs.existsSync(schemasDir)) continue;

    const schemaFiles = fs
      .readdirSync(schemasDir)
      .filter((f) => f.endsWith('.ts') && f !== 'index.ts');
    const inputSchemas = schemaFiles.filter((f) =>
      f.endsWith('-input.schema.ts'),
    );
    if (inputSchemas.length > 0 && schemaFiles.length > inputSchemas.length) {
      for (const f of inputSchemas) {
        issues.push({
          file: path.join(schemasDir, f),
          rule: 'no-split-input-schema',
          message: `Merge ${f} into the main module schema file`,
        });
      }
    }
  }
  return issues;
}
