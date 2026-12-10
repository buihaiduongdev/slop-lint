import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('ast-grep flags manual safeParse in feature components and ignores utils/hooks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slop-lint-safeparse-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const compDir = path.join(dir, 'src', 'features', 'task', 'components');
    const utilDir = path.join(dir, 'src', 'features', 'task', 'utils');
    fs.mkdirSync(compDir, { recursive: true });
    fs.mkdirSync(utilDir, { recursive: true });

    fs.writeFileSync(
      path.join(compDir, 'BadForm.tsx'),
      'export function BadForm(schema: any, data: any) { const r = schema.safeParse(data); return <div>{String(r.success)}</div>; }\n',
    );
    fs.writeFileSync(
      path.join(compDir, 'GoodForm.tsx'),
      'export function GoodForm() { return <form />; }\n',
    );
    fs.writeFileSync(
      path.join(utilDir, 'parse.ts'),
      'export function parse(schema: any, data: any) { return schema.safeParse(data); }\n',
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
    assert.match(res.stderr, /\[no-manual-safe-parse-in-component\] \(1\)/);
    assert.match(res.stderr, /BadForm\.tsx:1/);
    assert.doesNotMatch(res.stderr, /GoodForm\.tsx/);
    assert.doesNotMatch(res.stderr, /parse\.ts/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
