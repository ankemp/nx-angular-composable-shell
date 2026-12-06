import * as fs from 'fs';
import {
  type CreateDependenciesContext,
  type CreateNodesContext,
  DependencyType,
  logger,
  readJsonFile,
  validateDependency,
} from '@nx/devkit';

jest.mock('fs');
jest.mock('@nx/devkit', () => {
  const actual = jest.requireActual('@nx/devkit');
  return {
    ...actual,
    logger: {
      warn: jest.fn(),
    },
    readJsonFile: jest.fn(),
    validateDependency: jest.fn(),
  };
});

import {
  buildClientDependencies,
  buildClientTargets,
  createDependencies,
  createNodes,
} from './plugin';

const mockFs = jest.mocked(fs);
const mockLogger = jest.mocked(logger);
const mockReadJsonFile = jest.mocked(readJsonFile);
const mockValidateDependency = jest.mocked(validateDependency);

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
    const p = String(filePath);
    return (
      p.endsWith('tsconfig.base.json') ||
      Object.keys(configs).some((key) => p === `${WORKSPACE_ROOT}/${key}`)
    );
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
      dependsOn: ['prepare-build--client-dev'],
      outputs: ['{options.outputPath}'],
      inputs: [
        'production',
        {
          input: 'production',
          projects: ['core-admin', 'shell-nav', 'shell-lifecycle'],
        },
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
    expect(buildTarget?.dependsOn).toEqual([
      'prepare-build--client-no-dashboard',
    ]);
    expect(buildTarget?.inputs).toContainEqual({
      input: 'production',
      projects: ['core-admin', 'shell-nav', 'shell-lifecycle'],
    });
    expect(buildTarget?.inputs).not.toContain('^production');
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
      mockFs.existsSync.mockImplementation(
        (filePath: fs.PathLike) =>
          String(filePath) === `${WORKSPACE_ROOT}/configs/client-broken.json`,
      );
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
      mockFs.existsSync.mockImplementation(
        (filePath: fs.PathLike) =>
          String(filePath) === `${WORKSPACE_ROOT}/configs/client-invalid.json`,
      );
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
      mockFs.existsSync.mockImplementation((filePath: fs.PathLike) => {
        const p = String(filePath);
        return (
          p.endsWith('tsconfig.base.json') ||
          p === `${WORKSPACE_ROOT}/configs/client-dev.json`
        );
      });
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

describe('buildClientDependencies & createDependencies', () => {
  function makeDependenciesContext(
    projects: CreateDependenciesContext['projects'] = {
      shell: { root: 'apps/shell' },
      'feature-dashboard': { root: 'libs/feature-dashboard' },
      'feature-a': { root: 'libs/feature-a' },
      'feature-b': { root: 'libs/feature-b' },
    },
  ): CreateDependenciesContext {
    return {
      workspaceRoot: WORKSPACE_ROOT,
      projects,
      externalNodes: {},
      nxJsonConfiguration: {},
      fileMap: { projectFileMap: {}, nonProjectFiles: [] },
      filesToProcess: { projectFileMap: {}, nonProjectFiles: [] },
    };
  }

  it('emits implicit dependencies from shell to local features in configs/client-dev.json and validates each', () => {
    setupMockFiles({
      'configs/client-dev.json': {
        features: [
          { module: '@nacs/feature-dashboard' },
          { module: '@nacs/feature-a' },
        ],
      },
    });

    const context = makeDependenciesContext();
    const deps = buildClientDependencies(context);

    expect(deps).toEqual([
      {
        source: 'shell',
        target: 'feature-dashboard',
        type: DependencyType.implicit,
      },
      {
        source: 'shell',
        target: 'feature-a',
        type: DependencyType.implicit,
      },
    ]);
    expect(mockValidateDependency).toHaveBeenCalledTimes(2);
    expect(mockValidateDependency).toHaveBeenNthCalledWith(1, deps[0], context);
    expect(mockValidateDependency).toHaveBeenNthCalledWith(2, deps[1], context);
  });

  it('skips versioned, unknown, duplicate, and self-dependency targets', () => {
    const features = [
      { module: '@nacs/feature-a' },
      { module: '@nacs/feature-a' }, // duplicate
      { module: '@nacs/feature-b', version: '1.2.3' }, // versioned (remote)
      { module: '@nacs/feature-unknown' }, // missing from tsconfig
      { module: '@nacs/feature-telemetry' }, // in tsconfig, not in context.projects
      { module: '@nacs/shell-alias' }, // self-dependency if mapped to apps/shell
    ];
    setupMockFiles({
      'configs/client-dev.json': { features },
    });
    mockReadJsonFile.mockImplementation((filePath: string) => {
      if (filePath === `${WORKSPACE_ROOT}/tsconfig.base.json`) {
        return {
          compilerOptions: {
            paths: {
              ...TSCONFIG_BASE.compilerOptions.paths,
              '@nacs/shell-alias': ['apps/shell/src/index.ts'],
            },
          },
        };
      }
      if (filePath === `${WORKSPACE_ROOT}/configs/client-dev.json`) {
        return { features };
      }
      throw new Error(`Unexpected readJsonFile path: ${filePath}`);
    });

    const context = makeDependenciesContext();
    const deps = buildClientDependencies(context);

    expect(deps).toEqual([
      {
        source: 'shell',
        target: 'feature-a',
        type: DependencyType.implicit,
      },
    ]);
    expect(mockValidateDependency).toHaveBeenCalledTimes(1);
  });

  it('returns [] when client config file does not exist', () => {
    setupMockFiles({});

    const deps = buildClientDependencies(makeDependenciesContext());
    expect(deps).toEqual([]);
    expect(mockLogger.warn).toHaveBeenCalledTimes(1);
    expect(mockValidateDependency).not.toHaveBeenCalled();
  });

  it('returns [] when apps/shell project is not in context.projects', () => {
    setupMockFiles({
      'configs/client-dev.json': {
        features: [{ module: '@nacs/feature-a' }],
      },
    });

    const deps = buildClientDependencies(
      makeDependenciesContext({
        'feature-a': { root: 'libs/feature-a' },
      }),
    );
    expect(deps).toEqual([]);
    expect(mockFs.existsSync).not.toHaveBeenCalled();
    expect(mockReadJsonFile).not.toHaveBeenCalled();
  });

  it('returns [] and warns when configs/client-dev.json is malformed', () => {
    mockFs.existsSync.mockImplementation(
      (filePath: fs.PathLike) =>
        String(filePath) === `${WORKSPACE_ROOT}/configs/client-dev.json`,
    );
    mockReadJsonFile.mockImplementation((filePath: string) => {
      if (filePath === `${WORKSPACE_ROOT}/configs/client-dev.json`) {
        throw new SyntaxError('Unexpected token } in JSON');
      }
      throw new Error(`Unexpected readJsonFile path: ${filePath}`);
    });

    const deps = buildClientDependencies(makeDependenciesContext());

    expect(deps).toEqual([]);
    expect(mockLogger.warn).toHaveBeenCalledTimes(1);
    expect(mockValidateDependency).not.toHaveBeenCalled();
  });

  it('returns [] and warns when tsconfig.base.json is malformed', () => {
    setupMockFiles({
      'configs/client-dev.json': {
        features: [{ module: '@nacs/feature-a' }],
      },
    });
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

    const deps = buildClientDependencies(makeDependenciesContext());

    expect(deps).toEqual([]);
    expect(mockLogger.warn).toHaveBeenCalledTimes(1);
    expect(mockValidateDependency).not.toHaveBeenCalled();
  });

  it('createDependencies delegates to buildClientDependencies with default config', () => {
    setupMockFiles({
      'configs/client-dev.json': {
        features: [{ module: '@nacs/feature-a' }],
      },
    });

    const context = makeDependenciesContext();
    const deps = createDependencies(undefined, context);

    expect(deps).toEqual([
      {
        source: 'shell',
        target: 'feature-a',
        type: DependencyType.implicit,
      },
    ]);
  });
});
