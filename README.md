# slop-lint

Unified architecture & pattern linter powered by `ast-grep`, `dependency-cruiser`, and lightweight file-structure rules, plus shared `oxlint` presets.

## Usage

Install as a devDependency:

```bash
pnpm add -D github:buihaiduongdev/slop-lint
```

Or run directly:

```bash
node /Users/buihaiduong/Workspace/tools/slop-lint/bin/slop-lint.mjs src/modules --preset nestjs
```

Pass a target directory (or omit it to scan the current working directory). Use `--preset <name>` (`nestjs` or `nextjs`) to enable framework-specific rules.

## Architecture

- **`configs/ast-grep/<preset>/rules/*.yml`**: AST rules executed via `@ast-grep/cli`.
  - `nestjs`: `no-datasource-with-repo`, `no-promise-all-in-transaction`, `no-inline-zod`, `no-service-mapper`
  - `nextjs`: `no-api-in-component`
- **`configs/depcruise-<preset>.cjs`**: Dependency graph & boundary rules executed via `dependency-cruiser` (uses the project's `tsconfig.json` and ignores `import type`).
  - `nestjs`: `no-module-cycle` (circular service imports under `src/modules/`)
  - `nextjs`: `layer-shared-isolation`, `layer-modules-no-features`, `layer-features-isolation`
- **`configs/ls-lint-<preset>.yml`**: File & directory naming and placement rules executed via `@ls-lint/ls-lint`.
  - `nestjs`: `kebab-case` under `src/modules/`, `*.schema.ts` only in `schemas/`, `*.constant.ts` only in `constants/`
- **`rules/<preset>/*.mjs`**: Lightweight custom rules that need multi-file or count heuristics.
  - `nestjs`: `no-split-input-schema`, `no-inline-constants`
  - `nextjs`: `repeated-http-client`
- **`configs/oxlint-<preset>.json`**: Shared Oxlint presets (including `complexity`, `max-depth`, and `import/no-duplicates`).

## Config (`.slop-lint.json`)

```json
{
  "presets": ["nestjs"],
  "rules": {
    "no-datasource-with-repo": false
  }
}
```

## Shared Oxlint Configs (`configs/`)

Projects with `slop-lint` installed can extend shared Oxlint presets directly in `.oxlintrc.json`:

```json
{
  "extends": ["./node_modules/slop-lint/configs/oxlint-nestjs.json"]
}
```
