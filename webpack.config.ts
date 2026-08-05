import { Configuration, DefinePlugin } from 'webpack';

const pjson = require('./package.json');

const isProductionBuild = process.env.NODE_ENV === 'production';

const config: Configuration = {
  entry: {
    'js-extension-sdk': {
      import: './src/index.ts',
      library: {
        name: 'js-extension-sdk',
        type: 'umd',
      },
    },
    // The OpenFeature provider is a separate entry point so that consumers who do not use
    // OpenFeature never have to install @openfeature/web-sdk. Published as the `./openfeature`
    // subpath, hence the nested entry name: it puts the bundle next to its generated .d.ts.
    'openfeature/index': {
      import: './src/openfeature/index.ts',
      library: {
        name: 'js-extension-sdk-openfeature',
        type: 'umd',
      },
    },
  },
  mode: isProductionBuild ? 'production' : 'development',

  // Enable sourcemaps for debugging webpack's output.
  devtool: isProductionBuild ? 'hidden-source-map' : 'source-map',

  resolve: {
    // Add '.ts' as resolvable extensions.
    extensions: ['.ts', '.js'],
  },

  output: {
    // Must contain [name]: with more than one entry a static filename is a webpack error. The main
    // bundle stays at dist/js-extension-sdk.js, which is what `main` points at.
    filename: '[name].js',
  },

  // Normally inferred from output.library.type, but the library is configured per entry (the two
  // bundles need different UMD global names), so it has to be set explicitly. Without it the external
  // descriptors below are never wired up and the externals resolve to undefined at runtime.
  externalsType: 'umd',

  // Each entry gets its own webpack runtime and module registry, so anything shared between the two
  // would be bundled twice. The OpenFeature entry therefore imports the main entry by package name
  // and both that and @openfeature/web-sdk are left external.
  //
  // Note that externals are matched against requests that actually occur, so this is a no-op for the
  // main entry today. If a module shared by both entries ever imports @openfeature/web-sdk, it would
  // silently become an unresolvable external in the main bundle.
  externals: {
    '@openfeature/web-sdk': {
      commonjs: '@openfeature/web-sdk',
      commonjs2: '@openfeature/web-sdk',
      amd: '@openfeature/web-sdk',
      root: 'OpenFeatureWebSDK',
    },
    '@outreach/launchdarkly-js-extension-sdk': {
      commonjs: '@outreach/launchdarkly-js-extension-sdk',
      commonjs2: '@outreach/launchdarkly-js-extension-sdk',
      amd: '@outreach/launchdarkly-js-extension-sdk',
      // The main entry's UMD global, for script-tag consumers.
      root: 'js-extension-sdk',
    },
  },

  plugins: [
    new DefinePlugin({
      __VERSION__: `'${pjson.version}'`,
    }),
  ],
  module: {
    rules: [
      {
        test: /\.ts$/,
        exclude: [/node_modules/],
        use: [
          {
            loader: 'ts-loader',
            options: {
              compilerOptions: {
                // Declarations come from the separate `build:types` step (tsc --emitDeclarationOnly).
                // composite must be turned off alongside declaration, otherwise tsc errors (TS5069).
                declaration: false,
                declarationMap: false,
                composite: false,
                noUnusedParameters: isProductionBuild,
                noUnusedLocals: isProductionBuild,
              },
            },
          },
        ],
      },
    ],
  },
  optimization: {
    minimize: false,
  },
};

export default config;
