module.exports = {
  moduleFileExtensions: ['ts', 'tsx', 'js'],
  moduleNameMapper: {
    // The OpenFeature provider imports the package by its own name, see tsconfig paths.
    '^@outreach/launchdarkly-js-extension-sdk$': '<rootDir>/src/index.ts',
  },
  restoreMocks: true,
  testEnvironment: 'jsdom',
  testMatch: ['**/*.spec.+(ts|tsx)'],
  transform: {
    '^.+\\.tsx?$': 'ts-jest',
  },
  setupFilesAfterEnv: ['./setupTests.ts'],
};
