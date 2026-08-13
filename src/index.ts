/**
 * Subfay React Native SDK
 *
 * Entitlements, customers and consumable balances for React Native apps.
 * Pure JavaScript — no native module, no pod install, ships over OTA.
 *
 * @example
 * ```typescript
 * import { Subfay, useHasEntitlement } from '@subfay/react-native';
 *
 * // Once, at startup — publishable key only
 * await Subfay.configure('pk_live_xxxxx', 'production');
 *
 * // When the user signs in
 * await Subfay.identify('user_12345');
 *
 * // In a component
 * function PremiumBadge() {
 *   const { isActive, loading } = useHasEntitlement('premium');
 *   if (loading) return null;
 *   return isActive ? <Badge /> : null;
 * }
 * ```
 *
 * Purchases are not handled here. Run the store transaction with
 * expo-in-app-purchases or react-native-iap, send the receipt to your server,
 * and validate it there with your secret key via POST /iap/validate. Subfay
 * then reports the resulting entitlement through this SDK.
 */

export { Subfay } from './instance';
export { SubfaySDK } from './sdk';
export type {
  SubfayEnvironment,
  SubfayOptions,
  CustomerIdentity,
} from './sdk';

// Hooks
export {
  useEntitlements,
  useHasEntitlement,
  useCustomer,
  useBalances,
} from './hooks';

// Storage
export { MemoryStorage, detectStorage } from './storage';
export type { SubfayStorage } from './storage';

// Errors raised by this layer
export {
  SubfayError,
  SubfayConfigurationError,
  SubfayNotConfiguredError,
  SubfayNotIdentifiedError,
} from './errors';

// Errors and types from the core client, re-exported so callers import from
// one place rather than depending on the transitive package directly. The core
// base error is intentionally not re-exported — this layer exposes its own
// SubfayError (above); catch the specific core errors below by name.
export {
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ValidationError,
  InsufficientBalanceError,
  ConflictError,
  RateLimitError,
  NetworkError,
  TimeoutError,
} from '@subfay/sdk';

export type {
  Customer,
  IdentifyCustomerResponse,
  Entitlement,
  CustomerEntitlements,
  ConsumableBalance,
  BalanceTransaction,
  CurrentOffering,
  CurrentPlanInfo,
  OfferingPlan,
  OfferingPlanProduct,
  PaywallInfo,
} from '@subfay/sdk';

export const VERSION = '1.0.0';
