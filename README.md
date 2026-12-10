# slop-lint

Unified architecture, hygiene, dead-code, copy-paste, and HTML report linter for **NestJS** and **Next.js** codebases.

Bundles 7 engines out of the box: custom JS rules, `ast-grep`, `dependency-cruiser`, `ls-lint`, `oxlint`, `knip`, and `jscpd`.

## Installation

```bash
pnpm add -D github:buihaiduongdev/slop-lint
```

## Usage

### CLI linter (`slop-lint`)

```bash
# Scan NestJS backend
pnpm exec slop-lint . --preset nestjs

# Scan Next.js frontend
pnpm exec slop-lint . --preset nextjs

# Skip optional engines when needed
pnpm exec slop-lint . --preset nestjs --no-knip --no-jscpd --no-oxlint
```

Pass a target directory (defaults to `.`) and `--preset <nestjs|nextjs>`.

### HTML Report Dashboard (`slop-lint-report`)

Generates a single interactive HTML dashboard at `<project>/.tmp/toolbox-report/index.html` with tabs for `slop-lint`, `oxlint`, `knip`, side-by-side `jscpd` diffs, `dependency-cruiser` graph, and optional `betterleaks` secret scan:

```bash
pnpm exec slop-lint-report . --preset nestjs
pnpm exec slop-lint-report . --preset nextjs --no-open
```

If `--preset` is omitted, it auto-detects `nestjs` or `nextjs` from `package.json`.

## Rules & Engines

- **`configs/ast-grep/<preset>/rules/*.yml`** (`@ast-grep/cli`):
  - `nestjs`: `no-datasource-with-repo`, `no-promise-all-in-transaction`, `no-inline-zod`, `no-service-mapper`, `no-process-env-outside-config`
  - `nextjs`: `no-api-in-component`, `no-data-hooks-in-component`, `no-helper-fn-in-hook`, `no-manual-safe-parse-in-component`, `no-try-catch-in-component`, `no-try-catch-mutate-async`
- **`configs/depcruise-<preset>.cjs`** (`dependency-cruiser`, respects `tsconfig.json` and ignores `import type`):
  - `nestjs`: `no-module-cycle` (circular service imports under `src/modules/`)
  - `nextjs`: `layer-shared-isolation`, `layer-modules-no-features`, `layer-features-isolation`
- **`configs/ls-lint-<preset>.yml`** (`@ls-lint/ls-lint`):
  - `nestjs`: `kebab-case` under `src/modules/`, `*.schema.ts` in `schemas/`, `*.constant.ts` in `constants/`
- **`rules/<preset>/*.mjs`** (custom multi-file / heuristic rules):
  - `nestjs`: `no-split-input-schema`, `no-inline-constants`
  - `nextjs`: `repeated-http-client`, `max-component-logic`
- **`configs/oxlint-<preset>.json`** (`oxlint`, automatically merged with project `.oxlintrc.json`):
  - `nestjs`: `complexity`, `max-depth`, `import/no-duplicates`
  - `nextjs`: `complexity`, `max-depth`, `max-lines`, `react/no-multi-comp`, `import/no-duplicates`
- **`knip`**: unused files, exports, and types (ignores `components/ui/` for `nextjs`).
- **`jscpd`**: duplicated TypeScript/TSX blocks (`>= 10 lines`, `>= 70 tokens`, ignores tests and `components/ui/`).

## Configuration

### `.slop-lint.json`

Set default presets or disable specific rules/engines in your project root:

```json
{
  "presets": ["nestjs"],
  "rules": {
    "no-datasource-with-repo": false,
    "jscpd": false
  }
}
```

### `.slop-lintignore`

Exclude generated code (e.g., Orval, GraphQL codegen, Prisma) across all engines and the HTML report:

```gitignore
# Orval generated API clients & schemas
src/shared/api/generated/**
src/shared/api/query-generated/**
src/shared/api/zod-generated/**
src/shared/api/models/**
```

### Extending Shared Oxlint Configs

Projects with `slop-lint` installed can also extend the bundled Oxlint presets directly in `.oxlintrc.json`:

```json
{
  "extends": ["./node_modules/slop-lint/configs/oxlint-nestjs.json"]
}
```
