import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('max-component-logic flags loops and >10 preamble statements in TSX components', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slop-lint-complogic-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const compDir = path.join(dir, 'src', 'features', 'task', 'components');
    fs.mkdirSync(compDir, { recursive: true });

    fs.writeFileSync(
      path.join(compDir, 'LoopComp.tsx'),
      'export function LoopComp({ items }: { items: number[] }) {\n  let sum = 0;\n  for (const x of items) { sum += x; }\n  return <div>{sum}</div>;\n}\n',
    );
    fs.writeFileSync(
      path.join(compDir, 'HeavyComp.tsx'),
      'export function HeavyComp() {\n' +
        Array.from({ length: 11 }, (_, i) => `  const v${i} = ${i};`).join('\n') +
        '\n  return <div>{v0}</div>;\n}\n',
    );
    fs.writeFileSync(
      path.join(compDir, 'CleanComp.tsx'),
      'export function CleanComp({ label }: { label: string }) {\n  const text = label.trim();\n  if (!text) return null;\n  return <span>{text}</span>;\n}\n',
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
    assert.match(res.stderr, /\[max-component-logic\] \(2\)/);
    assert.match(res.stderr, /LoopComp\.tsx:3/);
    assert.match(res.stderr, /HeavyComp\.tsx:1/);
    assert.doesNotMatch(res.stderr, /CleanComp\.tsx/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
