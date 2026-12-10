import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('ast-grep detects direct requests in feature components and ignores hooks and comments', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'slop-api-'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  const inputs = {
    'src/features/cart/components/CartView.tsx':
      "export function CartView() {\n  // fetch('/ignored')\n  fetch('/api/cart');\n  apiClient.post('/api/cart');\n  return null;\n}\n",
    'src/features/cart/hooks/useCart.ts':
      "export function useCart() {\n  return fetch('/api/cart');\n}\n",
  };
  try {
    for (const [name, content] of Object.entries(inputs)) {
      const file = path.join(root, name);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, content);
    }
    const res = spawnSync(
      process.execPath,
      ['bin/slop-lint.mjs', path.join(root, 'src'), '--preset', 'nextjs'],
      { encoding: 'utf8' },
    );
    assert.equal(res.status, 1);
    assert.match(res.stderr, /\[no-api-in-component\] \(2\)/);
    assert.match(res.stderr, /CartView\.tsx:3/);
    assert.match(res.stderr, /CartView\.tsx:4/);
    assert.doesNotMatch(res.stderr, /useCart\.ts/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
