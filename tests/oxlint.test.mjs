import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('oxlint flags files exceeding max-lines and multiple React components per file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slop-lint-oxlint-'));
  try {
    spawnSync('git', ['init', '-q'], { cwd: dir });
    const compDir = path.join(dir, 'src', 'features', 'task', 'components');
    fs.mkdirSync(compDir, { recursive: true });
    const longLines = Array.from({ length: 505 }, (_, i) => `const line${i} = ${i};`).join('\n');
    fs.writeFileSync(
      path.join(compDir, 'BigView.tsx'),
      `${longLines}\nexport function Helper() { return <div />; }\nexport function BigView() { return <Helper />; }\n`,
    );

    const res = spawnSync(
      process.execPath,
      [path.resolve('bin/slop-lint.mjs'), dir, '--preset', 'nextjs'],
      { encoding: 'utf8' },
    );

    assert.equal(res.status, 1, res.stderr);
    assert.match(res.stderr, /\[eslint\(max-lines\)\]/);
    assert.match(res.stderr, /\[react\(no-multi-comp\)\]/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
