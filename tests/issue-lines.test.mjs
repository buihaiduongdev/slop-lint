import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('reports actual lines for ast-grep issues, including after multiline comments', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'slop-lines-'));
  function file(name, content) {
    const result = path.join(dir, 'src', name);
    mkdirSync(path.dirname(result), { recursive: true });
    writeFileSync(result, content);
    return result;
  }
  try {
    execFileSync('git', ['init', '-q', dir]);
    file(
      'features/a/components/Test.tsx',
      '/* comment\n second line */\nfetch("/api");\napiClient.get("/api");\n',
    );
    file(
      'modules/a/a.service.ts',
      'repo.transaction(async (manager) => {\n  await Promise.all([manager.find(A)]);\n});\n',
    );
    file('modules/a/a.controller.ts', "\nimport { z } from 'zod';\n");

    const nestRes = spawnSync(
      process.execPath,
      ['bin/slop-lint.mjs', path.join(dir, 'src'), '--preset', 'nestjs'],
      { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } },
    );
    assert.equal(nestRes.status, 1);
    assert.match(nestRes.stderr, /a\.controller\.ts:2/);
    assert.match(nestRes.stderr, /a\.service\.ts:2/);

    const nextRes = spawnSync(
      process.execPath,
      ['bin/slop-lint.mjs', path.join(dir, 'src'), '--preset', 'nextjs'],
      { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } },
    );
    assert.equal(nextRes.status, 1);
    assert.match(nextRes.stderr, /Test\.tsx:3/);
    assert.match(nextRes.stderr, /Test\.tsx:4/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
