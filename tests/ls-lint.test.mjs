import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('ls-lint enforces kebab-case and schema/constant folder placement', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'slop-lslint-'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  writeFileSync(path.join(root, 'package.json'), '{"name":"tmp"}\n');
  mkdirSync(path.join(root, 'src/modules/demo/schemas'), { recursive: true });
  mkdirSync(path.join(root, 'src/modules/demo/constants'), { recursive: true });
  writeFileSync(path.join(root, 'src/modules/demo/BadFile.ts'), 'export const x = 1;\n');
  writeFileSync(path.join(root, 'src/modules/demo/bad.schema.ts'), 'export const s = 1;\n');
  writeFileSync(path.join(root, 'src/modules/demo/bad.constant.ts'), 'export const c = 1;\n');
  writeFileSync(path.join(root, 'src/modules/demo/schemas/good.schema.ts'), 'export const s = 1;\n');
  writeFileSync(path.join(root, 'src/modules/demo/constants/good.constant.ts'), 'export const c = 1;\n');

  try {
    const res = spawnSync(
      process.execPath,
      ['bin/slop-lint.mjs', path.join(root, 'src/modules'), '--preset', 'nestjs', '--no-knip'],
      { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } },
    );
    assert.equal(res.status, 1);
    assert.match(res.stderr, /\[ls-lint\] \(3\)/);
    assert.match(res.stderr, /BadFile\.ts/);
    assert.match(res.stderr, /bad\.schema\.ts/);
    assert.match(res.stderr, /bad\.constant\.ts/);
    assert.doesNotMatch(res.stderr, /good\.schema\.ts/);
    assert.doesNotMatch(res.stderr, /good\.constant\.ts/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
