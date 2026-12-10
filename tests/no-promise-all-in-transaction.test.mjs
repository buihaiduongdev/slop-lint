import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { check } from '../rules/nestjs/no-promise-all-in-transaction.mjs';

test('only reports transaction manager calls inside Promise.all in the callback', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'slop-tx-'));
  try {
    const file = path.join(dir, 'project.service.ts');
    writeFileSync(file, `
      repo.manager.transaction(async (manager) => {
        await manager.save({ nested: { message: "}" } });
      });
      const manager = repo.manager;
      await Promise.all([manager.find(A), manager.find(B)]);
    `);
    assert.equal(check({ files: [file] }).length, 0);
    writeFileSync(file, `
      repo.manager.transaction(async (manager) => {
        await Promise.all([manager.find(A), manager.find(B)]);
      });
    `);
    assert.equal(check({ files: [file] }).length, 1);
    writeFileSync(file, `
      repo.manager.transaction(async (manager) => {
        await Promise.all([other.find(A)]);
        await manager.save({ message: 'Promise.all([manager.find(A)])' });
        // Promise.all([manager.find(B)]);
      });
    `);
    assert.equal(check({ files: [file] }).length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
