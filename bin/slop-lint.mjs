#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

import { checkControllerZod } from '../rules/controller-zod.mjs';
import { checkModuleStructure } from '../rules/module-structure.mjs';
import { checkTypeormService } from '../rules/typeorm-service.mjs';

const useColor =
  !process.env.NO_COLOR &&
  (process.stdout.isTTY || process.stderr.isTTY || process.env.FORCE_COLOR);

const c = {
  reset: useColor ? '\x1b[0m' : '',
  bold: useColor ? '\x1b[1m' : '',
  dim: useColor ? '\x1b[2m' : '',
  red: useColor ? '\x1b[31m' : '',
  green: useColor ? '\x1b[32m' : '',
  yellow: useColor ? '\x1b[33m' : '',
  cyan: useColor ? '\x1b[36m' : '',
};

function walkTsFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkTsFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

function loadConfig(rootDir) {
  const configPath = path.join(rootDir, '.slop-lint.json');
  if (!fs.existsSync(configPath)) return { ignoreModules: new Set() };
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  return {
    ignoreModules: new Set(raw.ignoreModules ?? []),
  };
}

const startedAt = performance.now();
const args = process.argv.slice(2);
const dirFlagIndex = args.indexOf('--dir');
const rootDir = path.resolve(
  dirFlagIndex !== -1 && args[dirFlagIndex + 1]
    ? args[dirFlagIndex + 1]
    : process.cwd(),
);

const modulesDir = path.join(rootDir, 'src', 'modules');
if (!fs.existsSync(modulesDir)) {
  console.error(
    `${c.red}✖${c.reset} ${c.bold}slop-lint:${c.reset} src/modules not found in ${c.dim}${rootDir}${c.reset}`,
  );
  process.exit(1);
}

const { ignoreModules } = loadConfig(rootDir);
const moduleFiles = walkTsFiles(modulesDir).filter((file) => {
  const rel = path.relative(modulesDir, file);
  const modName = rel.split(path.sep)[0];
  return !ignoreModules.has(modName);
});

const RULES = [checkModuleStructure, checkControllerZod, checkTypeormService];

const context = { rootDir, modulesDir, moduleFiles, ignoreModules };
const issues = RULES.flatMap((check) => check(context));

const elapsedMs = Math.round(performance.now() - startedAt);

if (issues.length === 0) {
  console.log(
    `${c.green}✔${c.reset} ${c.bold}slop-lint${c.reset} ${c.dim}· 0 issues across ${moduleFiles.length} files (${elapsedMs}ms)${c.reset}`,
  );
  process.exit(0);
}

const byFile = new Map();
for (const issue of issues) {
  const rel = path.relative(rootDir, issue.file);
  if (!byFile.has(rel)) byFile.set(rel, []);
  byFile.get(rel).push(issue);
}

console.error('');
for (const [relPath, fileIssues] of byFile) {
  console.error(`${c.cyan}${c.bold}${relPath}${c.reset}`);
  for (const issue of fileIssues) {
    console.error(
      `  ${c.red}✖${c.reset} ${c.yellow}[${issue.rule}]${c.reset} ${issue.message}`,
    );
  }
  console.error('');
}

console.error(
  `${c.red}${c.bold}✖ ${issues.length} issue(s)${c.reset} ${c.dim}in ${byFile.size} file(s) · checked ${moduleFiles.length} files (${elapsedMs}ms)${c.reset}`,
);
process.exit(1);
