#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rulesRootDir = path.resolve(__dirname, '..', 'rules');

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

function loadConfig(cwd, targetDir) {
  for (const dir of [cwd, targetDir]) {
    const configPath = path.join(dir, '.slop-lint.json');
    if (fs.existsSync(configPath)) {
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      return {
        ignoreDirs: new Set(raw.ignoreDirs ?? []),
        presets: Array.isArray(raw.presets) ? raw.presets : [],
        rules: raw.rules ?? {},
      };
    }
  }
  return { ignoreDirs: new Set(), presets: [], rules: {} };
}

function parseCliArgs(args) {
  let dirArg;
  const presets = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--dir' && args[i + 1]) {
      dirArg = args[++i];
    } else if (arg === '--preset' && args[i + 1]) {
      presets.push(...args[++i].split(',').filter(Boolean));
    } else if (!arg.startsWith('-') && !dirArg) {
      dirArg = arg;
    }
  }
  return { dirArg, presets };
}

async function loadPresetRules(presetNames, disabledRules) {
  const loaded = [];
  for (const preset of presetNames) {
    const presetDir = path.join(rulesRootDir, preset);
    if (!fs.existsSync(presetDir)) {
      console.error(
        `${c.red}✖${c.reset} ${c.bold}slop-lint:${c.reset} unknown preset ${c.yellow}${preset}${c.reset}`,
      );
      process.exit(1);
    }
    const entries = fs
      .readdirSync(presetDir)
      .filter((f) => f.endsWith('.mjs'))
      .sort();
    for (const file of entries) {
      const ruleId = file.replace(/\.mjs$/, '');
      if (disabledRules[ruleId] === false) continue;
      const mod = await import(pathToFileURL(path.join(presetDir, file)).href);
      loaded.push(mod.check);
    }
  }
  return loaded;
}

const startedAt = performance.now();
const cwd = process.cwd();
const { dirArg, presets: cliPresets } = parseCliArgs(process.argv.slice(2));
const targetDir = path.resolve(cwd, dirArg ?? '.');

if (!fs.existsSync(targetDir)) {
  console.error(
    `${c.red}✖${c.reset} ${c.bold}slop-lint:${c.reset} directory not found: ${c.dim}${targetDir}${c.reset}`,
  );
  process.exit(1);
}

const { ignoreDirs, presets: configPresets, rules: ruleOverrides } = loadConfig(
  cwd,
  targetDir,
);
const activePresets = ['common', ...new Set([...configPresets, ...cliPresets])];
const rules = await loadPresetRules(activePresets, ruleOverrides);

const files = walkTsFiles(targetDir).filter((file) => {
  const rel = path.relative(targetDir, file);
  const topDir = rel.split(path.sep)[0];
  return !ignoreDirs.has(topDir);
});

const context = { targetDir, files, ignoreDirs };
const issues = rules.flatMap((check) => check(context));

const elapsedMs = Math.round(performance.now() - startedAt);

if (issues.length === 0) {
  console.log(
    `${c.green}✔${c.reset} ${c.bold}slop-lint${c.reset} ${c.dim}· 0 issues across ${files.length} files (${elapsedMs}ms)${c.reset}`,
  );
  process.exit(0);
}

const byFile = new Map();
for (const issue of issues) {
  const rel = path.relative(cwd, issue.file) || issue.file;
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
  `${c.red}${c.bold}✖ ${issues.length} issue(s)${c.reset} ${c.dim}in ${byFile.size} file(s) · checked ${files.length} files (${elapsedMs}ms)${c.reset}`,
);
process.exit(1);
