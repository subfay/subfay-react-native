import { SubfaySDK } from './sdk';

/**
 * The shared instance.
 *
 * A singleton rather than a React context: entitlements are per-app state, not
 * per-subtree, and this lets non-component code — a navigation guard, an API
 * interceptor — ask the same question the hooks do without threading a provider
 * through. The hooks subscribe to this instance.
 */
export const Subfay = new SubfaySDK();
