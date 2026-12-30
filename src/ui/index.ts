/**
 * Subfay paywall UI — React Native only.
 *
 * Imported from a subpath (`@subfay/react-native/ui`) so the core SDK stays a
 * pure-JS, native-module-free package. This entry pulls in `react-native`.
 *
 * @example
 * ```tsx
 * import { Paywall } from '@subfay/react-native/ui';
 *
 * const products = await fetchProducts({ skus, type: 'subs' });   // expo-iap
 * const prices = Object.fromEntries(products.map((p) => [p.id, p.displayPrice]));
 *
 * <Paywall
 *   prices={prices}
 *   onPurchase={async (plan) => {
 *     const productId = plan.products[0]?.storeProductId;
 *     const result = await requestPurchase(productId);        // expo-iap
 *     await Subfay.validatePurchase({ platform: 'ios', transactionId: result.transactionId });
 *   }}
 *   onClose={() => navigation.goBack()}
 * />
 * ```
 */

export { Paywall } from './Paywall';
export type { PaywallProps } from './Paywall';
export type { PaywallPrices, LegalLink } from './helpers';
export { priceForPlan, canPurchase, legalLinks } from './helpers';
export type {
  PaywallConfig,
  PaywallTemplate,
  PaywallTheme,
  PaywallContent,
  PaywallFeature,
  PaywallFooter,
  PaywallPlanOverride,
} from './types';
