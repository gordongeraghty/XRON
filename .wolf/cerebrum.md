# XRON Repo Quirks (<= 50 lines)

## Build & TypeScript 7.x Pipeline
- `tsup@9` (`rollup-plugin-dts`) fails under TypeScript 7 (`tsgo`). Keep `dts: false` in `tsup.config.ts`.
- Declarations are emitted by `tsc -p tsconfig.dts.json` (`emitDeclarationOnly: true`, `lib: ["ES2022","DOM"]`, `types: []`), excluding `src/bin.ts`, `src/cli/**/*`, and `src/mcp/**/*`.
- Any Dockerfile or CI build copying config files must include `tsconfig.dts.json`.
- Root `tsconfig.json` requires explicit `"types": ["node"]` (TS 7 defaults `types` to `[]`).
- `site/tsconfig.json` must omit deprecated `"baseUrl"` (TS 7 `TS5102`), and `site/src/vite-env.d.ts` must keep `/// <reference types="vite/client" />` (TS 7 `TS2882`).

## Node 20 vs Vitest 5 Peer Constraint
- `vitest@5.1.2` declares `peerOptional @types/node@"^22.0.0 || >=24.0.0"`. Pinning `@types/node` to `^20.x` breaks `npm ci` with `ERESOLVE` on CI.
- Keep `@types/node` at `^26.6.12` (or `>=22`) and enforce Node 20 runtime parity via zero Node 22+-only APIs in `src/` plus CI `node-version: [20, 22]` running `npm run lint` and `npm test`.

## npm@12 Publishing
- Never prefix `package.json` `"bin"` paths with `./` (use `"dist/bin.js"`, not `"./dist/bin.js"`), or `npm@12` strips all `bin` entries during `npm publish`.
- Keep `"repository.url"` normalized as `"git+https://github.com/gordongeraghty/XRON.git"`.

## Standing Invariants
- Root `"dependencies": {}` (zero runtime dependencies).
- Browser `.d.ts` check (`lib: ["ES2022","DOM"]`, `types: []`) on `dist/index.d.ts` must pass with `0` `Buffer`/`NodeJS`/`node:` leaks in `dist/**/*.d.ts`.
- `site/` uses Tailwind v4 (`@custom-variant dark (&:where(.dark, .dark *))`): `41` `:where(.dark,.dark *)` selectors, `0` `prefers-color-scheme`.
- `npm run doctor` must print `ok=true | PASS`.
