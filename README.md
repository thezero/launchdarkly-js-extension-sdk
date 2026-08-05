# @outreach/launchdarkly-js-extension-sdk

LaunchDarkly SDK for browser extension background service workers.

The SDK is built on top of [js-sdk-common](https://github.com/launchdarkly/js-sdk-common) which is not an
official API provided by LaunchDarkly. This SDK can break with feature releases of [js-sdk-common](https://github.com/launchdarkly/js-sdk-common).

The implementation of the SDK is similar to [browser SDK](https://github.com/launchdarkly/js-client-sdk) with following differences:

- It uses `fetch` instead of `XMLHttpRequest` for network requests
- It uses `chrome.storage.local` for flag caching instead of `localStorage`
- It does not flush analytic events on shutdown. The browser SDK uses an `unload` listener, which does not
  exist in a service worker, and `chrome.runtime.onSuspend`
  [does not fire](https://groups.google.com/a/chromium.org/g/chromium-extensions/c/8R8ObmX7Ncc/m/SlHlYuSmAwAJ)
  there either.

## Usage

```ts
import { initialize } from '@outreach/launchdarkly-js-extension-sdk';

const client = initialize('LDEnvironmentID', { kind: 'user', key: 'userKey' }, { streaming: true });

await client.waitForInitialization();
const value = client.variation('flagKey', false);
```

## OpenFeature

The `./openfeature` entry point provides an [OpenFeature](https://openfeature.dev/) provider. It is a separate
entry point so that consumers who do not use OpenFeature do not need `@openfeature/web-sdk` installed.

```sh
yarn add @outreach/launchdarkly-js-extension-sdk @openfeature/web-sdk
```

`@openfeature/web-sdk` (`^1.0.0`) is an optional peer dependency — required only when using this entry point.

```ts
import { OpenFeature } from '@openfeature/web-sdk';
import { LaunchDarklyClientProvider } from '@outreach/launchdarkly-js-extension-sdk/openfeature';

// Opt in to streaming explicitly if you want configuration change events.
const provider = new LaunchDarklyClientProvider('LDEnvironmentID', { streaming: true });

await OpenFeature.setContext({ targetingKey: 'userKey' });
await OpenFeature.setProviderAndWait(provider);

const client = OpenFeature.getClient();
const boolValue = client.getBooleanValue('boolFlag', false);
```

To wrap a client you already created with `initialize` — for instance because other code in your service worker
uses the LaunchDarkly API directly — use `fromClient`. The client stays yours: closing the provider will not
close it.

```ts
import { initialize } from '@outreach/launchdarkly-js-extension-sdk';
import { LaunchDarklyClientProvider } from '@outreach/launchdarkly-js-extension-sdk/openfeature';

const ldClient = initialize('LDEnvironmentID', { kind: 'user', key: 'userKey' }, { streaming: true });
const provider = LaunchDarklyClientProvider.fromClient(ldClient, { streaming: true });

await OpenFeature.setProviderAndWait(provider);
```

### Contexts

- `targetingKey` and `key` are equivalent. If both are given, `targetingKey` wins and `key` is discarded with a
  warning.
- The context kind defaults to `user`. Set `kind` for a single-kind context of another kind, or
  `kind: 'multi'` with one nested object per kind for a multi-kind context.
- `privateAttributes` is translated to LaunchDarkly's `_meta.privateAttributes`.
- Always change the context through `OpenFeature.setContext(...)` rather than calling `identify` on the
  underlying client, so the provider stays in sync.
- Keep PII out of `key`/`targetingKey`: LaunchDarkly cannot mark those private. Use `privateAttributes` (or the
  `allAttributesPrivate` / `privateAttributes` client options) for sensitive attributes.

### Events

`ProviderEvents.ConfigurationChanged` is emitted with the changed flag keys, but only when the provider was
constructed with `streaming: true`. Without streaming there are no change events, because the provider does not
subscribe to the LaunchDarkly `change` event at all — subscribing would itself open a streaming connection.

### Module format

Both entry points are published as UMD bundles, so they work with any bundler (webpack 5, vite, rollup,
esbuild) and with a plain script tag. There is no ESM build: importing the package directly from native Node
ESM will not give you working named imports. That is not a supported use case — this SDK only runs in a browser
extension service worker, which always involves a bundler.

### Differences from `@openfeature/launchdarkly-client-provider`

This provider mirrors [`@openfeature/launchdarkly-client-provider`](https://github.com/open-feature/js-sdk-contrib/tree/main/libs/providers/launchdarkly-client),
including its context and result translation, so migrating between them should be uneventful. It differs in
that it:

- is backed by this SDK, so it works in an extension background service worker
- declares `runsOn: 'client'`
- treats a `null` flag value in `resolveObjectEvaluation` as a `TYPE_MISMATCH` rather than a valid object
  (arrays are still valid values)
- reports its metadata name as `launchdarkly-js-extension-provider`

One behaviour is deliberately kept for parity and is worth knowing about: **a failed LaunchDarkly
initialization does not fail `initialize()`**. The provider resolves, `provider.status` becomes
`ProviderStatus.ERROR`, and evaluations return their default values. OpenFeature itself will report the
provider as ready.
