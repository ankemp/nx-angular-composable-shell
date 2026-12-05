# Nx Angular Build-Time White-Labeling & Versioning Guide

## Architectural Overview

This POC shows how to maintain a single Nx monorepo while deploying customized, version-locked Angular applications to different clients:

1. **Client manifests (`configs/client-*.json`):** Each JSON file declares which feature libraries a client receives and optional version pins or nav overrides.
2. **Registry and release:** Feature libraries are published to a private registry (Verdaccio, simulating Nexus) using `nx release` and `.npmrc` scope routing.
3. **Pre-build engine (`@nacs/build-tools`):** An Nx `createNodes` plugin (`libs/build-tools/src/plugin.ts`) infers per-client targets from `configs/client-*.json`. The `prepare-build--<client>` target installs any versioned packages as npm aliases, checks peer dependencies, and writes `tmp/composition/<client>/app.composition.ts`.
4. **Angular build:** Each `build--<client>` target swaps `tmp/composition/<client>/app.composition.ts` into the committed `apps/shell/src/app/app.composition.ts` stub using Angular `fileReplacements`, outputs to `dist/apps/shell/<client>`, and tree-shakes any unreferenced feature from the bundle.

---

## Phase 1: Workspace & Library Setup

Scaffold the integrated monorepo and create publishable feature libraries under `libs/`:

1. **Initialize the monorepo:**
   ```bash
   npx create-nx-workspace@latest nx-angular-composeable-shell --preset=angular-monorepo --appName=shell --standaloneApi
   cd nx-angular-composeable-shell
   ```
2. **Generate publishable features:**
   ```bash
   npx nx g @nx/angular:lib --name=feature-a --directory=libs/feature-a --routing --standalone --publishable --importPath="@nacs/feature-a"
   npx nx g @nx/angular:lib --name=feature-b --directory=libs/feature-b --routing --standalone --publishable --importPath="@nacs/feature-b"
   npx nx g @nx/angular:lib --name=feature-dashboard --directory=libs/feature-dashboard --routing --standalone --publishable --importPath="@nacs/feature-dashboard"
   ```
3. **Add identifiable UI and `nacs-contributions`:**
   Update each feature component with distinct UI (for example, `"Feature A - Version 1"`), export its routes from `src/index.ts`, and declare `nacs-contributions.primary` in the library's `package.json`.

---

## Phase 2: Production Parity Registry Setup (Nexus Simulation)

Use Verdaccio to simulate Nexus and configure `nx release` to publish to it.

1. **Configure the registry route (`.npmrc`):**
   Route `@nacs` packages to the local registry (replace with your Nexus URL in production):
   ```text
   @nacs:registry=http://localhost:4873/
   ```
2. **Configure Nx Release (`nx.json`):**
   ```json
   {
     "release": {
       "projects": ["feature-a", "feature-b", "feature-dashboard", "feature-telemetry"],
       "projectsRelationship": "independent"
     }
   }
   ```
3. **Start the registry:** Run `npx nx local-registry` in a separate terminal.
4. **Publish version 1.0.0:**
   Commit your changes (Nx Release requires a clean working tree), then run:
   ```bash
   npx nx release --first-release
   ```
   Note the published version numbers.
5. **Advance local source to V2:**
   Update `libs/feature-a/src/...` to display `"Feature A - Mainline / Version 2"` without publishing it. This represents unreleased local work.

---

## Phase 3: Client Configurations

Client manifests live in `configs/client-*.json` and validate against `configs/client-config.schema.json`. Routing metadata (`path`, `exportName`, `title`, `icon`) lives in each feature library's `package.json` under `nacs-contributions`, not in the client manifest.

**`configs/client-dev.json`** (local dev: no versions, uses workspace source):

```json
{
  "$schema": "./client-config.schema.json",
  "clientId": "dev",
  "features": [
    { "module": "@nacs/feature-dashboard" },
    { "module": "@nacs/feature-a" },
    { "module": "@nacs/feature-b" },
    { "module": "@nacs/feature-telemetry" }
  ]
}
```

**`configs/client-prod-v1.json`** (production: pins `feature-a` to `1.0.0` from the registry):

```json
{
  "$schema": "./client-config.schema.json",
  "clientId": "client-prod-v1",
  "features": [
    { "module": "@nacs/feature-a", "version": "1.0.0" }
  ]
}
```

---

## Phase 4: The Pre-Build Engine (`libs/build-tools`)

`libs/build-tools` exposes the `@nacs/build-tools:prepare-build` executor, the `@nacs/build-tools:sync-schema` generator/executor, and the Nx 24 `createNodes` plugin (`libs/build-tools/src/plugin.ts`).

```text
libs/build-tools/
  src/
    plugin.ts           Nx 24 createNodes plugin inferring per-client targets from configs/client-*.json
    lib/
      paths.ts          Shared path helpers for composition outputs and library root resolution
      schemas.ts        Zod schemas and validation for package.json, client config, and tsconfig
      resolve.ts        Resolves a feature module's package.json from tsconfig paths or node_modules
      emit.ts           ts-morph AST emission of tmp/composition/<client>/app.composition.ts
      prepare-build.ts  Orchestration: reads config, discovers extension points, calls emit
    executors/
      prepare-build/
        executor.ts     Nx executor entry point
        schema.json     { client (default "client-dev"), outputFile? }
  executors.json        Registers prepare-build and sync-schema under @nacs/build-tools
  package.json          { "name": "@nacs/build-tools", "executors": "./executors.json" }
```

For each `configs/client-*.json` manifest (skipping `*.schema.json`), `plugin.ts` infers four targets on `apps/shell`:

- **`prepare-build--<client>`**: Runs `@nacs/build-tools:prepare-build` with `outputFile: "tmp/composition/<client>/app.composition.ts"`. Its inputs are `configs/<client>.json`, `configs/client-config.schema.json`, `package.json`, `tsconfig.base.json`, `libs/build-tools/src/**/*.ts`, and `libs/**/package.json`. Caching is disabled (`cache: false`) when any feature pins a `version` because `npm install --no-save` mutates root `node_modules`.
- **`build--<client>`**: Runs `@angular/build:application` with `dependsOn: ["prepare-build--<client>", "^build"]`, `fileReplacements` swapping `apps/shell/src/app/app.composition.ts` with `tmp/composition/<client>/app.composition.ts`, isolated output `dist/apps/shell/<client>`, `{ dependentTasksOutputFiles: "**/app.composition.ts", transitive: false }`, and inputs scoped to only the local feature libraries in that client's manifest.
- **`serve--<client>`**: Runs `@angular/build:dev-server` depending on `prepare-build--<client>`.
- **`serve-static--<client>`**: Runs `@nx/web:file-server` with `dependsOn: ["build--<client>"]`, `staticFilePath: "dist/apps/shell/<client>/browser"`, `spa: true`, and `watch: false`.

`tmp/composition/<client>/app.composition.ts` is ignored via `tmp` in `.gitignore`. Because each client writes to its own composition file and `dist/apps/shell/<client>` directory, multiple clients can build in parallel without file races, and changing a feature excluded from a client manifest does not invalidate that client's build.

---

## Phase 5: Shell Application Architecture

`apps/shell/src/app/app.composition.ts` is committed as a minimal empty stub exporting `generatedRoutes`, `extAdmin`, and `generatedProviders`. This keeps `tsc` and IDE type-checking green on a fresh clone before any build runs, without creating static project-graph edges to optional features.

**1. Routing (`apps/shell/src/app/app.routes.ts`):**

```typescript
import { Route } from '@angular/router';

import { generatedRoutes, extAdmin } from './app.composition';

const coreRoutes: Route[] = [
  {
    path: 'admin',
    loadChildren: () =>
      import('@nacs/core-admin').then((m) => m.coreAdminRoutes(extAdmin)),
    data: { title: 'Admin', excludeFromMenu: true },
  },
];

export const appRoutes: Route[] = [...coreRoutes, ...generatedRoutes];
```

**2. Application providers (`apps/shell/src/app/app.config.ts`):**
`app.config.ts` imports `generatedProviders` from `./app.composition` and spreads `...generatedProviders` into `ApplicationConfig.providers`.

**3. Navigation chrome (`libs/shell-nav`):**
The sidebar component reads route metadata (`data.title`, `data.icon`, `data.excludeFromMenu`) from Angular's router configuration and renders nav badge extensions contributed via `@nacs/shell-nav`.

---

## Phase 6: Orchestration & Execution

Default `build`, `serve`, and `serve-static` targets in `apps/shell/project.json` delegate to `client-dev` (with `params: "forward"` on `build` so flags like `--sourceMap=true` pass through). For other clients, run the inferred `build--<client>`, `serve--<client>`, or `serve-static--<client>` target directly:

```bash
# Local dev (uses configs/client-dev.json)
npx nx run shell:serve:dev

# Single production client build
npx nx run shell:build--client-prod-v1:production

# Parallel multi-client builds
npx nx run-many -t build--client-dev build--client-no-dashboard build--client-no-telemetry -p shell
```

### Demonstration Steps

1. **Local dev:** Run `npx nx run shell:serve:dev`. `prepare-build--client-dev` skips npm installs, writes local workspace imports to `tmp/composition/client-dev/app.composition.ts`, and serves the app with live reload.
2. **Versioned production build:** Run `npx nx run shell:build--client-prod-v1:production`. Watch npm install the aliased V1 package from Verdaccio, then serve the isolated output with `npx nx run shell:serve-static--client-prod-v1` (or `npx http-server-spa dist/apps/shell/client-prod-v1/browser`).
3. **Tree-shaking proof:** The UI displays Version 1 of Feature A, and any feature omitted from `client-prod-v1.json` is absent from both `tmp/composition/client-prod-v1/app.composition.ts` and `dist/apps/shell/client-prod-v1`.
