#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

import { checkControllerZod } from '../rules/controller-zod.mjs';
import { checkModuleStructure } from '../rules/module-structure.mjs';
import { checkTypeormService } from '../rules/typeorm-service.mjs';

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

const args = process.argv.slice(2);
const dirFlagIndex = args.indexOf('--dir');
const rootDir = path.resolve(
  dirFlagIndex !== -1 && args[dirFlagIndex + 1]
    ? args[dirFlagIndex + 1]
    : process.cwd(),
);

const modulesDir = path.join(rootDir, 'src', 'modules');
if (!fs.existsSync(modulesDir)) {
  console.error(`slop-lint: src/modules not found in ${rootDir}`);
  process.exit(1);
}

const { ignoreModules } = loadConfig(rootDir);
const moduleFiles = walkTsFiles(modulesDir).filter((file) => {
  const rel = path.relative(modulesDir, file);
  const modName = rel.split(path.sep)[0];
  return !ignoreModules.has(modName);
});

const issues = [
  ...checkModuleStructure(modulesDir, ignoreModules),
  ...checkControllerZod(moduleFiles),
  ...checkTypeormService(moduleFiles),
];

if (issues.length === 0) {
  console.log(`slop-lint: OK (${moduleFiles.length} files checked)`);
  process.exit(0);
}

for (const issue of issues) {
  const rel = path.relative(rootDir, issue.file);
  console.error(`${rel} — [${issue.rule}] ${issue.message}`);
}
console.error(`\nslop-lint: found ${issues.length} issue(s)`);
process.exit(1);
