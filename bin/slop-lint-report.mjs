#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadSlopLintIgnore } from '../lib/ignore.mjs';

const slopLintDir = fileURLToPath(new URL('..', import.meta.url));
const slopLintBin = path.join(slopLintDir, 'bin', 'slop-lint.mjs');
const depcruiseBin = path.join(slopLintDir, 'node_modules', '.bin', 'depcruise');
const toolOxlintBin = path.join(slopLintDir, 'node_modules', '.bin', 'oxlint');
const toolKnipBin = path.join(slopLintDir, 'node_modules', '.bin', 'knip');
const toolJscpdBin = path.join(slopLintDir, 'node_modules', '.bin', 'jscpd');

function parseArgs(argv) {
  let projectDir = process.cwd();
  let preset = null;
  let shouldOpen = true;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--project' && argv[i + 1]) projectDir = path.resolve(argv[++i]);
    else if (arg === '--preset' && argv[i + 1]) preset = argv[++i];
    else if (arg === '--no-open') shouldOpen = false;
    else if (!arg.startsWith('-')) projectDir = path.resolve(arg);
  }
  return { projectDir, preset, shouldOpen };
}

function detectPreset(projectDir) {
  const pkgPath = path.join(projectDir, 'package.json');
  if (!fs.existsSync(pkgPath)) return 'nestjs';
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (deps['@nestjs/core']) return 'nestjs';
  if (deps.next) return 'nextjs';
  return 'nestjs';
}

function run(cmd, args, cwd) {
  const res = spawnSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' },
    maxBuffer: 32 * 1024 * 1024,
  });
  return {
    status: res.status ?? 1,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
    combined: [res.stdout, res.stderr].filter(Boolean).join('\n').trim(),
  };
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function highlightTsLine(rawLine) {
  const tokenRe =
    /(\/\/.*$|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|@\w+|\b(?:import|export|from|type|interface|class|extends|implements|const|let|var|function|async|await|return|if|else|for|of|in|while|switch|case|default|try|catch|finally|throw|new|private|public|protected|readonly|static|true|false|null|undefined)\b|\b[A-Z][A-Za-z0-9_]*\b|\b\d+(?:_\d+)*(?:\.\d+)?\b)/g;

  let out = '';
  let lastIndex = 0;
  for (const m of rawLine.matchAll(tokenRe)) {
    const idx = m.index ?? 0;
    if (idx > lastIndex) out += escapeHtml(rawLine.slice(lastIndex, idx));
    const tok = m[0];
    let cls = 'tok-num';
    if (tok.startsWith('//') || tok.startsWith('/*')) cls = 'tok-cmt';
    else if (tok.startsWith("'") || tok.startsWith('"') || tok.startsWith('`')) cls = 'tok-str';
    else if (tok.startsWith('@')) cls = 'tok-dec';
    else if (/^[A-Z]/.test(tok)) cls = 'tok-type';
    else if (/^[a-z]/.test(tok)) cls = 'tok-kw';
    out += `<span class="${cls}">${escapeHtml(tok)}</span>`;
    lastIndex = idx + tok.length;
  }
  if (lastIndex < rawLine.length) out += escapeHtml(rawLine.slice(lastIndex));
  return out || ' ';
}

const fileCache = new Map();
function readFileLines(absPath) {
  if (fileCache.has(absPath)) return fileCache.get(absPath);
  try {
    const lines = fs.readFileSync(absPath, 'utf8').split('\n');
    fileCache.set(absPath, lines);
    return lines;
  } catch {
    fileCache.set(absPath, null);
    return null;
  }
}

function renderCodeBlock(projectDir, relFile, targetLine, contextLines = 3) {
  const absPath = path.isAbsolute(relFile) ? relFile : path.resolve(projectDir, relFile);
  const lines = readFileLines(absPath);
  if (!lines) return '';
  const lineNum = Number.isInteger(targetLine) && targetLine > 0 ? targetLine : 1;
  const start = Math.max(1, targetLine ? lineNum - contextLines : 1);
  const end = Math.min(lines.length, targetLine ? lineNum + contextLines : Math.min(lines.length, 8));

  const rows = [];
  for (let i = start; i <= end; i++) {
    const isHit = Boolean(targetLine) && i === lineNum;
    rows.push(
      `<div class="code-line${isHit ? ' hit' : ''}"><span class="ln">${i}</span><span class="src">${highlightTsLine(lines[i - 1] ?? '')}</span></div>`,
    );
  }
  return `<div class="code-block">${rows.join('')}</div>`;
}

function parseSlopLint(output) {
  const items = [];
  let currentRule = '';
  let currentDesc = '';
  for (const raw of output.split('\n')) {
    const line = raw.trim();
    const ruleMatch = /^✖\s+\[([^\]]+)\]/.exec(line);
    if (ruleMatch) {
      currentRule = ruleMatch[1];
      currentDesc = '';
      continue;
    }
    if (line.startsWith('• ')) {
      const rest = line.slice(2);
      const [locPart, detailPart] = rest.split(/\s+—\s+/);
      const locMatch = /^(.+?)(?::(\d+))?$/.exec(locPart.trim());
      if (locMatch) {
        items.push({
          rule: currentRule || 'slop-lint',
          severity: 'error',
          file: locMatch[1],
          line: locMatch[2] ? Number(locMatch[2]) : null,
          message: detailPart || currentDesc || currentRule,
        });
      }
      continue;
    }
    if (currentRule && !currentDesc && line && !line.startsWith('▸') && !line.startsWith('✖')) {
      currentDesc = line;
    }
  }
  return items;
}

function parseOxlintJson(stdout, projectDir) {
  const start = stdout.indexOf('{');
  if (start === -1) return [];
  let parsed;
  try {
    parsed = JSON.parse(stdout.slice(start));
  } catch {
    return [];
  }
  const items = [];
  for (const d of parsed.diagnostics ?? []) {
    const file = d.filename ? path.relative(projectDir, path.resolve(projectDir, d.filename)) : '';
    const line = d.labels?.[0]?.span?.line ?? null;
    items.push({
      rule: d.code || 'oxlint',
      severity: d.severity === 'error' ? 'error' : 'warning',
      file,
      line,
      message: d.message ?? '',
    });
  }
  return items;
}

function parseKnipJson(stdout) {
  const start = stdout.indexOf('{');
  if (start === -1) return [];
  let parsed;
  try {
    parsed = JSON.parse(stdout.slice(start));
  } catch {
    return [];
  }
  const items = [];
  for (const file of parsed.files ?? []) {
    items.push({
      rule: 'unused-file',
      severity: 'warning',
      file,
      line: null,
      message: 'Unused file (not imported anywhere)',
    });
  }
  for (const issue of parsed.issues ?? []) {
    const file = issue.file ?? '';
    for (const dep of issue.dependencies ?? []) {
      items.push({
        rule: 'unused-dep',
        severity: 'warning',
        file,
        line: dep.line ?? null,
        message: `Unused dependency: ${dep.name}`,
      });
    }
    for (const dep of issue.devDependencies ?? []) {
      items.push({
        rule: 'unused-devDep',
        severity: 'warning',
        file,
        line: dep.line ?? null,
        message: `Unused devDependency: ${dep.name}`,
      });
    }
    for (const exp of issue.exports ?? []) {
      items.push({
        rule: 'unused-export',
        severity: 'warning',
        file,
        line: exp.line ?? null,
        message: `Unused export: ${exp.name}`,
      });
    }
    for (const t of issue.types ?? []) {
      items.push({
        rule: 'unused-type',
        severity: 'warning',
        file,
        line: t.line ?? null,
        message: `Unused exported type: ${t.name}`,
      });
    }
  }
  return items;
}

function renderOverviewBar(items) {
  if (items.length === 0) return '';
  const counts = new Map();
  for (const item of items) {
    counts.set(item.rule, (counts.get(item.rule) ?? 0) + 1);
  }
  const pills = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(
      ([rule, count]) =>
        `<button type="button" class="pill" data-rule="${escapeHtml(rule)}"><span>${escapeHtml(rule)}</span><b>${count}</b></button>`,
    )
    .join('');

  return `<div class="overview-card">
    <div class="pill-list">
      <button type="button" class="pill active" data-rule=""><span>All</span><b>${items.length}</b></button>
      ${pills}
    </div>
  </div>`;
}

function parseBetterleaksJson(jsonPath, projectDir) {
  if (!fs.existsSync(jsonPath)) return [];
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.map((item) => {
    const file = item.File ? path.relative(projectDir, path.resolve(projectDir, item.File)) : '';
    return {
      rule: item.RuleID || 'secret',
      severity: 'error',
      file,
      line: item.StartLine ?? null,
      message: `${item.Description || 'Potential secret detected'}${item.Match ? ` — ${item.Match}` : ''}`,
      redacted: true,
    };
  });
}

function renderIssueCards(projectDir, items, emptyText) {
  if (items.length === 0) {
    return `<div class="empty ok">✔ ${escapeHtml(emptyText)}</div>`;
  }
  const cards = items
    .map((item) => {
      const loc = item.line ? `${item.file}:${item.line}` : item.file;
      const badgeCls = item.severity === 'error' ? 'badge-err' : 'badge-warn';
      const codeHtml = item.redacted
        ? ''
        : item.file
          ? renderCodeBlock(projectDir, item.file, item.line)
          : '';
      return `<article class="issue-card" data-rule="${escapeHtml(item.rule)}" data-search="${escapeHtml(`${item.rule} ${item.file} ${item.message}`.toLowerCase())}">
        <div class="issue-head">
          <span class="badge ${badgeCls}">${escapeHtml(item.rule)}</span>
          <span class="issue-loc">${escapeHtml(loc)}</span>
        </div>
        <div class="issue-msg">${escapeHtml(item.message)}</div>
        ${codeHtml}
      </article>`;
    })
    .join('\n');
  return `${renderOverviewBar(items)}\n${cards}`;
}

function parseJscpdJson(jscpdDir) {
  const jsonPath = path.join(jscpdDir, 'jscpd-report.json');
  if (!fs.existsSync(jsonPath)) return { items: [], summary: '' };
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  } catch {
    return { items: [], summary: '' };
  }
  const total = parsed.statistics?.total;
  const summary = total
    ? `${total.clones ?? 0} clones · ${total.duplicatedLines ?? 0} lines (${total.percentage ?? 0}%)`
    : '';
  const items = (parsed.duplicates ?? []).map((dup) => {
    const fileA = dup.firstFile?.name ?? '';
    const startA = dup.firstFile?.startLoc?.line ?? 1;
    const endA = dup.firstFile?.endLoc?.line ?? startA;
    const fileB = dup.secondFile?.name ?? '';
    const startB = dup.secondFile?.startLoc?.line ?? 1;
    const endB = dup.secondFile?.endLoc?.line ?? startB;
    const modMatch = /(?:^|\/)modules\/([^/]+)\//.exec(fileA);
    const group = modMatch ? modMatch[1] : 'other';
    return {
      rule: group,
      severity: 'warning',
      fileA,
      startA,
      endA,
      fileB,
      startB,
      endB,
      lines: dup.lines ?? endA - startA + 1,
      tokens: dup.tokens ?? 0,
      fragment: dup.fragment ?? '',
    };
  });
  return { items, summary };
}

function renderSliceBlock(projectDir, relFile, startLine, endLine, fallbackFragment) {
  const candidates = [
    path.resolve(projectDir, relFile),
    path.resolve(projectDir, 'src', relFile),
  ];
  const fileLines = candidates.map(readFileLines).find(Boolean) ?? null;
  const rows = [];
  if (fileLines) {
    const end = Math.min(fileLines.length, endLine);
    for (let i = startLine; i <= end; i++) {
      rows.push(
        `<div class="code-line"><span class="ln">${i}</span><span class="src">${highlightTsLine(fileLines[i - 1] ?? '')}</span></div>`,
      );
    }
  } else {
    fallbackFragment.split('\n').forEach((line, idx) => {
      rows.push(
        `<div class="code-line"><span class="ln">${startLine + idx}</span><span class="src">${highlightTsLine(line)}</span></div>`,
      );
    });
  }
  return `<div class="split-col">
    <div class="split-head">${escapeHtml(`${relFile}:${startLine}-${endLine}`)}</div>
    <div class="code-block">${rows.join('')}</div>
  </div>`;
}

function renderJscpdCards(projectDir, jscpd) {
  if (jscpd.items.length === 0) {
    return `<div class="empty ok">✔ jscpd: 0 duplicated blocks</div>`;
  }
  const cards = jscpd.items
    .map((item) => {
      return `<article class="issue-card" data-rule="${escapeHtml(item.rule)}">
        <div class="issue-head">
          <span class="badge badge-warn">${item.lines} lines · ${item.tokens} tokens</span>
          <span class="issue-loc">${escapeHtml(item.rule)}</span>
        </div>
        <div class="split-grid">
          ${renderSliceBlock(projectDir, item.fileA, item.startA, item.endA, item.fragment)}
          ${renderSliceBlock(projectDir, item.fileB, item.startB, item.endB, item.fragment)}
        </div>
      </article>`;
    })
    .join('\n');
  return `${renderOverviewBar(jscpd.items)}\n${cards}`;
}

const { projectDir, preset: argPreset, shouldOpen } = parseArgs(process.argv.slice(2));
const preset = argPreset ?? detectPreset(projectDir);
const projectName = path.basename(projectDir);
const outDir = path.join(projectDir, '.tmp', 'toolbox-report');
const jscpdDir = path.join(outDir, 'jscpd');
fs.mkdirSync(outDir, { recursive: true });
fs.rmSync(jscpdDir, { recursive: true, force: true });

const scanTarget =
  preset === 'nestjs' && fs.existsSync(path.join(projectDir, 'src', 'modules'))
    ? 'src/modules'
    : 'src';

const slopIgnore = loadSlopLintIgnore(projectDir);
console.log(`[toolbox-report] Project: ${projectName} (preset: ${preset}, target: ${scanTarget})`);

console.log('  1/5 Running slop-lint...');
const slopRes = run(
  process.execPath,
  [
    slopLintBin,
    path.join(projectDir, scanTarget),
    '--preset',
    preset,
    '--no-oxlint',
    '--no-knip',
    '--no-jscpd',
  ],
  projectDir,
);
const slopItems = parseSlopLint(slopRes.combined);

console.log('  2/5 Running oxlint (json)...');
const repoOxlintBin = path.join(projectDir, 'node_modules', '.bin', 'oxlint');
const oxlintBin = fs.existsSync(repoOxlintBin) ? repoOxlintBin : toolOxlintBin;
const toolOxlintConfig = path.join(slopLintDir, 'configs', `oxlint-${preset}.json`);
const repoOxlintConfig = path.join(projectDir, '.oxlintrc.json');
let oxlintConfigArg = [];
if (fs.existsSync(toolOxlintConfig) && fs.existsSync(repoOxlintConfig)) {
  const mergedConfigPath = path.join(outDir, 'oxlint.merged.json');
  fs.writeFileSync(
    mergedConfigPath,
    JSON.stringify({ extends: [toolOxlintConfig, repoOxlintConfig] }, null, 2),
    'utf8',
  );
  oxlintConfigArg = ['-c', mergedConfigPath];
} else if (fs.existsSync(repoOxlintConfig)) {
  oxlintConfigArg = ['-c', repoOxlintConfig];
} else if (fs.existsSync(toolOxlintConfig)) {
  oxlintConfigArg = ['-c', toolOxlintConfig];
}
const oxlintTargets = ['src', 'test', 'tests'].filter((dir) =>
  fs.existsSync(path.join(projectDir, dir)),
);
const oxlintRes =
  fs.existsSync(oxlintBin) && oxlintTargets.length > 0
    ? run(oxlintBin, [...oxlintConfigArg, '-f', 'json', ...oxlintTargets], projectDir)
    : { stdout: '' };
const oxlintItems = parseOxlintJson(oxlintRes.stdout, projectDir).filter(
  (item) => !slopIgnore.isIgnored(item.file),
);

console.log('  3/5 Running knip (json)...');
const knipRes = fs.existsSync(toolKnipBin)
  ? run(
      toolKnipBin,
      ['--no-progress', '--exclude', 'enumMembers', '--reporter', 'json'],
      projectDir,
    )
  : run(
      'pnpm',
      ['dlx', 'knip', '--no-progress', '--exclude', 'enumMembers', '--reporter', 'json'],
      projectDir,
    );
const knipItems = parseKnipJson(knipRes.stdout).filter(
  (item) =>
    !(preset === 'nextjs' && item.file.includes('/components/ui/')) &&
    !slopIgnore.isIgnored(item.file),
);

console.log('  4/5 Generating dependency-cruiser HTML...');
const depConfig = path.join(slopLintDir, 'configs', `depcruise-${preset}.cjs`);
let depHtmlRel = null;
if (fs.existsSync(depConfig) && fs.existsSync(depcruiseBin)) {
  const depRes = run(
    depcruiseBin,
    [scanTarget, '--config', depConfig, '--output-type', 'err-html'],
    projectDir,
  );
  if (depRes.stdout.trim()) {
    fs.writeFileSync(path.join(outDir, 'depcruise.html'), depRes.stdout, 'utf8');
    depHtmlRel = './depcruise.html';
  }
}

console.log('  5/6 Running jscpd (json)...');
const jscpdIgnoreList = [
  '**/components/ui/**',
  '**/*.spec.*',
  '**/*.test.*',
  ...slopIgnore.toJscpdPatterns(),
].join(',');
const jscpdArgs = [
  'src',
  '--min-lines',
  '10',
  '--min-tokens',
  '70',
  '--ignore',
  jscpdIgnoreList,
  '--reporters',
  'json',
  '--output',
  jscpdDir,
  '--silent',
];
if (fs.existsSync(toolJscpdBin)) {
  run(toolJscpdBin, jscpdArgs, projectDir);
} else {
  run('pnpm', ['dlx', 'jscpd', ...jscpdArgs], projectDir);
}
const rawJscpdData = parseJscpdJson(jscpdDir);
const jscpdData = {
  ...rawJscpdData,
  duplicates: rawJscpdData.duplicates.filter(
    (d) => !slopIgnore.isIgnored(d.fileA) && !slopIgnore.isIgnored(d.fileB),
  ),
};

console.log('  6/6 Running betterleaks (src/, redacted)...');
const betterleaksJsonPath = path.join(outDir, 'betterleaks.json');
fs.rmSync(betterleaksJsonPath, { force: true });
run(
  'betterleaks',
  [
    'dir',
    '--redact',
    '--report-format',
    'json',
    '--report-path',
    betterleaksJsonPath,
    path.join(projectDir, 'src'),
  ],
  projectDir,
);
const betterleaksItems = parseBetterleaksJson(betterleaksJsonPath, projectDir).filter(
  (item) => !slopIgnore.isIgnored(item.file),
);

const generatedAt = new Date().toLocaleString('vi-VN');

const tabs = [
  { id: 'slop', label: `slop-lint (${slopItems.length})`, href: null },
  { id: 'oxlint', label: `oxlint (${oxlintItems.length})`, href: null },
  { id: 'knip', label: `knip (${knipItems.length})`, href: null },
  { id: 'jscpd', label: `jscpd (${jscpdData.items.length})`, href: null },
  { id: 'betterleaks', label: `betterleaks (${betterleaksItems.length})`, href: null },
  ...(depHtmlRel ? [{ id: 'depcruise', label: 'DepCruiser', href: depHtmlRel }] : []),
];

const html = `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Toolbox Report — ${escapeHtml(projectName)}</title>
  <style>
    :root {
      --bg: #0d1117; --surface: #161b22; --surface-2: #1c222d; --border: #2a3140;
      --text: #e6edf3; --muted: #8b949e; --accent: #58a6ff;
      --ok: #3fb950; --warn: #d29922; --err: #f85149;
      --hit-bg: rgba(248, 81, 73, 0.14); --hit-border: #f85149;
    }
    * { box-sizing: border-box; }
    html, body { margin: 0; height: 100%; background: var(--bg); color: var(--text); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { display: flex; flex-direction: column; }
    header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px; background: var(--surface); border-bottom: 1px solid var(--border); flex-shrink: 0; flex-wrap: wrap; }
    .brand { display: flex; align-items: baseline; gap: 10px; }
    .brand h1 { margin: 0; font-size: 15px; font-weight: 600; }
    .brand span { font-size: 12px; color: var(--muted); }
    nav { display: flex; gap: 6px; flex-wrap: wrap; }
    nav button { background: transparent; color: var(--muted); border: 1px solid var(--border); padding: 6px 12px; border-radius: 6px; cursor: pointer; font-size: 13px; }
    nav button:hover { color: var(--text); border-color: #465066; }
    nav button.active { background: var(--accent); color: #0d1117; border-color: var(--accent); font-weight: 600; }
    .actions { display: flex; align-items: center; gap: 8px; }
    .filter-input { background: var(--bg); color: var(--text); border: 1px solid var(--border); border-radius: 6px; padding: 5px 10px; font-size: 12px; width: 220px; }
    .filter-input:focus { outline: none; border-color: var(--accent); }
    .open-raw { color: var(--muted); font-size: 12px; text-decoration: none; border: 1px solid var(--border); padding: 5px 10px; border-radius: 6px; }
    .open-raw:hover { color: var(--text); border-color: #465066; }
    .hidden { display: none !important; }
    main { flex: 1; min-height: 0; position: relative; }
    .pane { display: none; width: 100%; height: 100%; }
    .pane.active { display: block; }
    iframe { width: 100%; height: 100%; border: 0; background: #fff; }
    .tool-view { height: 100%; overflow-y: auto; padding: 18px; max-width: 1200px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }
    .overview-card { flex: 0 0 auto; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
    .overview-title { font-size: 12px; color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
    .pill-list { display: flex; flex-wrap: wrap; gap: 8px; }
    .pill { display: inline-flex; align-items: center; gap: 8px; background: var(--surface-2); color: var(--text); border: 1px solid var(--border); border-radius: 999px; padding: 5px 11px; font-size: 12px; cursor: pointer; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .pill:hover { border-color: var(--accent); }
    .pill b { background: rgba(255,255,255,0.08); padding: 1px 7px; border-radius: 999px; font-size: 11px; }
    .pill.active { background: var(--accent); color: #0d1117; border-color: var(--accent); font-weight: 600; }
    .pill.active b { background: rgba(13,17,23,0.2); color: #0d1117; }
    .issue-card { flex: 0 0 auto; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; overflow: visible; }
    .issue-head { display: flex; align-items: center; gap: 10px; padding: 10px 14px; background: var(--surface-2); border-bottom: 1px solid var(--border); border-radius: 8px 8px 0 0; flex-wrap: wrap; }
    .badge { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .badge-err { background: rgba(248, 81, 73, 0.16); color: #ff7b72; border: 1px solid rgba(248, 81, 73, 0.4); }
    .badge-warn { background: rgba(210, 153, 34, 0.16); color: #e3b341; border: 1px solid rgba(210, 153, 34, 0.4); }
    .issue-loc { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: var(--accent); }
    .split-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-top: 1px solid var(--border); }
    .split-col { min-width: 0; display: flex; flex-direction: column; }
    .split-col + .split-col { border-left: 1px solid var(--border); }
    .split-head { padding: 6px 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: var(--accent); background: var(--surface); border-bottom: 1px solid var(--border); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    @media (max-width: 900px) { .split-grid { grid-template-columns: 1fr; } .split-col + .split-col { border-left: 0; border-top: 1px solid var(--border); } }
    .issue-msg { padding: 8px 14px; font-size: 13px; color: var(--text); border-bottom: 1px solid var(--border); }
    .code-block { padding: 8px 0; overflow-x: auto; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace; font-size: 12px; line-height: 1.55; background: var(--bg); }
    .code-line { display: flex; padding: 0 12px; white-space: pre; }
    .code-line.hit { background: var(--hit-bg); border-left: 3px solid var(--hit-border); padding-left: 9px; }
    .code-line .ln { width: 44px; flex-shrink: 0; color: #5c6578; text-align: right; padding-right: 14px; user-select: none; }
    .code-line.hit .ln { color: #ff7b72; font-weight: 600; }
    .tok-kw { color: #ff7b72; }
    .tok-str { color: #a5d6ff; }
    .tok-cmt { color: #6e7681; font-style: italic; }
    .tok-dec { color: #d2a8ff; }
    .tok-type { color: #ffa657; }
    .tok-num { color: #79c0ff; }
    .empty { padding: 24px; text-align: center; background: var(--surface); border: 1px solid var(--border); border-radius: 8px; font-size: 14px; }
    .ok { color: var(--ok); }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <h1>Toolbox · ${escapeHtml(projectName)}</h1>
      <span>${escapeHtml(preset)} · ${escapeHtml(generatedAt)}</span>
    </div>
    <nav id="tabs">
      ${tabs
        .map(
          (t, i) =>
            `<button data-tab="${t.id}" data-href="${t.href ?? ''}" class="${i === 0 ? 'active' : ''}">${escapeHtml(t.label)}</button>`,
        )
        .join('')}
    </nav>
    <div class="actions">
      <a id="open-raw" class="open-raw hidden" target="_blank" rel="noopener">Mở file gốc ↗</a>
    </div>
  </header>
  <main>
    <section id="pane-slop" class="pane active">
      <div class="tool-view">${renderIssueCards(projectDir, slopItems, 'slop-lint: 0 issues')}</div>
    </section>
    <section id="pane-oxlint" class="pane">
      <div class="tool-view">${renderIssueCards(projectDir, oxlintItems, 'oxlint: 0 warnings / errors')}</div>
    </section>
    <section id="pane-knip" class="pane">
      <div class="tool-view">${renderIssueCards(projectDir, knipItems, 'knip: 0 unused items')}</div>
    </section>
    <section id="pane-jscpd" class="pane">
      <div class="tool-view">${renderJscpdCards(projectDir, jscpdData)}</div>
    </section>
    <section id="pane-betterleaks" class="pane">
      <div class="tool-view">${renderIssueCards(projectDir, betterleaksItems, 'betterleaks: 0 secrets in src/')}</div>
    </section>
    ${tabs
      .filter((t) => t.href)
      .map(
        (t) =>
          `<section id="pane-${t.id}" class="pane"><iframe data-src="${escapeHtml(t.href)}" title="${escapeHtml(t.label)}"></iframe></section>`,
      )
      .join('')}
  </main>
  <script>
    const buttons = document.querySelectorAll('#tabs button');
    const panes = document.querySelectorAll('.pane');
    const openRaw = document.getElementById('open-raw');

    function applyFilter() {
      const activePane = document.querySelector('.pane.active');
      if (!activePane) return;
      const activePill = activePane.querySelector('.pill.active');
      const selectedRule = activePill ? activePill.dataset.rule || '' : '';
      activePane.querySelectorAll('.issue-card').forEach((card) => {
        const ruleMatch = !selectedRule || card.dataset.rule === selectedRule;
        card.classList.toggle('hidden', !ruleMatch);
      });
    }

    document.querySelectorAll('.pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        const container = pill.closest('.pill-list');
        if (!container) return;
        container.querySelectorAll('.pill').forEach((p) => p.classList.toggle('active', p === pill));
        applyFilter();
      });
    });

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.tab;
        const href = btn.dataset.href;
        buttons.forEach((b) => b.classList.toggle('active', b === btn));
        panes.forEach((p) => p.classList.toggle('active', p.id === 'pane-' + id));
        if (href) {
          const iframe = document.querySelector('#pane-' + id + ' iframe');
          if (iframe && !iframe.src) iframe.src = iframe.dataset.src;
          openRaw.href = href;
          openRaw.classList.remove('hidden');
        } else {
          openRaw.classList.add('hidden');
          applyFilter();
        }
      });
    });
  </script>
</body>
</html>
`;

const indexPath = path.join(outDir, 'index.html');
fs.writeFileSync(indexPath, html, 'utf8');
console.log(`\n✔ Report ready: ${indexPath}`);

if (shouldOpen && process.platform === 'darwin') {
  spawnSync('open', [indexPath], { stdio: 'ignore' });
}
