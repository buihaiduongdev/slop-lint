import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('ast-grep flags try/catch in React components and allows it in hooks/utils', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slop-lint-trycatch-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const compDir = path.join(dir, 'src', 'features', 'task', 'components');
    const hookDir = path.join(dir, 'src', 'features', 'task', 'hooks');
    fs.mkdirSync(compDir, { recursive: true });
    fs.mkdirSync(hookDir, { recursive: true });

    fs.writeFileSync(
      path.join(compDir, 'BadComp.tsx'),
      'export function BadComp(fn: () => void) { const onClick = () => { try { fn(); } catch {} }; return <button onClick={onClick} />; }\n',
    );
    fs.writeFileSync(
      path.join(hookDir, 'use-safe.ts'),
      'export function useSafe(fn: () => void) { try { fn(); } catch {} }\n',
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
    assert.match(res.stderr, /\[no-try-catch-in-component\] \(1\)/);
    assert.match(res.stderr, /BadComp\.tsx:1/);
    assert.doesNotMatch(res.stderr, /use-safe\.ts/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
