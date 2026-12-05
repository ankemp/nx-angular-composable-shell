import * as fs from 'fs';
import * as path from 'path';
import {
  type CreateNodes,
  type TargetConfiguration,
  createNodesFromFiles,
  logger,
  readJsonFile,
} from '@nx/devkit';
import {
  defaultCompositionOutputFile,
  resolveLibRootFromTsPath,
} from './lib/paths';

interface ClientFeatureEntry {
  module: string;
  version?: string;
}

interface TsConfigBase {
  compilerOptions?: {
    paths?: Record<string, string[]>;
  };
}

function resolveLocalFeatureInputs(
  features: ClientFeatureEntry[],
  workspaceRoot: string,
): string[] {
  const tsconfigPath = path.join(workspaceRoot, 'tsconfig.base.json');
  let paths: Record<string, string[]> = {};
  if (fs.existsSync(tsconfigPath)) {
    try {
      paths =
        readJsonFile<TsConfigBase>(tsconfigPath).compilerOptions?.paths ?? {};
    } catch (error) {
      logger.warn(
        `Failed to parse ${tsconfigPath} while inferring feature inputs: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return [];
    }
  }

  const inputs: string[] = [];
  for (const feature of features) {
    if (feature.version) {
      continue;
    }
    const tsPath = paths[feature.module]?.[0];
    if (!tsPath) {
      continue;
    }
    const libRoot = resolveLibRootFromTsPath(tsPath);
    inputs.push(
      `{workspaceRoot}/${libRoot}/src/**/*`,
      `!{workspaceRoot}/${libRoot}/src/**/*.spec.ts`,
      `!{workspaceRoot}/${libRoot}/src/**/*.test.ts`,
      `{workspaceRoot}/${libRoot}/package.json`,
    );
  }
  return inputs;
}

function parseClientFeatures(
  rawManifest: unknown,
  configFilePath: string,
): ClientFeatureEntry[] | null {
  if (
    typeof rawManifest !== 'object' ||
    rawManifest === null ||
    Array.isArray(rawManifest)
  ) {
    logger.warn(
      `Invalid client manifest in ${configFilePath}: expected a JSON object.`,
    );
    return null;
  }

  const rawFeatures = (rawManifest as { features?: unknown }).features;
  if (rawFeatures !== undefined && !Array.isArray(rawFeatures)) {
    logger.warn(
      `Invalid client manifest in ${configFilePath}: "features" must be an array.`,
    );
    return null;
  }

  const features: ClientFeatureEntry[] = [];
  for (const entry of rawFeatures ?? []) {
    if (
      typeof entry !== 'object' ||
      entry === null ||
      typeof (entry as { module?: unknown }).module !== 'string'
    ) {
      logger.warn(
        `Invalid feature entry in ${configFilePath}: expected an object with a string "module".`,
      );
      return null;
    }
    features.push(entry as ClientFeatureEntry);
  }

  return features;
}

/**
 * Derives isolated prepare-build, build, serve, and serve-static targets on
 * `apps/shell` for a single `configs/client-*.json` manifest.
 */
export function buildClientTargets(
  configFilePath: string,
  workspaceRoot: string,
): Record<string, TargetConfiguration> {
  if (configFilePath.endsWith('.schema.json')) {
    return {};
  }

  const client = path.basename(configFilePath, '.json');
  const manifestPath = path.join(workspaceRoot, configFilePath);
  let rawManifest: unknown;
  try {
    rawManifest = readJsonFile(manifestPath);
  } catch (error) {
    logger.warn(
      `Failed to read client manifest ${configFilePath}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return {};
  }

  const features = parseClientFeatures(rawManifest, configFilePath);
  if (!features) {
    return {};
  }

  const hasVersionedFeatures = features.some((f) => Boolean(f.version));
  const clientFeatureInputs = resolveLocalFeatureInputs(
    features,
    workspaceRoot,
  );

  const generatedFile = defaultCompositionOutputFile(client);
  const outputPath = `dist/apps/shell/${client}`;
  const prepareTarget = `prepare-build--${client}`;
  const buildTarget = `build--${client}`;

  return {
    [prepareTarget]: {
      executor: '@nacs/build-tools:prepare-build',
      // Version pins run `npm install --no-save` against root node_modules outside Nx outputs.
      cache: !hasVersionedFeatures,
      syncGenerators: ['@nacs/build-tools:sync-schema'],
      inputs: [
        `{workspaceRoot}/configs/${client}.json`,
        '{workspaceRoot}/configs/client-config.schema.json',
        '{workspaceRoot}/tsconfig.base.json',
        '{workspaceRoot}/package.json',
        '{workspaceRoot}/libs/build-tools/src/**/*.ts',
        '{workspaceRoot}/libs/**/package.json',
      ],
      outputs: [`{workspaceRoot}/${generatedFile}`],
      options: {
        client,
        outputFile: generatedFile,
      },
    },
    [buildTarget]: {
      executor: '@angular/build:application',
      cache: true,
      defaultConfiguration: 'production',
      dependsOn: [prepareTarget, '^build'],
      outputs: ['{options.outputPath}'],
      inputs: [
        'production',
        '^production',
        {
          dependentTasksOutputFiles: '**/app.composition.ts',
          transitive: false,
        },
        ...clientFeatureInputs,
      ],
      options: {
        outputPath,
        browser: 'apps/shell/src/main.ts',
        tsConfig: 'apps/shell/tsconfig.app.json',
        assets: [{ glob: '**/*', input: 'apps/shell/public' }],
        styles: ['apps/shell/src/styles.css'],
        fileReplacements: [
          {
            replace: 'apps/shell/src/app/app.composition.ts',
            with: generatedFile,
          },
        ],
      },
      configurations: {
        production: {
          budgets: [
            {
              type: 'initial',
              maximumWarning: '500kb',
              maximumError: '1mb',
            },
            {
              type: 'anyComponentStyle',
              maximumWarning: '4kb',
              maximumError: '8kb',
            },
          ],
          outputHashing: 'all',
        },
        development: {
          optimization: false,
          extractLicenses: false,
          sourceMap: true,
        },
      },
    },
    [`serve--${client}`]: {
      continuous: true,
      executor: '@angular/build:dev-server',
      defaultConfiguration: 'development',
      dependsOn: [prepareTarget],
      readyWhen: { signal: true },
      configurations: {
        production: {
          buildTarget: `shell:${buildTarget}:production`,
        },
        development: {
          buildTarget: `shell:${buildTarget}:development`,
        },
      },
    },
    [`serve-static--${client}`]: {
      continuous: true,
      executor: '@nx/web:file-server',
      readyWhen: { signal: true },
      dependsOn: [buildTarget],
      options: {
        staticFilePath: `${outputPath}/browser`,
        spa: true,
        watch: false,
      },
    },
  };
}

/**
 * Nx 24 plugin inferring per-client shell targets from `configs/client-*.json`.
 */
export const createNodes: CreateNodes = [
  'configs/client-*.json',
  async (configFiles, _options, context) => {
    return await createNodesFromFiles(
      (configFile) => {
        const targets = buildClientTargets(configFile, context.workspaceRoot);
        if (Object.keys(targets).length === 0) {
          return {};
        }
        return {
          projects: {
            'apps/shell': { targets },
          },
        };
      },
      configFiles,
      _options,
      context,
    );
  },
];
