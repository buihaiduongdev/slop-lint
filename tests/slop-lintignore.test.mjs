import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSlopLintIgnore } from '../lib/ignore.mjs';

test('loadSlopLintIgnore matches directory globs and ignores comments', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'slop-ignore-test-'));
  try {
    fs.writeFileSync(
      path.join(tmp, '.slop-lintignore'),
      [
        '# Generated Orval files',
        'src/shared/api/generated/**',
        'src/shared/api/models/',
        '*.gen.ts',
      ].join('\n'),
      'utf8',
    );
    const ignore = loadSlopLintIgnore(tmp);
    assert.equal(ignore.isIgnored('src/shared/api/generated/orders/orders.ts'), true);
    assert.equal(ignore.isIgnored(path.join(tmp, 'src/shared/api/models/index.ts')), true);
    assert.equal(ignore.isIgnored('src/features/foo/bar.gen.ts'), true);
    assert.equal(ignore.isIgnored('src/shared/api/axios-client.ts'), false);
    assert.equal(ignore.toJscpdPatterns().length, 3);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
