import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('ast-grep flags ref.current.click() in React components and allows ref.current.focus()', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slop-lint-refclick-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const compDir = path.join(dir, 'src', 'features', 'task', 'components');
    fs.mkdirSync(compDir, { recursive: true });

    fs.writeFileSync(
      path.join(compDir, 'BadUpload.tsx'),
      [
        "import { useRef } from 'react';",
        'export function BadUpload() {',
        '  const inputRef = useRef<HTMLInputElement>(null);',
        '  return <button onClick={() => inputRef.current?.click()}>Upload</button>;',
        '}',
      ].join('\n') + '\n',
    );
    fs.writeFileSync(
      path.join(compDir, 'GoodFocus.tsx'),
      [
        "import { useRef } from 'react';",
        'export function GoodFocus() {',
        '  const inputRef = useRef<HTMLInputElement>(null);',
        '  return <button onClick={() => inputRef.current?.focus()}>Focus</button>;',
        '}',
      ].join('\n') + '\n',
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
    assert.match(res.stderr, /\[no-ref-click\] \(1\)/);
    assert.match(res.stderr, /BadUpload\.tsx:4/);
    assert.doesNotMatch(res.stderr, /GoodFocus\.tsx/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
