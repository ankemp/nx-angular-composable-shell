import * as fs from 'fs';
import * as path from 'path';
import {
  type CreateNodes,
  type TargetConfiguration,
  createNodesFromFiles,
  readJsonFile,
} from '@nx/devkit';

interface ClientFeatureEntry {
  module: string;
  version?: string;
}

interface ClientManifest {
  features?: ClientFeatureEntry[];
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
  const paths = fs.existsSync(tsconfigPath)
    ? (readJsonFile<TsConfigBase>(tsconfigPath).compilerOptions?.paths ?? {})
    : {};

  const inputs: string[] = [];
  for (const feature of features) {
    if (feature.version) {
      continue;
    }
    const tsPath = paths[feature.module]?.[0];
    if (!tsPath) {
      continue;
    }
    const libRoot = path.dirname(path.dirname(tsPath)).replace(/\\/g, '/');
    inputs.push(
      `{workspaceRoot}/${libRoot}/src/**/*`,
      `!{workspaceRoot}/${libRoot}/src/**/*.spec.ts`,
      `!{workspaceRoot}/${libRoot}/src/**/*.test.ts`,
      `{workspaceRoot}/${libRoot}/package.json`,
    );
  }
  return inputs;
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
  const manifest = readJsonFile<ClientManifest>(
    path.join(workspaceRoot, configFilePath),
  );
  const features = manifest.features ?? [];
  const hasVersionedFeatures = features.some((f) => Boolean(f.version));
  const clientFeatureInputs = resolveLocalFeatureInputs(
    features,
    workspaceRoot,
  );

  const generatedFile = `tmp/composition/${client}/app.composition.ts`;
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
        '{workspaceRoot}/libs/build-tools/src/**/*.ts',
        '{workspaceRoot}/libs/*/package.json',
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
        buildTarget: `shell:${buildTarget}`,
        staticFilePath: `${outputPath}/browser`,
        spa: true,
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
