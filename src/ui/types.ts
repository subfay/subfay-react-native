// Paywall config schema (v1). Mirrors the dashboard builder's type
// (dashboard/src/components/paywall/types.ts). The API stores this JSON on the
// offering; the native renderer here parses and draws it.

export type PaywallTemplate = 'single' | 'comparison' | 'features';

export interface PaywallTheme {
  primaryColor: string;
  backgroundColor: string;
  textColor: string;
  mutedTextColor: string;
  cornerRadius: number;
  font: 'system' | 'rounded';
}

export interface PaywallFeature {
  icon: string;
  text: string;
}

export interface PaywallFooter {
  termsUrl?: string | null;
  privacyUrl?: string | null;
  disclaimer?: string | null;
}

export interface PaywallContent {
  title: string;
  subtitle: string;
  heroImageUrl?: string | null;
  logoUrl?: string | null;
  features: PaywallFeature[];
  ctaLabel: string;
  highlightPlanIdentifier?: string | null;
  showRestore: boolean;
  showCloseButton: boolean;
  showFooter: boolean;
  /** Mark the user's current plan and label others as Upgrade/Downgrade. */
  showPlanStatus: boolean;
  footer: PaywallFooter;
}

export interface PaywallPlanOverride {
  badge?: string;
  subtitle?: string;
}

export interface PaywallConfig {
  version: 1;
  template: PaywallTemplate;
  theme: PaywallTheme;
  content: PaywallContent;
  planOverrides: Record<string, PaywallPlanOverride>;
}
