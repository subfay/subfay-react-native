import { describe, expect, it } from 'vitest';
import type { CurrentOffering, OfferingPlan } from '@subfay/sdk';

import { canPurchase, configWarnings, legalLinks, parseConfig, priceForPlan } from '../ui/helpers';
import type { PaywallConfig } from '../ui/types';

const plan = (identifier: string, type: string, ids: string[]): OfferingPlan => ({
  identifier,
  displayName: identifier,
  planType: 'Monthly',
  grade: 1,
  position: 0,
  products: ids.map((storeProductId) => ({ storeProductId, name: storeProductId, type })),
});

const config = (footer: PaywallConfig['content']['footer']): PaywallConfig => ({
  version: 1,
  template: 'comparison',
  theme: {
    primaryColor: '#000',
    backgroundColor: '#fff',
    textColor: '#000',
    mutedTextColor: '#666',
    cornerRadius: 12,
    font: 'system',
  },
  content: {
    title: 'Pro',
    subtitle: '',
    features: [],
    ctaLabel: 'Continue',
    showRestore: true,
    showCloseButton: true,
    showFooter: false,
    showPlanStatus: true,
    footer,
  },
  planOverrides: {},
});

const offering = (raw: string | null): CurrentOffering => ({ plans: [], paywall: { template: 'comparison', config: raw } });

describe('priceForPlan', () => {
  it('uses the first product the store priced', () => {
    const p = plan('pro', 'subscription', ['ios.pro', 'android.pro']);
    expect(priceForPlan(p, { 'android.pro': '₺49,99' })).toBe('₺49,99');
    expect(priceForPlan(p, { 'ios.pro': '$4.99', 'android.pro': '₺49,99' })).toBe('$4.99');
  });

  it('is null without prices or with blank labels', () => {
    const p = plan('pro', 'subscription', ['ios.pro']);
    expect(priceForPlan(p, undefined)).toBeNull();
    expect(priceForPlan(p, { 'ios.pro': '  ' })).toBeNull();
  });
});

describe('canPurchase', () => {
  it('blocks a subscription until its price is known', () => {
    const p = plan('pro', 'subscription', ['ios.pro']);
    expect(canPurchase(p, undefined)).toBe(false);
    expect(canPurchase(p, { 'ios.pro': '$4.99' })).toBe(true);
  });

  it('does not block consumables', () => {
    expect(canPurchase(plan('coins', 'consumable', ['ios.coins']), undefined)).toBe(true);
  });
});

describe('legalLinks', () => {
  it('returns both links whatever showFooter says', () => {
    const links = legalLinks(config({ termsUrl: 'https://x.com/terms', privacyUrl: 'https://x.com/privacy' }));
    expect(links.map((l) => l.label)).toEqual(['Terms of Use', 'Privacy Policy']);
  });

  it('drops anything that is not a web address', () => {
    expect(legalLinks(config({ termsUrl: 'javascript:alert(1)', privacyUrl: 'x.com/privacy' }))).toEqual([]);
  });
});

describe('parseConfig', () => {
  it('falls back on broken JSON and newer versions', () => {
    expect(parseConfig(offering('{not json'))).toBeNull();
    expect(parseConfig(offering(JSON.stringify({ ...config({}), version: 2 })))).toBeNull();
    expect(parseConfig(offering(JSON.stringify(config({}))))?.template).toBe('comparison');
  });
});

describe('configWarnings', () => {
  it('flags a subscription paywall without links or prices', () => {
    const warnings = configWarnings(config({}), [plan('pro', 'subscription', ['ios.pro'])], undefined);
    expect(warnings).toHaveLength(2);
  });

  it('is quiet when everything is in place', () => {
    const warnings = configWarnings(
      config({ termsUrl: 'https://x.com/t', privacyUrl: 'https://x.com/p' }),
      [plan('pro', 'subscription', ['ios.pro'])],
      { 'ios.pro': '$4.99' }
    );
    expect(warnings).toEqual([]);
  });
});
