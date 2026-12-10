import fs from 'node:fs';
import path from 'node:path';
import { lineNumber, maskComments } from '../line-number.mjs';

export const meta = {
  id: 'layer-imports',
  description: 'Keep shared → modules → features boundaries; features cannot import each other',
};

function layerInfo(file, srcRoot) {
  const parts = path.relative(srcRoot, file).split(path.sep);
  if (!['shared', 'modules', 'features'].includes(parts[0])) return null;
  return { layer: parts[0], feature: parts[1] };
}

export function check({ files }) {
  const issues = [];
  for (const file of files) {
    const marker = `${path.sep}src${path.sep}`;
    const index = file.lastIndexOf(marker);
    if (index === -1) continue;
    const srcRoot = file.slice(0, index + marker.length - 1);
    const source = layerInfo(file, srcRoot);
    if (!source) continue;
    const content = maskComments(fs.readFileSync(file, 'utf8'));
    const imports = /\b(?:import|export)\s+(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    for (const match of content.matchAll(imports)) {
      const specifier = match[1] ?? match[2];
      const resolved = specifier.startsWith('@/')
        ? path.join(srcRoot, specifier.slice(2))
        : specifier.startsWith('.')
          ? path.resolve(path.dirname(file), specifier)
          : null;
      if (!resolved) continue;
      const target = layerInfo(resolved, srcRoot);
      if (!target) continue;
      const invalid =
        (source.layer === 'shared' && target.layer !== 'shared') ||
        (source.layer === 'modules' && target.layer === 'features') ||
        (source.layer === 'features' && target.layer === 'features' && source.feature !== target.feature);
      if (invalid) {
        issues.push({ file, line: lineNumber(content, match.index), rule: meta.id, message: `Disallowed import: ${specifier}` });
      }
    }
  }
  return issues;
}
