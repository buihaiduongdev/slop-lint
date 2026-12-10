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

Files and directories are skipped according to Git ignore rules, including nested `.gitignore` files. This also applies to tracked files matching an ignore rule. A Git repository and Git are required to evaluate ignore rules.

Code-level issues include a `file:line` location. File placement rules report the file path without a line number.

## Rules (`1 file = 1 rule`)

### `nextjs` (`--preset nextjs`)

- `layer-imports`: `shared` may not import `modules` or `features`; `modules` may not import `features`; features may not import other features. Supports relative paths and the `@/` alias pointing to `src/`.
- `no-api-in-component`: avoid direct `fetch`, `axios`, and `apiClient` calls in `features/*/components/**/*.tsx`; put requests in services.
- `repeated-http-client`: flags two or more repeated `await` → return `data` patterns for imported HTTP clients in a file; consider a shared request helper. This is a text-based heuristic, so review results and do not assume it catches every syntax variant.

### `nestjs` (`--preset nestjs`)

- `schema-folder`: `*.schema.ts` must live in `schemas/`.
- `constant-folder`: `*.constant.ts` must live in `constants/`.
- `no-split-input-schema`: avoid splitting `*-input.schema.ts` when a module schema file already exists.
- `no-inline-zod`: controllers and services must not import `zod`; keep schemas in `schemas/`.
- `no-datasource-with-repo`: services using `@InjectRepository()` must open transactions via `this.<repo>.manager.transaction(...)` instead of injecting `DataSource`.
- `no-promise-all-in-transaction`: avoid `Promise.all` with transaction `manager` inside `.transaction(...)`.
- `no-module-cycle`: disallow circular service imports between NestJS modules under `src/modules/` (ignores `entities/`, `enums/`, `constants/`, `guards/`, `decorators/`, `schemas/`, `dto/`, `interfaces/`, and `import type`).

## Config (`.slop-lint.json`)

```json
{
  "presets": ["nestjs"],
  "rules": {
    "no-datasource-with-repo": false
  }
}
```
