import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('no-wrapper-function flags pass-through wrappers and allows adapters/specializations', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slop-lint-wrapper-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const utilsDir = path.join(dir, 'src', 'utils');
    fs.mkdirSync(utilsDir, { recursive: true });

    fs.writeFileSync(
      path.join(utilsDir, 'sample.util.ts'),
      [
        'function targetFn(a: string, b?: number) { return `${a}:${b ?? 0}`; }',
        'async function asyncTarget(a: string) { return a; }',
        '',
        'export function passThroughFn(a: string, b: number = 1) {',
        '  return targetFn(a, b);',
        '}',
        '',
        'export const passThroughArrow = (a: string, b?: number) => targetFn(a, b);',
        '',
        'export const passThroughAsync = async (a: string) => await asyncTarget(a);',
        '',
        'export function specializedFn(a: string) {',
        '  return targetFn(a, 42);',
        '}',
        '',
        'export function transformedFn(a: string) {',
        '  return targetFn(a.trim());',
        '}',
        '',
        'export function methodDelegation(obj: { run: (a: string) => void }, a: string) {',
        '  return obj.run(a);',
        '}',
        '',
      ].join('\n'),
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
    assert.match(res.stderr, /\[no-wrapper-function\] \(3\)/);
    assert.match(res.stderr, /sample\.util\.ts:4/);
    assert.match(res.stderr, /sample\.util\.ts:8/);
    assert.match(res.stderr, /sample\.util\.ts:10/);
    assert.doesNotMatch(res.stderr, /sample\.util\.ts:12/);
    assert.doesNotMatch(res.stderr, /sample\.util\.ts:16/);
    assert.doesNotMatch(res.stderr, /sample\.util\.ts:20/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
