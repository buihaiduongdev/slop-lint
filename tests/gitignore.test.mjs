import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/slop-lint.mjs', import.meta.url));

test('honors gitignore before traversing directories', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'slop-ignore-'));
  const create = (name, content = '') => {
    const file = path.join(dir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  };
  try {
    execFileSync('git', ['init', '-q', dir]);
    create('.gitignore', '/node_modules/\n/build/\n*.generated.ts\n!keep.generated.ts\n');
    create('src/.gitignore', 'private.ts\n');
    create('.slop-lint.json', JSON.stringify({ presets: ['nestjs'] }));
    create('src/ok.ts');
    create('src/keep.generated.ts');
    create('src/ignored.generated.ts');
    create('src/private.ts');
    create('src/nested/example.tsx');
    create('src/excluded/nested/ignored.ts');
    create('node_modules/pkg/bad.controller.ts', "import { z } from 'zod';");
    create('build/bad.controller.ts', "import { z } from 'zod';");
    let result = spawnSync('node', [cli, '.'], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /across 4 files/);
    result = spawnSync('node', [cli, 'src'], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /across 4 files/);
    result = spawnSync('node', [cli, 'node_modules'], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /across 0 files/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});


test('reports an error when Git ignore rules cannot be evaluated', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'slop-no-git-'));
  try {
    writeFileSync(path.join(dir, 'file.ts'), '');
    const result = spawnSync('node', [cli, '.', '--preset', 'nestjs'], { cwd: dir, encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Git repository not found or Git unavailable/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
