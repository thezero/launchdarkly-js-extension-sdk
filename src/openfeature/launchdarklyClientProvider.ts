import type {
  EvaluationContext,
  JsonValue,
  Logger,
  Provider,
  ProviderMetadata,
  ResolutionDetails,
  TrackingEventDetails,
} from '@openfeature/web-sdk';
import {
  ErrorCode,
  GeneralError,
  OpenFeatureEventEmitter,
  ProviderEvents,
  ProviderStatus,
  StandardResolutionReasons,
} from '@openfeature/web-sdk';

// The package refers to itself so that the OpenFeature bundle can treat the main bundle as an
// external and does not have to bundle a second copy of the LaunchDarkly client. Resolved to
// ./src/index.ts by tsconfig paths and by the jest moduleNameMapper.
import { initialize } from '@outreach/launchdarkly-js-extension-sdk';

import type { LdClient, LdContext, LdFlagChangeset, LdLogger, LdOptions } from '../types';
import type { LaunchDarklyProviderOptions } from './launchdarklyProviderOptions';
import { translateContext } from './translateContext';
import { translateResult } from './translateResult';

declare let __VERSION__: string;

const WRAPPER_NAME = 'open-feature-js-extension';

const defaultLogger: LdLogger = {
  debug: () => {},
  info: message => console.info(message),
  warn: message => console.warn(message),
  error: message => console.error(message),
};

/**
 * Create a ResolutionDetails for an evaluation that produced a type different from the expected type.
 * @param value The default value to populate the ResolutionDetails with.
 * @returns A ResolutionDetails with the default value.
 */
function wrongTypeResult<T>(value: T): ResolutionDetails<T> {
  return {
    value,
    reason: StandardResolutionReasons.ERROR,
    errorCode: ErrorCode.TYPE_MISMATCH,
  };
}

function isEmptyContext(context: EvaluationContext | undefined): boolean {
  return context === undefined || Object.keys(context).length === 0;
}

/**
 * An OpenFeature provider backed by the browser extension flavour of the LaunchDarkly client.
 *
 * It mirrors `@openfeature/launchdarkly-client-provider`, which cannot be used in an extension
 * background service worker because it depends on the official browser SDK.
 */
export class LaunchDarklyClientProvider implements Provider {
  readonly metadata: ProviderMetadata = {
    name: 'launchdarkly-js-extension-provider',
  };

  readonly runsOn = 'client';

  readonly events = new OpenFeatureEventEmitter();

  private readonly envKey: string;
  private readonly ldOptions: LdOptions;
  private readonly initializationTimeout: number | undefined;
  private readonly logger: LdLogger | Logger;

  private injectedClient: LdClient | undefined;
  private ownsClient = true;
  private _client: LdClient | undefined;

  /*
   * implement status field/accessor
   * https://openfeature.dev/specification/sections/providers#requirement-242
   * */
  private _status: ProviderStatus = ProviderStatus.NOT_READY;

  set status(status: ProviderStatus) {
    this._status = status;
  }

  get status(): ProviderStatus {
    return this._status;
  }

  constructor(envKey: string, options: LaunchDarklyProviderOptions = {}) {
    const { logger, initializationTimeout, ...ldOptions } = options;

    this.envKey = envKey;
    this.logger = logger ?? defaultLogger;
    this.initializationTimeout = initializationTimeout;

    this.ldOptions = {
      ...ldOptions,
      logger: this.logger,
      wrapperName: WRAPPER_NAME,
      wrapperVersion: __VERSION__,
    };
  }

  /**
   * Wraps a client that was already created with this package's `initialize`. The client stays owned
   * by the caller: `onClose` will not close it.
   */
  static fromClient(client: LdClient, options: LaunchDarklyProviderOptions = {}): LaunchDarklyClientProvider {
    const provider = new LaunchDarklyClientProvider('', options);

    provider.injectedClient = client;
    provider.ownsClient = false;

    return provider;
  }

  private get client(): LdClient {
    if (!this._client) {
      throw new GeneralError('Provider is not initialized');
    }

    return this._client;
  }

  async initialize(context?: EvaluationContext): Promise<void> {
    const ldContext: LdContext = isEmptyContext(context)
      ? { kind: 'user', anonymous: true }
      : this.translateContext(context as EvaluationContext);

    if (this.injectedClient) {
      this._client = this.injectedClient;

      if (!isEmptyContext(context)) {
        await this._client.identify(ldContext);
      }
    } else {
      this._client = initialize(this.envKey, ldContext, this.ldOptions);
    }

    /*
     * set event listeners to propagate ld events to open feature provider,
     * use LD property streaming, since when enabled you are opting in for streaming updates
     * */
    if (this.ldOptions.streaming) {
      this.setListeners();
    }

    try {
      await this._client.waitForInitialization(this.initializationTimeout);
      this.status = ProviderStatus.READY;
    } catch {
      // Deliberately not rethrown: a failed initialization leaves the provider serving default
      // values, matching @openfeature/launchdarkly-client-provider.
      this.status = ProviderStatus.ERROR;
    }
  }

  async onClose(): Promise<void> {
    if (!this.ownsClient) {
      return;
    }

    await this.client.close();
  }

  /**
   * Set listeners on the LD client and emit the corresponding event on the provider. Necessary for
   * LD streaming changes.
   */
  private setListeners(): void {
    this.client.on('change', (changeset: LdFlagChangeset) => {
      this.events.emit(ProviderEvents.ConfigurationChanged, {
        flagsChanged: Object.keys(changeset),
      });
    });
  }

  async onContextChange(_oldContext: EvaluationContext, newContext: EvaluationContext): Promise<void> {
    // update the context on the LaunchDarkly client, this is so it does not have to be checked on
    // each evaluation
    await this.client.identify(this.translateContext(newContext));
  }

  resolveBooleanEvaluation(flagKey: string, defaultValue: boolean): ResolutionDetails<boolean> {
    const res = this.client.variationDetail(flagKey, defaultValue);

    if (typeof res.value === 'boolean') {
      return translateResult(res);
    }

    return wrongTypeResult(defaultValue);
  }

  resolveNumberEvaluation(flagKey: string, defaultValue: number): ResolutionDetails<number> {
    const res = this.client.variationDetail(flagKey, defaultValue);

    if (typeof res.value === 'number') {
      return translateResult(res);
    }

    return wrongTypeResult(defaultValue);
  }

  resolveStringEvaluation(flagKey: string, defaultValue: string): ResolutionDetails<string> {
    const res = this.client.variationDetail(flagKey, defaultValue);

    if (typeof res.value === 'string') {
      return translateResult(res);
    }

    return wrongTypeResult(defaultValue);
  }

  resolveObjectEvaluation<T extends JsonValue>(flagKey: string, defaultValue: T): ResolutionDetails<T> {
    const res = this.client.variationDetail(flagKey, defaultValue);

    // Arrays are valid JsonValues so they pass through, but unlike the upstream provider a null flag
    // value is treated as a type mismatch rather than an object.
    if (res.value !== null && typeof res.value === 'object') {
      return translateResult(res);
    }

    return wrongTypeResult<T>(defaultValue);
  }

  track(trackingEventName: string, _context: EvaluationContext, { value, ...details }: TrackingEventDetails): void {
    // The LD client already has the context from the identify method, so we can omit it here.
    this.client.track(trackingEventName, details, value);
  }

  private translateContext(context: EvaluationContext): LdContext {
    return translateContext(this.logger as LdLogger, context);
  }
}
