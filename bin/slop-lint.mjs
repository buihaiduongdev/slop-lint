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
  if (!fs.existsSync(configPath)) {
    return { modulesDir: undefined, ignoreModules: new Set() };
  }
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  return {
    modulesDir: raw.modulesDir,
    ignoreModules: new Set(raw.ignoreModules ?? []),
  };
}

function getArg(args, flag) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : undefined;
}

function resolveModulesDir(rootDir, cliModulesDir, configModulesDir) {
  const explicit = cliModulesDir ?? configModulesDir;
  if (explicit) return path.resolve(rootDir, explicit);
  for (const candidate of ['src/modules', 'src/features', 'src']) {
    const resolved = path.join(rootDir, candidate);
    if (fs.existsSync(resolved)) return resolved;
  }
  return path.join(rootDir, 'src');
}

const startedAt = performance.now();
const args = process.argv.slice(2);
const rootDir = path.resolve(getArg(args, '--dir') ?? process.cwd());
const config = loadConfig(rootDir);
const ignoreModules = config.ignoreModules;
const modulesDir = resolveModulesDir(
  rootDir,
  getArg(args, '--modules'),
  config.modulesDir,
);

if (!fs.existsSync(modulesDir)) {
  console.error(
    `${c.red}✖${c.reset} ${c.bold}slop-lint:${c.reset} directory not found: ${c.dim}${modulesDir}${c.reset}`,
  );
  process.exit(1);
}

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
