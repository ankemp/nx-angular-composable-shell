import * as fs from 'fs';
import { type CreateNodesContext, logger, readJsonFile } from '@nx/devkit';

jest.mock('fs');
jest.mock('@nx/devkit', () => {
  const actual = jest.requireActual('@nx/devkit');
  return {
    ...actual,
    logger: {
      warn: jest.fn(),
    },
    readJsonFile: jest.fn(),
  };
});

import { buildClientTargets, createNodes } from './plugin';

const mockFs = jest.mocked(fs);
const mockLogger = jest.mocked(logger);
const mockReadJsonFile = jest.mocked(readJsonFile);

const WORKSPACE_ROOT = '/workspace';

const TSCONFIG_BASE = {
  compilerOptions: {
    paths: {
      '@nacs/feature-dashboard': ['libs/feature-dashboard/src/index.ts'],
      '@nacs/feature-a': ['libs/feature-a/src/index.ts'],
      '@nacs/feature-b': ['libs/feature-b/src/index.ts'],
      '@nacs/feature-telemetry': ['libs/feature-telemetry/src/index.ts'],
    },
  },
};

function setupMockFiles(
  configs: Record<string, { features: Array<{ module: string; version?: string }> }>,
): void {
  mockFs.existsSync.mockImplementation((filePath: fs.PathLike) => {
    return String(filePath).endsWith('tsconfig.base.json');
  });

  mockReadJsonFile.mockImplementation((filePath: string) => {
    if (filePath === `${WORKSPACE_ROOT}/tsconfig.base.json`) {
      return TSCONFIG_BASE;
    }
    for (const [relativePath, content] of Object.entries(configs)) {
      if (filePath === `${WORKSPACE_ROOT}/${relativePath}`) {
        return content;
      }
    }
    throw new Error(`Unexpected readJsonFile path: ${filePath}`);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('buildClientTargets', () => {
  it('returns {} for *.schema.json files', () => {
    setupMockFiles({});

    const result = buildClientTargets(
      'configs/client-config.schema.json',
      WORKSPACE_ROOT,
    );

    expect(result).toEqual({});
    expect(mockReadJsonFile).not.toHaveBeenCalled();
  });

  it('emits 4 isolated targets for configs/client-dev.json with local features', () => {
    setupMockFiles({
      'configs/client-dev.json': {
        features: [
          { module: '@nacs/feature-dashboard' },
          { module: '@nacs/feature-a' },
          { module: '@nacs/feature-b' },
          { module: '@nacs/feature-telemetry' },
        ],
      },
    });

    const targets = buildClientTargets('configs/client-dev.json', WORKSPACE_ROOT);

    expect(Object.keys(targets)).toEqual([
      'prepare-build--client-dev',
      'build--client-dev',
      'serve--client-dev',
      'serve-static--client-dev',
    ]);

    expect(targets['prepare-build--client-dev']).toEqual({
      executor: '@nacs/build-tools:prepare-build',
      cache: true,
      syncGenerators: ['@nacs/build-tools:sync-schema'],
      inputs: [
        '{workspaceRoot}/configs/client-dev.json',
        '{workspaceRoot}/configs/client-config.schema.json',
        '{workspaceRoot}/tsconfig.base.json',
        '{workspaceRoot}/package.json',
        '{workspaceRoot}/libs/build-tools/src/**/*.ts',
        '{workspaceRoot}/libs/**/package.json',
      ],
      outputs: ['{workspaceRoot}/tmp/composition/client-dev/app.composition.ts'],
      options: {
        client: 'client-dev',
        outputFile: 'tmp/composition/client-dev/app.composition.ts',
      },
    });

    expect(targets['build--client-dev']).toEqual({
      executor: '@angular/build:application',
      cache: true,
      defaultConfiguration: 'production',
      dependsOn: ['prepare-build--client-dev', '^build'],
      outputs: ['{options.outputPath}'],
      inputs: [
        'production',
        '^production',
        {
          dependentTasksOutputFiles: '**/app.composition.ts',
          transitive: false,
        },
        '{workspaceRoot}/libs/feature-dashboard/src/**/*',
        '!{workspaceRoot}/libs/feature-dashboard/src/**/*.spec.ts',
        '!{workspaceRoot}/libs/feature-dashboard/src/**/*.test.ts',
        '{workspaceRoot}/libs/feature-dashboard/package.json',
        '{workspaceRoot}/libs/feature-a/src/**/*',
        '!{workspaceRoot}/libs/feature-a/src/**/*.spec.ts',
        '!{workspaceRoot}/libs/feature-a/src/**/*.test.ts',
        '{workspaceRoot}/libs/feature-a/package.json',
        '{workspaceRoot}/libs/feature-b/src/**/*',
        '!{workspaceRoot}/libs/feature-b/src/**/*.spec.ts',
        '!{workspaceRoot}/libs/feature-b/src/**/*.test.ts',
        '{workspaceRoot}/libs/feature-b/package.json',
        '{workspaceRoot}/libs/feature-telemetry/src/**/*',
        '!{workspaceRoot}/libs/feature-telemetry/src/**/*.spec.ts',
        '!{workspaceRoot}/libs/feature-telemetry/src/**/*.test.ts',
        '{workspaceRoot}/libs/feature-telemetry/package.json',
      ],
      options: {
        outputPath: 'dist/apps/shell/client-dev',
        browser: 'apps/shell/src/main.ts',
        tsConfig: 'apps/shell/tsconfig.app.json',
        assets: [{ glob: '**/*', input: 'apps/shell/public' }],
        styles: ['apps/shell/src/styles.css'],
        fileReplacements: [
          {
            replace: 'apps/shell/src/app/app.composition.ts',
            with: 'tmp/composition/client-dev/app.composition.ts',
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
    });
    expect(
      targets['build--client-dev']?.configurations?.['production']
        ?.fileReplacements,
    ).toBeUndefined();

    expect(targets['serve--client-dev']).toEqual({
      continuous: true,
      executor: '@angular/build:dev-server',
      defaultConfiguration: 'development',
      dependsOn: ['prepare-build--client-dev'],
      readyWhen: { signal: true },
      configurations: {
        production: {
          buildTarget: 'shell:build--client-dev:production',
        },
        development: {
          buildTarget: 'shell:build--client-dev:development',
        },
      },
    });

    expect(targets['serve-static--client-dev']).toEqual({
      continuous: true,
      executor: '@nx/web:file-server',
      readyWhen: { signal: true },
      dependsOn: ['build--client-dev'],
      options: {
        staticFilePath: 'dist/apps/shell/client-dev/browser',
        spa: true,
        watch: false,
      },
    });
    expect(
      targets['serve-static--client-dev']?.options?.buildTarget,
    ).toBeUndefined();
  });

  it('scopes inputs and output paths for configs/client-no-dashboard.json', () => {
    setupMockFiles({
      'configs/client-no-dashboard.json': {
        features: [
          { module: '@nacs/feature-a' },
          { module: '@nacs/feature-b' },
        ],
      },
    });

    const targets = buildClientTargets(
      'configs/client-no-dashboard.json',
      WORKSPACE_ROOT,
    );

    const buildTarget = targets['build--client-no-dashboard'];
    const serializedInputs = JSON.stringify(buildTarget?.inputs ?? []);
    expect(serializedInputs).toContain('libs/feature-a');
    expect(serializedInputs).toContain('libs/feature-b');
    expect(serializedInputs).not.toContain('libs/feature-dashboard');
    expect(serializedInputs).not.toContain('libs/feature-telemetry');
    expect(buildTarget?.options?.outputPath).toBe(
      'dist/apps/shell/client-no-dashboard',
    );
    expect(targets['serve-static--client-no-dashboard']?.options?.staticFilePath).toBe(
      'dist/apps/shell/client-no-dashboard/browser',
    );
  });

  it('disables cache on prepare-build and omits local inputs for versioned features', () => {
    setupMockFiles({
      'configs/client-pinned.json': {
        features: [
          { module: '@nacs/feature-a', version: '1.0.0' },
          { module: '@nacs/feature-b' },
        ],
      },
    });

    const targets = buildClientTargets(
      'configs/client-pinned.json',
      WORKSPACE_ROOT,
    );

    expect(targets['prepare-build--client-pinned']?.cache).toBe(false);

    const serializedInputs = JSON.stringify(
      targets['build--client-pinned']?.inputs ?? [],
    );
    expect(serializedInputs).not.toContain('libs/feature-a');
    expect(serializedInputs).toContain('libs/feature-b');
  });

  describe('error resilience', () => {
    it('returns {} and warns on malformed manifest JSON', () => {
      mockFs.existsSync.mockReturnValue(false);
      mockReadJsonFile.mockImplementation((filePath: string) => {
        if (filePath === `${WORKSPACE_ROOT}/configs/client-broken.json`) {
          throw new SyntaxError('Unexpected token } in JSON');
        }
        throw new Error(`Unexpected readJsonFile path: ${filePath}`);
      });

      const targets = buildClientTargets(
        'configs/client-broken.json',
        WORKSPACE_ROOT,
      );

      expect(targets).toEqual({});
      expect(mockLogger.warn).toHaveBeenCalledTimes(1);
    });

    it('returns {} and warns on invalid manifest features shape', () => {
      mockFs.existsSync.mockReturnValue(false);
      mockReadJsonFile.mockReturnValueOnce(null as unknown as object);

      const nullResult = buildClientTargets(
        'configs/client-invalid.json',
        WORKSPACE_ROOT,
      );
      expect(nullResult).toEqual({});

      mockReadJsonFile.mockReturnValueOnce({ features: 'not-an-array' });

      const badFeaturesResult = buildClientTargets(
        'configs/client-invalid.json',
        WORKSPACE_ROOT,
      );
      expect(badFeaturesResult).toEqual({});
      expect(mockLogger.warn).toHaveBeenCalledTimes(2);
    });

    it('warns and omits local feature inputs when tsconfig.base.json is malformed', () => {
      mockFs.existsSync.mockImplementation((filePath: fs.PathLike) =>
        String(filePath).endsWith('tsconfig.base.json'),
      );
      mockReadJsonFile.mockImplementation((filePath: string) => {
        if (filePath === `${WORKSPACE_ROOT}/tsconfig.base.json`) {
          throw new SyntaxError('Malformed tsconfig.base.json');
        }
        if (filePath === `${WORKSPACE_ROOT}/configs/client-dev.json`) {
          return {
            features: [{ module: '@nacs/feature-a' }],
          };
        }
        throw new Error(`Unexpected readJsonFile path: ${filePath}`);
      });

      const targets = buildClientTargets(
        'configs/client-dev.json',
        WORKSPACE_ROOT,
      );

      expect(Object.keys(targets)).toEqual([
        'prepare-build--client-dev',
        'build--client-dev',
        'serve--client-dev',
        'serve-static--client-dev',
      ]);
      expect(mockLogger.warn).toHaveBeenCalledTimes(1);
      const serializedInputs = JSON.stringify(
        targets['build--client-dev']?.inputs ?? [],
      );
      expect(serializedInputs).not.toContain('libs/feature-a');
    });
  });
});

describe('createNodes', () => {
  it('uses glob configs/client-*.json and attaches inferred targets to apps/shell', async () => {
    setupMockFiles({
      'configs/client-dev.json': {
        features: [{ module: '@nacs/feature-a' }],
      },
    });

    const [glob, createNodesFn] = createNodes;
    expect(glob).toBe('configs/client-*.json');

    const results = await createNodesFn(
      ['configs/client-config.schema.json', 'configs/client-dev.json'],
      undefined,
      {
        nxJsonConfiguration: {},
        workspaceRoot: WORKSPACE_ROOT,
      } as CreateNodesContext,
    );

    expect(results).toHaveLength(2);
    expect(results[0]).toEqual(['configs/client-config.schema.json', {}]);
    expect(results[1]?.[0]).toBe('configs/client-dev.json');
    expect(
      Object.keys(results[1]?.[1]?.projects?.['apps/shell']?.targets ?? {}),
    ).toEqual([
      'prepare-build--client-dev',
      'build--client-dev',
      'serve--client-dev',
      'serve-static--client-dev',
    ]);
  });
});
