import fs from 'node:fs';
import path from 'node:path';
import { lineNumber, maskComments } from '../line-number.mjs';

export const meta = {
  id: 'no-module-cycle',
  description: 'Disallow circular service imports between NestJS modules under src/modules/',
};

const IGNORED_TARGET_DIRS = new Set([
  'entities',
  'enums',
  'constants',
  'guards',
  'decorators',
  'schemas',
  'dto',
  'interfaces',
]);

function moduleInfo(filePath, srcRoot) {
  const parts = path.relative(srcRoot, filePath).split(path.sep);
  if (parts[0] !== 'modules' || !parts[1] || parts[1].startsWith('.')) return null;
  if (parts.length === 2 && /\.(ts|tsx)$/.test(parts[1])) return null;
  return { mod: parts[1], subDir: parts[2] ?? '' };
}

function findSccs(nodes, adj) {
  let index = 0;
  const indices = new Map();
  const lowlink = new Map();
  const stack = [];
  const onStack = new Set();
  const sccs = [];

  function strongConnect(v) {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const scc = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        scc.push(w);
      } while (w !== v);
      if (scc.length > 1) sccs.push(new Set(scc));
    }
  }

  for (const node of nodes) {
    if (!indices.has(node)) strongConnect(node);
  }
  return sccs;
}

function shortestPath(start, target, adj, allowed) {
  const queue = [[start]];
  const visited = new Set([start]);
  while (queue.length > 0) {
    const current = queue.shift();
    const last = current[current.length - 1];
    for (const next of adj.get(last) ?? []) {
      if (!allowed.has(next)) continue;
      if (next === target) return [...current, target];
      if (!visited.has(next)) {
        visited.add(next);
        queue.push([...current, next]);
      }
    }
  }
  return null;
}

export function check({ files }) {
  const edges = new Map();
  const adj = new Map();
  const nodes = new Set();
  const imports =
    /\b(?:import|export)\s+(?!type\b)(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

  for (const file of files) {
    if (!file.endsWith('.service.ts')) continue;
    const marker = `${path.sep}src${path.sep}`;
    const index = file.lastIndexOf(marker);
    if (index === -1) continue;
    const srcRoot = file.slice(0, index + marker.length - 1);
    const source = moduleInfo(file, srcRoot);
    if (!source) continue;

    nodes.add(source.mod);
    const content = maskComments(fs.readFileSync(file, 'utf8'));
    for (const match of content.matchAll(imports)) {
      const specifier = match[1] ?? match[2];
      const resolved = specifier.startsWith('@/')
        ? path.join(srcRoot, specifier.slice(2))
        : specifier.startsWith('.')
          ? path.resolve(path.dirname(file), specifier)
          : null;
      if (!resolved) continue;
      const target = moduleInfo(resolved, srcRoot);
      if (!target || target.mod === source.mod) continue;
      if (IGNORED_TARGET_DIRS.has(target.subDir)) continue;

      nodes.add(target.mod);
      if (!adj.has(source.mod)) adj.set(source.mod, new Set());
      adj.get(source.mod).add(target.mod);

      const key = `${source.mod}->${target.mod}`;
      if (!edges.has(key)) edges.set(key, []);
      edges.get(key).push({
        file,
        line: lineNumber(content, match.index),
        specifier,
      });
    }
  }

  const sccs = findSccs([...nodes].sort(), adj);
  const issues = [];

  for (const scc of sccs) {
    const members = [...scc].sort();
    for (const from of members) {
      const targets = [...(adj.get(from) ?? [])].filter((to) => scc.has(to)).sort();
      for (const to of targets) {
        const back = shortestPath(to, from, adj, scc);
        if (!back) continue;
        const cycle = [from, ...back].join(' -> ');
        for (const ref of edges.get(`${from}->${to}`) ?? []) {
          issues.push({
            file: ref.file,
            line: ref.line,
            rule: meta.id,
            message: `Module cycle (${cycle}): ${ref.specifier}`,
          });
        }
      }
    }
  }

  return issues;
}
