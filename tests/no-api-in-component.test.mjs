import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { check } from '../rules/nextjs/no-api-in-component.mjs';

test('detects direct requests in feature components and ignores hooks and comments', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'slop-api-'));
  const inputs = {
    'src/features/projects/components/List.tsx': "fetch('/projects');\n",
    'src/features/projects/components/Save.tsx': "import axios from 'axios';\naxios.post('/projects');\n",
    'src/features/projects/components/Delete.tsx': "apiClient.delete('/projects');\n",
    'src/features/projects/components/View.tsx': "// fetch('/projects');\nuseProjects();\n",
    'src/features/projects/hooks/use-projects.tsx': "fetch('/projects');\n",
  };
  try {
    const files = Object.entries(inputs).map(([name, content]) => {
      const file = path.join(root, name);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, content);
      return file;
    });
    assert.deepEqual(check({ files }).map((issue) => issue.file), files.slice(0, 3));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
