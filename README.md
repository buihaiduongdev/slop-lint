# slop-lint

Zero-dependency architecture & pattern linter for NestJS + TypeORM + Zod projects.

## Usage

Install as a devDependency:

```bash
pnpm add -D github:buihaiduongdev/slop-lint
```

Or run directly:

```bash
pnpm dlx github:buihaiduongdev/slop-lint
```

## Rules

- `schema-folder`: `*.schema.ts` must live in `schemas/`.
- `constant-folder`: `*.constant.ts` must live in `constants/`.
- `no-split-input-schema`: avoid splitting `*-input.schema.ts` when a module schema file already exists.
- `no-single-file-types-dir`: avoid `types/` directories with 0–1 file; colocate in `schemas/`.
- `no-zod-in-controller`: controllers must not import `zod`; keep schemas in `schemas/`.
- `no-datasource-with-repo`: services using `@InjectRepository()` must open transactions via `this.<repo>.manager.transaction(...)` instead of injecting `DataSource`.
- `no-promise-all-in-transaction`: avoid `Promise.all` with transaction `manager` inside `.transaction(...)`.

## Config (`.slop-lint.json`)

```json
{
  "modulesDir": "src/modules",
  "ignoreModules": ["legacy-module"]
}
```

Or pass `--modules <path>` via CLI (auto-detects `src/modules`, `src/features`, or `src` if omitted).
