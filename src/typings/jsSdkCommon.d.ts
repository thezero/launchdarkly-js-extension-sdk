import 'launchdarkly-js-sdk-common';

declare module 'launchdarkly-js-sdk-common' {
  export function initialize(
    env: string,
    context: LDContext,
    options: LDOptionsBase | undefined,
    platform: unknown,
    extraOptions: unknown
  ): { client: LDClientBase; start: () => void };
}
