import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('ast-grep flags non-hook helper functions in hooks/ and allows use* hooks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slop-lint-hookhelper-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const hookDir = path.join(dir, 'src', 'features', 'task', 'hooks');
    const utilDir = path.join(dir, 'src', 'features', 'task', 'utils');
    fs.mkdirSync(hookDir, { recursive: true });
    fs.mkdirSync(utilDir, { recursive: true });

    fs.writeFileSync(
      path.join(hookDir, 'use-demo.ts'),
      'function buildHelper() { return 1; }\nexport function useDemo() { return buildHelper(); }\n',
    );
    fs.writeFileSync(
      path.join(utilDir, 'helper.util.ts'),
      'export function buildHelper() { return 1; }\n',
    );

    const res = spawnSync(
      process.execPath,
      [
        path.resolve('bin/slop-lint.mjs'),
        dir,
        '--preset',
        'nextjs',
        '--no-oxlint',
        '--no-knip',
        '--no-jscpd',
      ],
      { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } },
    );

    assert.equal(res.status, 1, res.stderr);
    assert.match(res.stderr, /\[no-helper-fn-in-hook\] \(1\)/);
    assert.match(res.stderr, /use-demo\.ts:1/);
    assert.doesNotMatch(res.stderr, /use-demo\.ts:2/);
    assert.doesNotMatch(res.stderr, /helper\.util\.ts/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
