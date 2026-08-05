import type { Logger } from '@openfeature/web-sdk';

import type { LdLogger, LdOptions } from '../types';

/**
 * Options for the {@link LaunchDarklyClientProvider}.
 *
 * These are the LaunchDarkly client options, so if you want to opt in for streaming updates (and therefore
 * for `ProviderEvents.ConfigurationChanged` events) you have to set `streaming: true` explicitly.
 */
export interface LaunchDarklyProviderOptions extends Omit<LdOptions, 'logger'> {
  logger?: LdLogger | Logger;

  /**
   * How long to wait for the LaunchDarkly client to initialize, in seconds. Passed straight to
   * `waitForInitialization`. When the timeout elapses the provider still resolves, but its status is
   * `ProviderStatus.ERROR` and evaluations fall back to their default values.
   */
  initializationTimeout?: number;
}
