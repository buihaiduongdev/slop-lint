import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { check } from '../rules/nestjs/no-module-cycle.mjs';

test('detects 2-way and 3-way service cycles while ignoring entities, schemas, controllers, and type-only imports', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'slop-mod-cycle-'));
  const src = path.join(root, 'src');
  const inputs = {
    'modules/order/order.service.ts':
      "import { CodService } from '@/modules/cod/cod.service';\nimport { User } from '@/modules/user/entities/user.entity';\n",
    'modules/cod/cod.service.ts':
      "import { OrderService } from '../order/order.service';\n",
    'modules/user/user.service.ts':
      "import type { OrderService } from '@/modules/order/order.service';\nimport { Order } from '@/modules/order/entities/order.entity';\n",
    'modules/user/user.controller.ts':
      "import { OrderService } from '@/modules/order/order.service';\n",
    'modules/a/a.service.ts': "import { B } from '@/modules/b/b.service';\n",
    'modules/b/b.service.ts': "import { C } from '@/modules/c/c.service';\n",
    'modules/c/c.service.ts': "import { A } from '@/modules/a/a.service';\n",
  };

  try {
    const files = Object.entries(inputs).map(([name, content]) => {
      const file = path.join(src, name);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, content);
      return file;
    });

    const issues = check({ files });
    assert.equal(issues.length, 5);
    assert.ok(
      issues.some(
        (i) =>
          i.file === files[0] &&
          i.line === 1 &&
          i.message.includes('order -> cod -> order'),
      ),
    );
    assert.ok(
      issues.some(
        (i) =>
          i.file === files[1] &&
          i.line === 1 &&
          i.message.includes('cod -> order -> cod'),
      ),
    );
    assert.equal(
      issues.filter((i) => i.file === files[2] || i.file === files[3]).length,
      0,
      'type-only, entity, and controller imports should not trigger service module cycles',
    );
    assert.ok(
      issues.some((i) => i.message.includes('a -> b -> c -> a')),
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
