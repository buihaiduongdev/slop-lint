import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('ast-grep only reports transaction manager calls inside Promise.all in the callback', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'slop-tx-'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  const file = path.join(root, 'src', 'a.service.ts');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(
    file,
    [
      'export class AService {',
      '  async ok(repo: any) {',
      '    await Promise.all([repo.count(), repo.find()]);',
      '    await repo.manager.transaction(async (manager: any) => {',
      '      await Promise.all([Promise.resolve(1), Promise.resolve(2)]);',
      '      await manager.save({});',
      '    });',
      '  }',
      '  async bad(repo: any) {',
      '    await repo.manager.transaction(async (manager: any) => {',
      '      await Promise.all([manager.count(), manager.find()]);',
      '    });',
      '  }',
      '}',
    ].join('\n'),
  );
  try {
    const res = spawnSync(
      process.execPath,
      ['bin/slop-lint.mjs', path.join(root, 'src'), '--preset', 'nestjs'],
      { encoding: 'utf8' },
    );
    assert.equal(res.status, 1);
    assert.match(res.stderr, /\[no-promise-all-in-transaction\] \(1\)/);
    assert.match(res.stderr, /a\.service\.ts:11/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
