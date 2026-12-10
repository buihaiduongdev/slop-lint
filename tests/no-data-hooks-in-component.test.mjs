import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('ast-grep flags useForm/useQuery/useMutation in feature components and allows them in hooks', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slop-lint-datahooks-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const compDir = path.join(dir, 'src', 'features', 'task', 'components');
    const hookDir = path.join(dir, 'src', 'features', 'task', 'hooks');
    fs.mkdirSync(compDir, { recursive: true });
    fs.mkdirSync(hookDir, { recursive: true });

    fs.writeFileSync(
      path.join(compDir, 'BadView.tsx'),
      'export function BadView() { const f = useForm(); const q = useQuery({}); return <form>{String(f && q)}</form>; }\n',
    );
    fs.writeFileSync(
      path.join(hookDir, 'use-good.ts'),
      'export function useGood() { return useForm(); }\n',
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
    assert.match(res.stderr, /\[no-data-hooks-in-component\] \(2\)/);
    assert.match(res.stderr, /BadView\.tsx:1/);
    assert.doesNotMatch(res.stderr, /use-good\.ts/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
