import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('depcruise detects NestJS service cycles while ignoring entity and type-only imports', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'slop-mod-cycle-'));
  const src = path.join(root, 'src');
  execFileSync('git', ['init', '-q'], { cwd: root });
  writeFileSync(
    path.join(root, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        baseUrl: '.',
        paths: { '@/*': ['src/*'] },
      },
    }),
  );
  const inputs = {
    'modules/order/entities/order.entity.ts': 'export class Order {}\n',
    'modules/user/entities/user.entity.ts': 'export class User {}\n',
    'modules/order/order.service.ts':
      "import { CodService } from '@/modules/cod/cod.service';\nimport { User } from '@/modules/user/entities/user.entity';\nexport class OrderService { c = CodService; u = User; }\n",
    'modules/cod/cod.service.ts':
      "import { OrderService } from '../order/order.service';\nexport class CodService { o = OrderService; }\n",
    'modules/user/user.service.ts':
      "import type { OrderService } from '@/modules/order/order.service';\nimport { Order } from '@/modules/order/entities/order.entity';\nexport type Ref = OrderService;\nexport class UserService { o = Order; }\n",
  };
  try {
    for (const [name, content] of Object.entries(inputs)) {
      const file = path.join(src, name);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, content);
    }
    const res = spawnSync(process.execPath, ['bin/slop-lint.mjs', src, '--preset', 'nestjs'], {
      encoding: 'utf8',
    });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /\[no-module-cycle\]/);
    assert.match(res.stderr, /order\.service\.ts/);
    assert.doesNotMatch(res.stderr, /user\.service\.ts/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
