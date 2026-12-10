import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

function initGitRepo(root) {
  execFileSync('git', ['init', '-q'], { cwd: root });
}

test('depcruise enforces Next.js layer order and feature boundaries for alias and relative imports', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'slop-layers-'));
  const src = path.join(root, 'src');
  initGitRepo(root);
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
    'shared/util.ts': 'export const util = 1;\n',
    'shared/ui/a.tsx': "import { api } from '@/modules/user/api';\nimport { view } from '../../features/auth/view';\nexport const A = () => [api, view];\n",
    'modules/user/api.ts': "export { view } from '@/features/auth/view';\nimport { util } from '@/shared/util';\nexport const api = util;\n",
    'features/auth/util.ts': 'export const authUtil = 1;\n',
    'features/auth/view.tsx': "import { proj } from '@/features/project/view';\nimport { authUtil } from '../../features/auth/util';\nimport { api } from '@/modules/user/api';\nexport const view = [proj, authUtil, api];\n",
    'features/project/view.tsx': "import { util } from '@/shared/util';\n// import bad from '@/features/auth/view';\nexport const proj = util;\n",
  };
  try {
    for (const [name, content] of Object.entries(inputs)) {
      const file = path.join(src, name);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, content);
    }
    const res = spawnSync(process.execPath, ['bin/slop-lint.mjs', src, '--preset', 'nextjs'], {
      encoding: 'utf8',
    });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /\[layer-shared-isolation\] \(2\)/);
    assert.match(res.stderr, /\[layer-modules-no-features\] \(1\)/);
    assert.match(res.stderr, /\[layer-features-isolation\] \(1\)/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
