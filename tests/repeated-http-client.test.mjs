import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { check } from '../rules/nextjs/repeated-http-client.mjs';

test('reports repeated direct unwrapping, not merely multiple HTTP requests', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'slop-http-'));
  const inputs = {
    'destructured.ts': `import { apiClient as transport } from '@/shared/api';
async function a() {
  const { data } = await transport.get<Foo>('/a');
  return data;
}
async function b() {
  const { data: result } = await transport.post('/b', {});
  return result;
}`,
    'response.ts': `import client from 'axios';
async function a() {
  const response = await client.get('/a');
  return response.data;
}
async function b() {
  const result = await client.request({ url: '/b' });
  return result.data;
}`,
    'calls-only.ts': `import client from 'axios';
async function a() { await client.post('/a'); await client.delete('/b'); }`,
    'single.ts': `import client from 'axios';
async function a() { const { data } = await client.get('/a'); return data; }
async function b() { await client.post('/b'); }`,
    'helper.ts': `import { apiRequest } from '@/shared/api/api-request';
apiRequest({ url: '/a' }); apiRequest({ url: '/b' });`,
    'cache.ts': `import { cache } from './cache';
async function a() { const { data } = await cache.get('a'); return data; }
async function b() { const { data } = await cache.get('b'); return data; }`,
    'comments.ts': `import client from 'axios';
// const { data } = await client.get('/a'); return data;
async function b() { const { data } = await client.get('/b'); return data; }`,
    'different-return.ts': `import client from 'axios';
async function a() { const { data } = await client.get('/a'); return data.value; }
async function b() { const { data } = await client.get('/b'); return data.value; }`,
  };
  try {
    const files = Object.entries(inputs).map(([name, content]) => {
      const file = path.join(root, name);
      writeFileSync(file, content);
      return file;
    });
    assert.deepEqual(check({ files }).map(({ file, line }) => [file, line]), [[files[0], 3], [files[1], 3]]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
