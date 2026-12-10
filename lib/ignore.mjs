import fs from 'node:fs';
import path from 'node:path';

function globToRegExp(rawPattern) {
  let pattern = rawPattern.replace(/\\/g, '/').replace(/^\.\//, '');
  const dirOnly = pattern.endsWith('/');
  if (dirOnly) pattern = pattern.slice(0, -1);

  const hasSlash = pattern.includes('/');
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '<<<GLOBSTAR_SLASH>>>')
    .replace(/\*\*/g, '<<<GLOBSTAR>>>')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/<<<GLOBSTAR_SLASH>>>/g, '(?:.*/)?')
    .replace(/<<<GLOBSTAR>>>/g, '.*');

  const prefix = hasSlash ? '^' : '(?:^|/)';
  const suffix = '(?:/.*)?$';
  return new RegExp(`${prefix}${escaped}${suffix}`);
}

export function loadSlopLintIgnore(projectRoot) {
  const ignorePath = path.join(projectRoot, '.slop-lintignore');
  if (!fs.existsSync(ignorePath)) {
    return {
      patterns: [],
      isIgnored: () => false,
      toJscpdPatterns: () => [],
    };
  }

  const patterns = fs
    .readFileSync(ignorePath, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));

  const regexes = patterns.map(globToRegExp);

  function isIgnored(filePath) {
    if (regexes.length === 0 || !filePath) return false;
    const abs = path.isAbsolute(filePath) ? filePath : path.resolve(projectRoot, filePath);
    const rel = path.relative(projectRoot, abs).split(path.sep).join('/');
    if (!rel || rel.startsWith('..')) return false;
    return regexes.some((re) => re.test(rel));
  }

  function toJscpdPatterns() {
    return patterns.map((p) => {
      const clean = p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/$/, '');
      if (clean.includes('*')) return clean.startsWith('**/') ? clean : `**/${clean}`;
      return `**/${clean}/**`;
    });
  }

  return { patterns, isIgnored, toJscpdPatterns };
}
