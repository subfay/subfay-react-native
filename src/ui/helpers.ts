// Pure rules from the paywall config contract (in_app: sdks/PAYWALL_CONFIG_V1.md).
// Kept free of react-native so they can be unit-tested and reused as-is by the
// other SDKs' ports.

import type { CurrentOffering, OfferingPlan } from '@subfay/sdk';

import type { PaywallConfig } from './types';

/** Store product id → localized price label from the store, e.g. "₺49,99/ay". */
export type PaywallPrices = Record<string, string | null | undefined>;

export interface LegalLink {
  label: string;
  url: string;
}

/** Parses the offering's paywall JSON; null when absent, broken or a newer version. */
export function parseConfig(offering: CurrentOffering | null | undefined): PaywallConfig | null {
  const raw = offering?.paywall?.config;
  if (!raw) return null;
  try {
    const config = JSON.parse(raw) as PaywallConfig;
    if (!config || typeof config !== 'object') return null;
    // A version this SDK does not know: let the app show its own UI.
    if (typeof config.version === 'number' && config.version > 1) return null;
    return config;
  } catch {
    return null;
  }
}

export function isSubscriptionPlan(plan: OfferingPlan): boolean {
  return plan.products.some((p) => p.type?.toLowerCase() === 'subscription');
}

/** The localized store price of the plan's first product the store returned. */
export function priceForPlan(plan: OfferingPlan, prices: PaywallPrices | undefined): string | null {
  if (!prices) return null;
  for (const product of plan.products) {
    const label = prices[product.storeProductId];
    if (typeof label === 'string' && label.trim() !== '') return label;
  }
  return null;
}

/** A subscription can only be bought once its price is on screen. */
export function canPurchase(plan: OfferingPlan, prices: PaywallPrices | undefined): boolean {
  return !isSubscriptionPlan(plan) || priceForPlan(plan, prices) !== null;
}

function isWebUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  return /^https?:\/\/[^\s]+$/i.test(value.trim());
}

/** Terms and privacy links, drawn whenever set (independent of showFooter). */
export function legalLinks(config: PaywallConfig): LegalLink[] {
  const footer = config.content?.footer;
  const links: LegalLink[] = [];
  if (isWebUrl(footer?.termsUrl)) links.push({ label: 'Terms of Use', url: footer!.termsUrl!.trim() });
  if (isWebUrl(footer?.privacyUrl)) links.push({ label: 'Privacy Policy', url: footer!.privacyUrl!.trim() });
  return links;
}

/** Problems a developer should fix before shipping; empty when none. */
export function configWarnings(
  config: PaywallConfig,
  plans: OfferingPlan[],
  prices: PaywallPrices | undefined
): string[] {
  const warnings: string[] = [];
  const subscriptions = plans.filter(isSubscriptionPlan);
  if (subscriptions.length === 0) return warnings;

  if (legalLinks(config).length < 2) {
    warnings.push(
      'This paywall sells a subscription but is missing a Terms or Privacy URL. Add both in the Subfay dashboard; Apple and Google require them.'
    );
  }
  const unpriced = subscriptions.filter((p) => priceForPlan(p, prices) === null);
  if (unpriced.length > 0) {
    warnings.push(
      `No store price for ${unpriced.map((p) => p.identifier).join(', ')}. Pass the store's localized prices to <Paywall prices={...}>; these plans cannot be bought until then.`
    );
  }
  return warnings;
}
