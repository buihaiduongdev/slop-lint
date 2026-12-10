import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('ast-grep flags mutateAsync inside try/catch and allows mutate with callbacks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slop-lint-mutateasync-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const hookDir = path.join(dir, 'src', 'features', 'task', 'hooks');
    fs.mkdirSync(hookDir, { recursive: true });

    fs.writeFileSync(
      path.join(hookDir, 'use-bad.ts'),
      'export async function useBad(m: any) { try { await m.mutateAsync(1); } catch {} }\n',
    );
    fs.writeFileSync(
      path.join(hookDir, 'use-good.ts'),
      'export function useGood(m: any) { m.mutate(1, { onSuccess: () => {} }); }\n',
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
    assert.match(res.stderr, /\[no-try-catch-mutate-async\] \(1\)/);
    assert.match(res.stderr, /use-bad\.ts:1/);
    assert.doesNotMatch(res.stderr, /use-good\.ts/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
