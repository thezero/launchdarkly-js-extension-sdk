import type * as common from 'launchdarkly-js-sdk-common';

export type LdOptions = common.LDOptionsBase;

export type LdClient = common.LDClientBase;

export type LdContext = common.LDContext;

export type LdEvaluationDetail = common.LDEvaluationDetail;

export type LdFlagChangeset = common.LDFlagChangeset;

export type LdFlagSet = common.LDFlagSet;

export type LdLogger = common.LDLogger;

/**
 * @deprecated Use {@link LdContext} instead.
 */
export type LdUser = common.LDUser;
