import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { check } from '../rules/nextjs/layer-imports.mjs';

test('enforces layer order and feature boundaries for alias and relative imports', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'slop-layers-'));
  const src = path.join(root, 'src');
  const inputs = {
    'shared/ui/a.tsx': "import x from '@/modules/user/api';\nimport y from '../../features/auth/view';\n",
    'modules/user/api.ts': "export { x } from '@/features/auth/view';\nimport x from '@/shared/util';\n",
    'features/auth/view.tsx': "import x from '@/features/project/view';\nimport y from '../../features/auth/util';\nimport z from '@/modules/user/api';\n",
    'features/project/view.tsx': "import x from '@/shared/util';\n// import bad from '@/features/auth/view';\n",
  };
  try {
    const files = Object.entries(inputs).map(([name, content]) => {
      const file = path.join(src, name);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, content);
      return file;
    });
    const issues = check({ files });
    assert.equal(issues.length, 4);
    assert.equal(issues.filter((issue) => issue.file === files[0]).length, 2);
    assert.equal(issues.filter((issue) => issue.file === files[1]).length, 1);
    assert.equal(issues.filter((issue) => issue.file === files[2]).length, 1);
    assert.equal(issues.filter((issue) => issue.file === files[3]).length, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
