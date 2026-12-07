import fs from 'node:fs';
import path from 'node:path';

export function checkModuleStructure({ modulesDir, ignoreModules }) {
  const issues = [];
  if (!fs.existsSync(modulesDir)) return issues;

  for (const entry of fs.readdirSync(modulesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || ignoreModules.has(entry.name)) continue;
    const modDir = path.join(modulesDir, entry.name);
    const items = fs.readdirSync(modDir, { withFileTypes: true });

    for (const item of items) {
      const fullPath = path.join(modDir, item.name);
      if (item.isFile()) {
        if (item.name.endsWith('.schema.ts')) {
          issues.push({
            file: fullPath,
            rule: 'schema-folder',
            message: 'Move *.schema.ts into schemas/',
          });
        }
        if (item.name.endsWith('.constant.ts')) {
          issues.push({
            file: fullPath,
            rule: 'constant-folder',
            message: 'Move *.constant.ts into constants/',
          });
        }
      }

      if (item.isDirectory() && item.name === 'schemas') {
        const schemaFiles = fs
          .readdirSync(fullPath)
          .filter((f) => f.endsWith('.ts') && f !== 'index.ts');
        const inputSchemas = schemaFiles.filter((f) =>
          f.endsWith('-input.schema.ts'),
        );
        if (inputSchemas.length > 0 && schemaFiles.length > inputSchemas.length) {
          for (const f of inputSchemas) {
            issues.push({
              file: path.join(fullPath, f),
              rule: 'no-split-input-schema',
              message: `Merge ${f} into the main module schema file`,
            });
          }
        }
      }

      if (item.isDirectory() && item.name === 'types') {
        const typeFiles = fs
          .readdirSync(fullPath)
          .filter((f) => f.endsWith('.ts') && f !== 'index.ts');
        if (typeFiles.length <= 1) {
          issues.push({
            file: fullPath,
            rule: 'no-single-file-types-dir',
            message: 'Avoid types/ folder for 0-1 file; colocate in schemas/',
          });
        }
      }
    }
  }

  return issues;
}
