import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { check as checkDuplicates } from '../rules/common/no-duplicate-imports.mjs';
import { check as checkApi } from '../rules/nextjs/no-api-in-component.mjs';
import { check as checkLayers } from '../rules/nextjs/layer-imports.mjs';
import { check as checkTransactions } from '../rules/nestjs/no-promise-all-in-transaction.mjs';
import { check as checkZod } from '../rules/nestjs/no-inline-zod.mjs';

test('reports actual lines for imports and calls, including after comments', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'slop-lines-'));
  function file(name, content) {
    const result = path.join(dir, 'src', name);
    mkdirSync(path.dirname(result), { recursive: true });
    writeFileSync(result, content);
    return result;
  }
  try {
    execFileSync('git', ['init', '-q', dir]);
    const duplicate = file('modules/a/x.ts', "import a from 'x';\n\nimport { b } from 'x';\n");
    assert.equal(checkDuplicates({ files: [duplicate] })[0].line, 3);
    const component = file('features/a/components/Test.tsx', '/* comment\n second line */\nfetch("/api");\napiClient.get("/api");');
    assert.deepEqual(checkApi({ files: [component] }).map((issue) => issue.line), [3, 4]);
    const layer = file('shared/component.tsx', '/* comment\n second line */\nimport x from "@/features/a/x";');
    assert.equal(checkLayers({ files: [layer] })[0].line, 3);
    const tx = file('modules/a/a.service.ts', 'repo.transaction(async (manager) => {\n  await Promise.all([manager.find(A)]);\n});');
    assert.equal(checkTransactions({ files: [tx] })[0].line, 2);
    const controller = file('modules/a/a.controller.ts', "\nimport { z } from 'zod';\n");
    assert.equal(checkZod({ files: [controller] })[0].line, 2);
    const result = spawnSync('node', ['bin/slop-lint.mjs', path.join(dir, 'src'), '--preset', 'nestjs'], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /a\.controller\.ts:2/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
