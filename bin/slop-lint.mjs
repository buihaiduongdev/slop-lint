#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRootDir = path.resolve(__dirname, '..');
const rulesRootDir = path.join(pkgRootDir, 'rules');
const configsRootDir = path.join(pkgRootDir, 'configs');
const astGrepBin = path.join(pkgRootDir, 'node_modules', '.bin', 'ast-grep');
const depcruiseBin = path.join(pkgRootDir, 'node_modules', '.bin', 'depcruise');
const lsLintBin = path.join(pkgRootDir, 'node_modules', '.bin', 'ls-lint');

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
    const directories = entries
      .filter((entry) => entry.isDirectory() && entry.name !== '.git')
      .map((entry) => path.join(dir, entry.name));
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

function findNearestProjectRoot(targetDir) {
  let dir = targetDir;
  while (true) {
    if (fs.existsSync(path.join(dir, 'tsconfig.json')) || fs.existsSync(path.join(dir, 'package.json'))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return targetDir;
    dir = parent;
  }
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
    const hasAstGrep = fs.existsSync(path.join(configsRootDir, 'ast-grep', preset, 'sgconfig.yml'));
    const hasDepcruise = fs.existsSync(path.join(configsRootDir, `depcruise-${preset}.cjs`));
    if (!fs.existsSync(presetDir) && !hasAstGrep && !hasDepcruise) {
      console.error(
        `${c.red}✖${c.reset} ${c.bold}slop-lint:${c.reset} unknown preset ${c.yellow}${preset}${c.reset}`,
      );
      process.exit(1);
    }
    if (!fs.existsSync(presetDir)) continue;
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

function runAstGrep(preset, targetDir, allowedFiles, disabledRules) {
  const sgConfig = path.join(configsRootDir, 'ast-grep', preset, 'sgconfig.yml');
  if (!fs.existsSync(sgConfig) || !fs.existsSync(astGrepBin)) return [];
  const res = spawnSync(astGrepBin, ['scan', '--config', sgConfig, '--json', targetDir], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (!res.stdout) return [];
  let matches;
  try {
    matches = JSON.parse(res.stdout);
  } catch {
    return [];
  }
  const byRule = new Map();
  for (const m of matches) {
    if (disabledRules[m.ruleId] === false) continue;
    const absFile = path.resolve(m.file);
    if (!allowedFiles.has(absFile)) continue;
    if (!byRule.has(m.ruleId)) {
      byRule.set(m.ruleId, {
        preset,
        id: m.ruleId,
        description: m.message ?? '',
        issues: [],
      });
    }
    byRule.get(m.ruleId).issues.push({
      file: absFile,
      line: (m.range?.start?.line ?? 0) + 1,
      rule: m.ruleId,
      message: m.message ?? '',
    });
  }
  return [...byRule.values()];
}

function runDepcruise(preset, targetDir, disabledRules) {
  const depConfig = path.join(configsRootDir, `depcruise-${preset}.cjs`);
  if (!fs.existsSync(depConfig) || !fs.existsSync(depcruiseBin)) return [];
  const projectRoot = findNearestProjectRoot(targetDir);
  const relTarget = path.relative(projectRoot, targetDir) || '.';
  const args = [relTarget, '--config', depConfig, '--output-type', 'json'];
  if (!fs.existsSync(path.join(projectRoot, 'tsconfig.json'))) {
    args.push('--no-config');
    return [];
  }
  const res = spawnSync(depcruiseBin, args, {
    cwd: projectRoot,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (!res.stdout) return [];
  let report;
  try {
    report = JSON.parse(res.stdout);
  } catch {
    return [];
  }
  const byRule = new Map();
  for (const v of report.summary?.violations ?? []) {
    const id = v.rule?.name ?? 'dependency-cruiser';
    if (disabledRules[id] === false) continue;
    const absFile = path.resolve(projectRoot, v.from);
    if (!byRule.has(id)) {
      byRule.set(id, {
        preset,
        id,
        description: v.comment ?? '',
        showDetail: true,
        issues: [],
      });
    }
    const detail = Array.isArray(v.cycle) && v.cycle.length > 0
      ? `cycle: ${v.from} -> ${v.cycle.map((step) => step.name ?? step).join(' -> ')}`
      : `-> ${v.to}`;
    byRule.get(id).issues.push({
      file: absFile,
      rule: id,
      message: detail,
    });
  }
  return [...byRule.values()];
}

function runLsLint(preset, targetDir, disabledRules) {
  if (disabledRules['ls-lint'] === false) return [];
  const lsConfig = path.join(configsRootDir, `ls-lint-${preset}.yml`);
  if (!fs.existsSync(lsConfig) || !fs.existsSync(lsLintBin)) return [];
  const projectRoot = findNearestProjectRoot(targetDir);
  const res = spawnSync(lsLintBin, ['-config', lsConfig], {
    cwd: projectRoot,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (res.status === 0) return [];
  const output = `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
  const issues = [];
  for (const rawLine of output.split('\n')) {
    const line = rawLine.trim();
    const match = /^(.+?)\s+failed for\s+(.+)$/.exec(line);
    if (!match) continue;
    const absFile = path.resolve(projectRoot, match[1]);
    if (!absFile.startsWith(targetDir)) continue;
    issues.push({
      file: absFile,
      rule: 'ls-lint',
      message: `failed for ${match[2]}`,
    });
  }
  if (issues.length === 0) return [];
  return [
    {
      preset,
      id: 'ls-lint',
      description: 'Enforce file & directory naming and folder placement conventions',
      showDetail: true,
      issues,
    },
  ];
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

const { presets: configPresets, rules: ruleOverrides } = loadConfig(cwd, targetDir);
const commonDir = path.join(rulesRootDir, 'common');
const activePresets = [
  ...(fs.existsSync(commonDir) && fs.readdirSync(commonDir).some((f) => f.endsWith('.mjs')) ? ['common'] : []),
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
const allowedFiles = new Set(files);

const context = { targetDir, files };
const jsResults = rules
  .map((rule) => ({
    ...rule,
    issues: rule.check(context),
  }))
  .filter((r) => r.issues.length > 0);

const astResults = activePresets.flatMap((preset) =>
  runAstGrep(preset, targetDir, allowedFiles, ruleOverrides),
);
const depResults = activePresets.flatMap((preset) =>
  runDepcruise(preset, targetDir, ruleOverrides),
);
const lsResults = activePresets.flatMap((preset) =>
  runLsLint(preset, targetDir, ruleOverrides),
);

const results = [...jsResults, ...astResults, ...depResults, ...lsResults].filter(
  (r) => r.issues.length > 0,
);
const totalIssues = results.reduce((sum, r) => sum + r.issues.length, 0);
const elapsedMs = Math.round(performance.now() - startedAt);

if (totalIssues === 0) {
  console.log(
    `${c.green}✔${c.reset} ${c.bold}slop-lint${c.reset} ${c.dim}· presets: ${activePresets.join(', ')} · 0 issues across ${files.length} files (${elapsedMs}ms)${c.reset}`,
  );
  process.exit(0);
}

const uniqueFiles = new Set(results.flatMap((r) => r.issues.map((i) => i.file)));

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
      const detail = rule.showDetail && issue.message ? ` — ${issue.message}` : '';
      console.error(`    ${c.cyan}•${c.reset} ${location}${detail}`);
    }
  }
}

console.error(
  `\n${c.red}${c.bold}✖ ${totalIssues} issue(s)${c.reset} ${c.dim}across ${results.length} rule(s) in ${uniqueFiles.size} file(s) (${elapsedMs}ms)${c.reset}\n`,
);
process.exit(1);
