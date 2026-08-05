const initializeMock = jest.fn();
jest.mock('@outreach/launchdarkly-js-extension-sdk', () => ({ initialize: initializeMock }));

import { ErrorCode, ProviderEvents, ProviderStatus, StandardResolutionReasons } from '@openfeature/web-sdk';

import type { LdClient, LdEvaluationDetail, LdFlagChangeset } from '../types';
import { LaunchDarklyClientProvider } from './launchdarklyClientProvider';

type ClientMock = { [K in keyof LdClient]: jest.Mock };

describe('LaunchDarklyClientProvider', () => {
  let client: ClientMock;

  beforeAll(() => {
    Object.defineProperty(globalThis, '__VERSION__', { value: '2.1.0' });
  });

  beforeEach(() => {
    client = {
      waitForInitialization: jest.fn().mockResolvedValue(undefined),
      identify: jest.fn().mockResolvedValue({}),
      on: jest.fn(),
      variation: jest.fn(),
      waitUntilReady: jest.fn(),
      flush: jest.fn(),
      variationDetail: jest.fn(),
      setStreaming: jest.fn(),
      off: jest.fn(),
      track: jest.fn(),
      allFlags: jest.fn(),
      close: jest.fn().mockResolvedValue(undefined),
      getContext: jest.fn(),
      addHook: jest.fn(),
    };
    initializeMock.mockReturnValue(client);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  const detail = (value: unknown, reason = 'FALLTHROUGH'): LdEvaluationDetail => ({
    value,
    variationIndex: 1,
    reason: { kind: reason },
  });

  const initializedProvider = async (options = {}, context = { targetingKey: 'userKey' }) => {
    const provider = new LaunchDarklyClientProvider('envKey', options);
    await provider.initialize(context);

    return provider;
  };

  describe('metadata', () => {
    it('identifies itself as a client side provider', () => {
      const provider = new LaunchDarklyClientProvider('envKey');

      expect(provider.metadata.name).toEqual('launchdarkly-js-extension-provider');
      expect(provider.runsOn).toEqual('client');
      expect(provider.status).toEqual(ProviderStatus.NOT_READY);
    });
  });

  describe('initialize', () => {
    it('initializes the extension sdk with the translated context and wrapper options', async () => {
      const provider = await initializedProvider({ streaming: false, evaluationReasons: true });

      expect(initializeMock).toBeCalledTimes(1);
      expect(initializeMock).toBeCalledWith(
        'envKey',
        { kind: 'user', key: 'userKey' },
        expect.objectContaining({
          streaming: false,
          evaluationReasons: true,
          wrapperName: 'open-feature-js-extension',
          wrapperVersion: '2.1.0',
        })
      );
      expect(provider.status).toEqual(ProviderStatus.READY);
    });

    it('does not pass the provider only options through to the sdk', async () => {
      await initializedProvider({ initializationTimeout: 7 });

      expect(initializeMock.mock.calls[0][2]).not.toHaveProperty('initializationTimeout');
      expect(client.waitForInitialization).toBeCalledWith(7);
    });

    it('uses an anonymous user context when no context is provided', async () => {
      const provider = new LaunchDarklyClientProvider('envKey');
      await provider.initialize();

      expect(initializeMock).toBeCalledWith('envKey', { kind: 'user', anonymous: true }, expect.anything());
    });

    it('uses an anonymous user context when the context is empty', async () => {
      const provider = new LaunchDarklyClientProvider('envKey');
      await provider.initialize({});

      expect(initializeMock).toBeCalledWith('envKey', { kind: 'user', anonymous: true }, expect.anything());
    });

    // Parity with @openfeature/launchdarkly-client-provider: a failed initialization is reported through
    // the status field only, so evaluations fall back to their default values instead of throwing.
    it('resolves with an error status when the client fails to initialize', async () => {
      client.waitForInitialization.mockRejectedValue(new Error('initialization failed'));

      const provider = new LaunchDarklyClientProvider('envKey');
      await expect(provider.initialize({ targetingKey: 'userKey' })).resolves.toBeUndefined();

      expect(provider.status).toEqual(ProviderStatus.ERROR);
    });

    it('subscribes to flag changes when streaming is enabled', async () => {
      await initializedProvider({ streaming: true });

      expect(client.on).toBeCalledTimes(1);
      expect(client.on).toBeCalledWith('change', expect.any(Function));
    });

    it('does not subscribe to flag changes when streaming is not enabled', async () => {
      await initializedProvider();

      expect(client.on).not.toBeCalled();
    });
  });

  describe('events', () => {
    it('emits a configuration changed event with the changed flag keys', async () => {
      const provider = await initializedProvider({ streaming: true });
      const handler = jest.fn();
      provider.events.addHandler(ProviderEvents.ConfigurationChanged, handler);

      const changeset: LdFlagChangeset = {
        flagOne: { current: true, previous: false },
        flagTwo: { current: 'b', previous: 'a' },
      };
      client.on.mock.calls[0][1](changeset);

      expect(handler).toBeCalledWith({ flagsChanged: ['flagOne', 'flagTwo'] });
    });
  });

  describe('resolveBooleanEvaluation', () => {
    it('resolves a boolean flag', async () => {
      const provider = await initializedProvider();
      client.variationDetail.mockReturnValue(detail(true));

      expect(provider.resolveBooleanEvaluation('flagKey', false)).toEqual({
        value: true,
        variant: '1',
        reason: 'FALLTHROUGH',
      });
      expect(client.variationDetail).toBeCalledWith('flagKey', false);
    });

    it('returns a type mismatch when the flag is not a boolean', async () => {
      const provider = await initializedProvider();
      client.variationDetail.mockReturnValue(detail('notABoolean'));

      expect(provider.resolveBooleanEvaluation('flagKey', false)).toEqual({
        value: false,
        reason: StandardResolutionReasons.ERROR,
        errorCode: ErrorCode.TYPE_MISMATCH,
      });
    });
  });

  describe('resolveStringEvaluation', () => {
    it('resolves a string flag', async () => {
      const provider = await initializedProvider();
      client.variationDetail.mockReturnValue(detail('flagValue'));

      expect(provider.resolveStringEvaluation('flagKey', 'default')).toEqual({
        value: 'flagValue',
        variant: '1',
        reason: 'FALLTHROUGH',
      });
    });

    it('returns a type mismatch when the flag is not a string', async () => {
      const provider = await initializedProvider();
      client.variationDetail.mockReturnValue(detail(42));

      expect(provider.resolveStringEvaluation('flagKey', 'default')).toEqual({
        value: 'default',
        reason: StandardResolutionReasons.ERROR,
        errorCode: ErrorCode.TYPE_MISMATCH,
      });
    });
  });

  describe('resolveNumberEvaluation', () => {
    it('resolves a number flag', async () => {
      const provider = await initializedProvider();
      client.variationDetail.mockReturnValue(detail(42));

      expect(provider.resolveNumberEvaluation('flagKey', 0)).toEqual({
        value: 42,
        variant: '1',
        reason: 'FALLTHROUGH',
      });
    });

    it('returns a type mismatch when the flag is not a number', async () => {
      const provider = await initializedProvider();
      client.variationDetail.mockReturnValue(detail('notANumber'));

      expect(provider.resolveNumberEvaluation('flagKey', 0)).toEqual({
        value: 0,
        reason: StandardResolutionReasons.ERROR,
        errorCode: ErrorCode.TYPE_MISMATCH,
      });
    });
  });

  describe('resolveObjectEvaluation', () => {
    it('resolves an object flag', async () => {
      const provider = await initializedProvider();
      client.variationDetail.mockReturnValue(detail({ nested: 'value' }));

      expect(provider.resolveObjectEvaluation('flagKey', {})).toEqual({
        value: { nested: 'value' },
        variant: '1',
        reason: 'FALLTHROUGH',
      });
    });

    it('resolves an array flag', async () => {
      const provider = await initializedProvider();
      client.variationDetail.mockReturnValue(detail(['a', 'b']));

      expect(provider.resolveObjectEvaluation('flagKey', []).value).toEqual(['a', 'b']);
    });

    it.each`
      value           | description
      ${null}         | ${'null'}
      ${'notAnObject'}| ${'a string'}
      ${7}            | ${'a number'}
    `('returns a type mismatch when the flag is $description', async ({ value }) => {
      const provider = await initializedProvider();
      client.variationDetail.mockReturnValue(detail(value));

      expect(provider.resolveObjectEvaluation('flagKey', { fallback: true })).toEqual({
        value: { fallback: true },
        reason: StandardResolutionReasons.ERROR,
        errorCode: ErrorCode.TYPE_MISMATCH,
      });
    });
  });

  describe('onContextChange', () => {
    it('identifies the translated new context', async () => {
      const provider = await initializedProvider();

      await provider.onContextChange({ targetingKey: 'userKey' }, { kind: 'organization', targetingKey: 'orgKey' });

      expect(client.identify).toBeCalledWith({ kind: 'organization', key: 'orgKey' });
    });
  });

  describe('track', () => {
    it('tracks the event with the metric value split out from the details', async () => {
      const provider = await initializedProvider();

      provider.track('eventKey', { targetingKey: 'userKey' }, { value: 12, customProperty: 'customValue' });

      expect(client.track).toBeCalledWith('eventKey', { customProperty: 'customValue' }, 12);
    });
  });

  describe('onClose', () => {
    it('closes a client the provider created', async () => {
      const provider = await initializedProvider();

      await provider.onClose();

      expect(client.close).toBeCalledTimes(1);
    });
  });

  describe('fromClient', () => {
    it('wraps an existing client instead of initializing a new one', async () => {
      const provider = LaunchDarklyClientProvider.fromClient(client as unknown as LdClient);
      await provider.initialize({ targetingKey: 'userKey' });

      expect(initializeMock).not.toBeCalled();
      expect(client.identify).toBeCalledWith({ kind: 'user', key: 'userKey' });
      expect(provider.status).toEqual(ProviderStatus.READY);
    });

    it('does not identify when no context is provided', async () => {
      const provider = LaunchDarklyClientProvider.fromClient(client as unknown as LdClient);
      await provider.initialize();

      expect(client.identify).not.toBeCalled();
    });

    it('evaluates flags against the wrapped client', async () => {
      const provider = LaunchDarklyClientProvider.fromClient(client as unknown as LdClient);
      await provider.initialize();
      client.variationDetail.mockReturnValue(detail(true));

      expect(provider.resolveBooleanEvaluation('flagKey', false).value).toEqual(true);
    });

    it('does not close a client it does not own', async () => {
      const provider = LaunchDarklyClientProvider.fromClient(client as unknown as LdClient);
      await provider.initialize();

      await provider.onClose();

      expect(client.close).not.toBeCalled();
    });

    it('subscribes to flag changes when streaming is enabled', async () => {
      const provider = LaunchDarklyClientProvider.fromClient(client as unknown as LdClient, { streaming: true });
      await provider.initialize();

      expect(client.on).toBeCalledWith('change', expect.any(Function));
    });
  });

  describe('client access before initialization', () => {
    it('throws when a flag is evaluated before initialize', () => {
      const provider = new LaunchDarklyClientProvider('envKey');

      expect(() => provider.resolveBooleanEvaluation('flagKey', false)).toThrow('Provider is not initialized');
    });
  });
});
