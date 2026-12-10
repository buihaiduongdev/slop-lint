import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const binPath = path.resolve(__dirname, '..', 'bin', 'slop-lint.mjs');

test('ast-grep flags process.env in services/infra and allows it in config module', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'slop-env-test-'));
  try {
    spawnSync('git', ['init'], { cwd: tmp, stdio: 'ignore' });
    fs.mkdirSync(path.join(tmp, 'src/modules/config/configs'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'src/modules/order'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, 'src/modules/config/configs/app.config.ts'),
      'export const appConfig = () => ({ port: process.env.PORT });\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmp, 'src/modules/order/order.service.ts'),
      'export class OrderService { getToken() { return process.env.SECRET_TOKEN; } }\n',
      'utf8',
    );

    const res = spawnSync(
      process.execPath,
      [binPath, tmp, '--preset', 'nestjs', '--no-oxlint', '--no-knip', '--no-jscpd'],
      { cwd: tmp, encoding: 'utf8' },
    );
    const output = `${res.stdout}\n${res.stderr}`;
    assert.match(output, /no-process-env-outside-config/);
    assert.match(output, /order\.service\.ts:1/);
    assert.doesNotMatch(output, /app\.config\.ts/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
