import {
  defaultCompositionOutputFile,
  resolveLibRootFromTsPath,
} from './paths';

describe('paths', () => {
  describe('defaultCompositionOutputFile', () => {
    it('returns the default composition output file path for a client', () => {
      expect(defaultCompositionOutputFile('client-dev')).toBe(
        'tmp/composition/client-dev/app.composition.ts',
      );
    });
  });

  describe('resolveLibRootFromTsPath', () => {
    it('resolves standard library root from POSIX tsPath', () => {
      expect(resolveLibRootFromTsPath('libs/feature-a/src/index.ts')).toBe(
        'libs/feature-a',
      );
    });

    it('resolves nested group library root from POSIX tsPath', () => {
      expect(
        resolveLibRootFromTsPath('libs/group/feature-a/src/index.ts'),
      ).toBe('libs/group/feature-a');
    });

    it('normalizes Windows backslashes when resolving library root', () => {
      expect(resolveLibRootFromTsPath('libs\\feature-a\\src\\index.ts')).toBe(
        'libs/feature-a',
      );
    });
  });
});
