import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const binPath = path.resolve(__dirname, '..', 'bin', 'slop-lint.mjs');

test('ast-grep flags standalone DB clock queries and allows NOW()/clock_timestamp() inside real queries', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'slop-clock-test-'));
  try {
    spawnSync('git', ['init'], { cwd: tmp, stdio: 'ignore' });
    fs.mkdirSync(path.join(tmp, 'src/modules/wallet'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, 'src/modules/wallet/wallet.service.ts'),
      [
        'export class WalletService {',
        '  async bad1(manager: any) { return manager.query(\'SELECT clock_timestamp() AS now\'); }',
        '  async bad2(db: any) { return db.query("SELECT NOW()"); }',
        '  async good(manager: any) { return manager.query(\'UPDATE items SET updated_at = NOW() WHERE id = $1\', [1]); }',
        '}',
        '',
      ].join('\n'),
      'utf8',
    );

    const res = spawnSync(
      process.execPath,
      [binPath, tmp, '--preset', 'nestjs', '--no-oxlint', '--no-knip', '--no-jscpd'],
      { cwd: tmp, encoding: 'utf8' },
    );
    const output = `${res.stdout}\n${res.stderr}`;
    assert.match(output, /no-db-clock-query/);
    assert.match(output, /wallet\.service\.ts:2/);
    assert.match(output, /wallet\.service\.ts:3/);
    assert.doesNotMatch(output, /wallet\.service\.ts:4/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
