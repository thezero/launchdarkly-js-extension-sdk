import { ErrorCode } from '@openfeature/web-sdk';

import type { LdEvaluationDetail } from '../types';
import { translateResult } from './translateResult';

describe('translateResult', () => {
  it('translates a successful evaluation', () => {
    const detail: LdEvaluationDetail = {
      value: 'flagValue',
      variationIndex: 2,
      reason: { kind: 'RULE_MATCH', ruleIndex: 1, ruleId: 'ruleId' },
    };

    expect(translateResult(detail)).toEqual({
      value: 'flagValue',
      variant: '2',
      reason: 'RULE_MATCH',
    });
  });

  it('leaves the variant undefined when there is no variation index', () => {
    expect(translateResult({ value: false, reason: { kind: 'OFF' } })).toEqual({
      value: false,
      variant: undefined,
      reason: 'OFF',
    });
  });

  it('stringifies variation index zero', () => {
    expect(translateResult({ value: true, variationIndex: 0, reason: { kind: 'FALLTHROUGH' } }).variant).toEqual('0');
  });

  it('handles a missing reason', () => {
    expect(translateResult({ value: 1 })).toEqual({
      value: 1,
      variant: undefined,
      reason: undefined,
    });
  });

  it.each`
    kind                     | expected
    ${'OFF'}                 | ${'OFF'}
    ${'FALLTHROUGH'}         | ${'FALLTHROUGH'}
    ${'TARGET_MATCH'}        | ${'TARGET_MATCH'}
    ${'PREREQUISITE_FAILED'} | ${'PREREQUISITE_FAILED'}
  `('passes the $kind reason through without an error code', ({ kind, expected }) => {
    const resolution = translateResult({ value: 'x', reason: { kind } });

    expect(resolution.reason).toEqual(expected);
    expect(resolution.errorCode).toBeUndefined();
  });

  it.each`
    errorKind              | expected
    ${'CLIENT_NOT_READY'}  | ${ErrorCode.PROVIDER_NOT_READY}
    ${'MALFORMED_FLAG'}    | ${ErrorCode.PARSE_ERROR}
    ${'FLAG_NOT_FOUND'}    | ${ErrorCode.FLAG_NOT_FOUND}
    ${'USER_NOT_SPECIFIED'}| ${ErrorCode.TARGETING_KEY_MISSING}
    ${'WRONG_TYPE'}        | ${ErrorCode.GENERAL}
    ${'EXCEPTION'}         | ${ErrorCode.GENERAL}
    ${undefined}           | ${ErrorCode.GENERAL}
  `('maps the $errorKind error kind to $expected', ({ errorKind, expected }) => {
    const resolution = translateResult({ value: 'default', reason: { kind: 'ERROR', errorKind } });

    expect(resolution.reason).toEqual('ERROR');
    expect(resolution.errorCode).toEqual(expected);
  });
});
