import type { LdLogger } from '../types';
import { translateContext } from './translateContext';

describe('translateContext', () => {
  const logger: LdLogger = {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('defaults the kind to user and uses the targeting key as the key', () => {
    expect(translateContext(logger, { targetingKey: 'userKey' })).toEqual({
      kind: 'user',
      key: 'userKey',
    });
  });

  it('accepts key as an alias of targetingKey', () => {
    expect(translateContext(logger, { key: 'userKey' })).toEqual({
      kind: 'user',
      key: 'userKey',
    });
    expect(logger.warn).not.toBeCalled();
  });

  it('prefers targetingKey and warns when both are present', () => {
    expect(translateContext(logger, { targetingKey: 'targetingKeyValue', key: 'keyValue' })).toEqual({
      kind: 'user',
      key: 'targetingKeyValue',
    });
    expect(logger.warn).toBeCalledWith(expect.stringContaining("'key' attribute will be discarded"));
  });

  it('logs an error when neither targetingKey nor key is present', () => {
    expect(translateContext(logger, { name: 'noKey' })).toEqual({
      kind: 'user',
      key: undefined,
      name: 'noKey',
    });
    expect(logger.error).toBeCalledWith(expect.stringContaining("must contain either a 'targetingKey' or a 'key'"));
  });

  it('uses an explicitly specified kind', () => {
    expect(translateContext(logger, { kind: 'organization', targetingKey: 'orgKey' })).toEqual({
      kind: 'organization',
      key: 'orgKey',
    });
  });

  // Upstream quirk kept for parity: the warning is emitted, but the attribute spread still copies the
  // non-string kind over the 'user' default.
  it('warns when the kind is not a string', () => {
    expect(translateContext(logger, { kind: 3, targetingKey: 'userKey' })).toEqual({
      kind: 3,
      key: 'userKey',
    });
    expect(logger.warn).toBeCalledWith("Specified 'kind' of context was not a string.");
  });

  it('maps privateAttributes onto _meta', () => {
    expect(
      translateContext(logger, { targetingKey: 'userKey', email: 'user@example.com', privateAttributes: ['email'] })
    ).toEqual({
      kind: 'user',
      key: 'userKey',
      email: 'user@example.com',
      _meta: { privateAttributes: ['email'] },
    });
  });

  it.each`
    attribute      | value    | expected
    ${'name'}      | ${'Ada'} | ${'Ada'}
    ${'anonymous'} | ${true}  | ${true}
  `('keeps the built in $attribute attribute when the type matches', ({ attribute, value, expected }) => {
    expect(translateContext(logger, { targetingKey: 'userKey', [attribute]: value })).toEqual({
      kind: 'user',
      key: 'userKey',
      [attribute]: expected,
    });
    expect(logger.error).not.toBeCalled();
  });

  it.each`
    attribute      | value
    ${'name'}      | ${42}
    ${'anonymous'} | ${'yes'}
  `('discards the built in $attribute attribute when the type does not match', ({ attribute, value }) => {
    expect(translateContext(logger, { targetingKey: 'userKey', [attribute]: value })).toEqual({
      kind: 'user',
      key: 'userKey',
    });
    expect(logger.error).toBeCalledWith(expect.stringContaining(`The attribute '${attribute}' must be of type`));
  });

  it('converts dates to ISO strings', () => {
    expect(translateContext(logger, { targetingKey: 'userKey', createdAt: new Date('2026-08-05T12:00:00.000Z') })).toEqual(
      {
        kind: 'user',
        key: 'userKey',
        createdAt: '2026-08-05T12:00:00.000Z',
      }
    );
  });

  it('copies nested objects recursively and passes arrays through', () => {
    expect(
      translateContext(logger, {
        targetingKey: 'userKey',
        address: { street: { line1: 'abc' } },
        roles: ['admin', 'user'],
      })
    ).toEqual({
      kind: 'user',
      key: 'userKey',
      address: { street: { line1: 'abc' } },
      roles: ['admin', 'user'],
    });
  });

  it('drops cyclic parts of the context and logs an error', () => {
    const cyclic: Record<string, unknown> = { name: 'cycle' };
    cyclic.self = cyclic;

    expect(translateContext(logger, { targetingKey: 'userKey', nested: cyclic as never })).toEqual({
      kind: 'user',
      key: 'userKey',
      nested: { name: 'cycle' },
    });
    expect(logger.error).toBeCalledWith(expect.stringContaining('Detected a cycle within the evaluation context.'));
  });

  it('translates a multi kind context', () => {
    expect(
      translateContext(logger, {
        kind: 'multi',
        user: { targetingKey: 'userKey', name: 'Ada' },
        organization: { key: 'orgKey', privateAttributes: ['plan'], plan: 'enterprise' },
      })
    ).toEqual({
      kind: 'multi',
      user: { key: 'userKey', name: 'Ada' },
      organization: { key: 'orgKey', plan: 'enterprise', _meta: { privateAttributes: ['plan'] } },
    });
  });

  it('logs an error for non structure attributes in a multi kind context', () => {
    expect(
      translateContext(logger, {
        kind: 'multi',
        user: { targetingKey: 'userKey' },
        stray: 'notAStructure',
      })
    ).toEqual({
      kind: 'multi',
      user: { key: 'userKey' },
    });
    expect(logger.error).toBeCalledWith('Top level attributes in a multi-kind context should be Structure types.');
  });
});
