# slop-lint

Zero-dependency architecture & pattern linter.

## Usage

Install as a devDependency:

```bash
pnpm add -D github:buihaiduongdev/slop-lint
```

Or run directly:

```bash
pnpm dlx github:buihaiduongdev/slop-lint src/modules --preset nestjs
```

Pass a target directory (or omit it to scan the current working directory). Use `--preset <name>` to enable framework-specific rules.

## Rules (`1 file = 1 rule`)

### `common` (always enabled)

- `schema-folder`: `*.schema.ts` must live in `schemas/`.
- `constant-folder`: `*.constant.ts` must live in `constants/`.
- `no-split-input-schema`: avoid splitting `*-input.schema.ts` when a module schema file already exists.
- `no-single-file-types-dir`: avoid `types/` directories with 0–1 file; colocate in `schemas/`.

### `nestjs` (`--preset nestjs`)

- `no-zod-in-controller`: controllers must not import `zod`; keep schemas in `schemas/`.
- `no-datasource-with-repo`: services using `@InjectRepository()` must open transactions via `this.<repo>.manager.transaction(...)` instead of injecting `DataSource`.
- `no-promise-all-in-transaction`: avoid `Promise.all` with transaction `manager` inside `.transaction(...)`.

## Config (`.slop-lint.json`)

```json
{
  "presets": ["nestjs"],
  "ignoreDirs": ["legacy-module"],
  "rules": {
    "no-datasource-with-repo": false
  }
}
```
