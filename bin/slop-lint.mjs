#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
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
  blue: useColor ? '\x1b[34m' : '',
  magenta: useColor ? '\x1b[35m' : '',
  cyan: useColor ? '\x1b[36m' : '',
  neonBlue: useColor ? '\x1b[38;5;39m' : '',
};

function createIgnoreChecker(targetDir) {
  const root = spawnSync('git', ['-C', targetDir, 'rev-parse', '--show-toplevel'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  if (root.status !== 0) {
    console.error('slop-lint: Git repository not found or Git unavailable; .gitignore cannot be read.');
    process.exit(1);
  }
  const repoRoot = root.stdout.trim();
  return (paths) => {
    if (paths.length === 0) return new Set();
    const result = spawnSync('git', ['-C', repoRoot, 'check-ignore', '--no-index', '-z', '--stdin'], {
      input: `${paths.join('\0')}\0`,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    });
    if (result.error || (result.status !== 0 && result.status !== 1)) {
      throw new Error(`git check-ignore failed: ${result.error?.message ?? result.stderr.trim()}`);
    }
    return new Set(result.stdout.split('\0').filter(Boolean));
  };
}

function walkTsFiles(targetDir, getIgnored) {
  const results = [];
  if (getIgnored([targetDir]).has(targetDir)) return results;
  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const directories = entries.filter((entry) => entry.isDirectory() && entry.name !== '.git').map((entry) => path.join(dir, entry.name));
    const ignored = getIgnored(directories);
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '.git' || ignored.has(fullPath)) continue;
        walk(fullPath);
      } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
        results.push(fullPath);
      }
    }
  }
  walk(targetDir);
  const ignoredFiles = getIgnored(results);
  return results.filter((file) => !ignoredFiles.has(file));
}

function loadConfig(cwd, targetDir) {
  for (const dir of [cwd, targetDir]) {
    const configPath = path.join(dir, '.slop-lint.json');
    if (fs.existsSync(configPath)) {
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      return {
        presets: Array.isArray(raw.presets) ? raw.presets : [],
        rules: raw.rules ?? {},
      };
    }
  }
  return { presets: [], rules: {} };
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
      const fallbackId = file.replace(/\.mjs$/, '');
      const mod = await import(pathToFileURL(path.join(presetDir, file)).href);
      const id = mod.meta?.id ?? fallbackId;
      if (disabledRules[id] === false) continue;
      loaded.push({
        preset,
        id,
        description: mod.meta?.description ?? '',
        check: mod.check,
      });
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

const { presets: configPresets, rules: ruleOverrides } = loadConfig(
  cwd,
  targetDir,
);
const commonDir = path.join(rulesRootDir, 'common');
const activePresets = [
  ...(fs.existsSync(commonDir) ? ['common'] : []),
  ...new Set([...configPresets, ...cliPresets]),
];
if (activePresets.length === 0) {
  console.error(
    `${c.red}✖${c.reset} ${c.bold}slop-lint:${c.reset} no presets selected (pass ${c.yellow}--preset nestjs${c.reset} or configure ${c.dim}.slop-lint.json${c.reset})`,
  );
  process.exit(1);
}
const rules = await loadPresetRules(activePresets, ruleOverrides);

const getIgnored = createIgnoreChecker(targetDir);
const files = walkTsFiles(targetDir, getIgnored);

const context = { targetDir, files };
const results = rules
  .map((rule) => ({
    ...rule,
    issues: rule.check(context),
  }))
  .filter((r) => r.issues.length > 0);

const totalIssues = results.reduce((sum, r) => sum + r.issues.length, 0);
const elapsedMs = Math.round(performance.now() - startedAt);

if (totalIssues === 0) {
  console.log(
    `${c.green}✔${c.reset} ${c.bold}slop-lint${c.reset} ${c.dim}· presets: ${activePresets.join(', ')} · 0 issues across ${files.length} files (${elapsedMs}ms)${c.reset}`,
  );
  process.exit(0);
}

const uniqueFiles = new Set(
  results.flatMap((r) => r.issues.map((i) => i.file)),
);

console.error(
  `\n${c.bold}slop-lint${c.reset} ${c.dim}· presets: ${activePresets.join(', ')} · checked ${files.length} files${c.reset}`,
);

for (const preset of activePresets) {
  const presetRules = results.filter((r) => r.preset === preset);
  if (presetRules.length === 0) continue;

  const presetCount = presetRules.reduce((sum, r) => sum + r.issues.length, 0);
  console.error(
    `\n${c.magenta}${c.bold}▸ ${preset}${c.reset} ${c.dim}(${presetCount})${c.reset}`,
  );

  for (const rule of presetRules) {
    console.error(
      `\n  ${c.red}✖${c.reset} ${c.yellow}${c.bold}[${rule.id}]${c.reset} ${c.dim}(${rule.issues.length})${c.reset}`,
    );
    if (rule.description) {
      console.error(`    ${c.neonBlue}${rule.description}${c.reset}`);
    }
    for (const issue of rule.issues) {
      const rel = path.relative(cwd, issue.file) || issue.file;
      const location = issue.line ? `${rel}:${issue.line}` : rel;
      const detail =
        rule.id === 'layer-imports' || rule.id === 'no-module-cycle'
          ? ` — ${issue.message}`
          : '';
      console.error(`    ${c.cyan}•${c.reset} ${location}${detail}`);
    }
  }
}

console.error(
  `\n${c.red}${c.bold}✖ ${totalIssues} issue(s)${c.reset} ${c.dim}across ${results.length} rule(s) in ${uniqueFiles.size} file(s) (${elapsedMs}ms)${c.reset}\n`,
);
process.exit(1);
