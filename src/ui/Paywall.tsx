import React, { useEffect, useMemo, useState } from 'react';
import type { ComponentType } from 'react';
import type { CurrentOffering, OfferingPlan } from '@subfay/sdk';

import { Subfay } from '../instance';
import { canPurchase, configWarnings, legalLinks, parseConfig, priceForPlan } from './helpers';
import type { PaywallPrices } from './helpers';

// react-native is a runtime peer dependency. Loading it via require (rather than
// a static import) keeps it out of the type graph, so this package builds and
// type-checks without react-native's types installed — the same approach sdk.ts
// uses for AppState, and what keeps the core SDK native-module-free.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const RN = require('react-native') as {
  View: ComponentType<any>;
  Text: ComponentType<any>;
  Pressable: ComponentType<any>;
  Image: ComponentType<any>;
  ScrollView: ComponentType<any>;
  ActivityIndicator: ComponentType<any>;
  Linking: { openURL: (url: string) => Promise<unknown> };
};
const { View, Text, Pressable, Image, ScrollView, ActivityIndicator, Linking } = RN;

declare const __DEV__: boolean | undefined;

export interface PaywallProps {
  /**
   * Runs the actual store purchase for the chosen plan. The SDK is purchase-
   * agnostic (no native module), so wire this to expo-iap / react-native-iap
   * and then Subfay.validatePurchase(...) on success. May be async; the CTA
   * shows a spinner until it resolves.
   */
  onPurchase: (plan: OfferingPlan) => void | Promise<void>;
  /** Called when the user taps "Restore purchases". */
  onRestore?: () => void | Promise<void>;
  /** Called when the user taps the close button. */
  onClose?: () => void;
  /** Skip the network fetch by passing an already-loaded offering. */
  offering?: CurrentOffering | null;
  /** Shown while the offering loads. Defaults to a centered spinner. */
  loading?: React.ReactNode;
  /** Shown when there is no current offering or no paywall configured. */
  fallback?: React.ReactNode;
  /**
   * Localized store prices, keyed by store product id — what your IAP library
   * returns (e.g. expo-iap `displayPrice`, react-native-iap `localizedPrice`).
   * Each plan shows the price of its first product found here. A subscription
   * plan without a price cannot be bought, because the stores require the price
   * on the purchase screen.
   */
  prices?: PaywallPrices;
}

/**
 * Renders the dashboard-designed paywall natively. Fetches the current offering
 * itself unless one is passed in. Purchases are delegated to `onPurchase`.
 */
export function Paywall(props: PaywallProps): React.ReactElement | null {
  const { onPurchase, onRestore, onClose, loading, fallback, prices } = props;

  const [offering, setOffering] = useState<CurrentOffering | null | undefined>(
    props.offering
  );
  const [fetching, setFetching] = useState(props.offering === undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    if (props.offering !== undefined) {
      setOffering(props.offering);
      setFetching(false);
      return;
    }
    setFetching(true);
    Subfay.getCurrentOffering()
      .then((o) => alive && setOffering(o))
      .catch(() => alive && setOffering(null))
      .finally(() => alive && setFetching(false));
    return () => {
      alive = false;
    };
  }, [props.offering]);

  const config = useMemo(() => parseConfig(offering), [offering]);
  const plans = offering?.plans ?? [];

  useEffect(() => {
    if (!config || typeof __DEV__ === 'undefined' || !__DEV__) return;
    for (const warning of configWarnings(config, plans, prices)) {
      console.warn(`[Subfay Paywall] ${warning}`);
    }
  }, [config, plans, prices]);
  const currentId = offering?.currentPlan?.identifier ?? null;
  const currentGrade = offering?.currentPlan?.grade ?? null;

  // Default selection: the highlighted plan, but never the user's current one.
  const initialSelected = useMemo(() => {
    const selectable = plans.filter((p) => p.identifier !== currentId);
    const hi = config?.content.highlightPlanIdentifier;
    if (hi && selectable.some((p) => p.identifier === hi)) return hi;
    return selectable[0]?.identifier ?? plans[0]?.identifier ?? null;
  }, [config, plans, currentId]);

  const [selected, setSelected] = useState<string | null>(initialSelected);
  useEffect(() => setSelected(initialSelected), [initialSelected]);

  if (fetching) {
    return (
      <>{loading ?? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator />
        </View>
      )}</>
    );
  }

  // No paywall designed for this offering — the app should render its own UI.
  if (!config) {
    return <>{fallback ?? null}</>;
  }

  const { theme, content, template, planOverrides } = config;
  const radius = theme.cornerRadius;
  const selectedPlan = plans.find((p) => p.identifier === selected) ?? plans.find((p) => p.identifier !== currentId) ?? plans[0];

  const statusEnabled = content.showPlanStatus !== false && !!currentId && currentGrade != null;
  type Status = 'current' | 'upgrade' | 'downgrade' | null;
  const statusFor = (p: OfferingPlan): Status => {
    if (!statusEnabled || currentGrade == null) return null;
    if (p.identifier === currentId) return 'current';
    if (p.grade > currentGrade) return 'upgrade';
    if (p.grade < currentGrade) return 'downgrade';
    return null;
  };

  const badgeFor = (p: OfferingPlan) => planOverrides[p.identifier]?.badge || p.promoBadge || null;
  const subFor = (p: OfferingPlan) => planOverrides[p.identifier]?.subtitle || p.promoDescription || null;

  const selectedStatus = selectedPlan ? statusFor(selectedPlan) : null;
  const ctaLabel =
    selectedStatus === 'upgrade' ? 'Upgrade' : selectedStatus === 'downgrade' ? 'Downgrade' : content.ctaLabel || 'Continue';

  const purchasable = !!selectedPlan && canPurchase(selectedPlan, prices);

  const handleCta = async () => {
    if (!selectedPlan || busy || !purchasable) return;
    try {
      setBusy(true);
      await onPurchase(selectedPlan);
    } finally {
      setBusy(false);
    }
  };

  const statusChip = (status: Status) => {
    if (!status) return null;
    const map = {
      current: { label: 'Current plan', bg: theme.mutedTextColor },
      upgrade: { label: 'Upgrade ↑', bg: theme.primaryColor },
      downgrade: { label: 'Downgrade ↓', bg: theme.mutedTextColor },
    } as const;
    const m = map[status];
    return (
      <View style={{ backgroundColor: m.bg, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 }}>
        <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>{m.label}</Text>
      </View>
    );
  };

  const PlanCard = ({ plan, big, selectable }: { plan: OfferingPlan; big?: boolean; selectable?: boolean }) => {
    const status = statusFor(plan);
    const isCurrent = status === 'current';
    const canSelect = !!selectable && !isCurrent;
    const isSel = selected === plan.identifier && !isCurrent;
    const badge = badgeFor(plan);
    const sub = subFor(plan);
    const price = priceForPlan(plan, prices);
    return (
      <Pressable
        onPress={() => canSelect && setSelected(plan.identifier)}
        style={{
          borderWidth: 2,
          borderColor: isSel ? theme.primaryColor : '#e2e8f0',
          borderRadius: radius,
          padding: big ? 18 : 14,
          backgroundColor: isSel ? theme.primaryColor + '14' : 'transparent',
          opacity: isCurrent ? 0.6 : 1,
        }}
      >
        {badge ? (
          <View
            style={{
              position: 'absolute',
              top: -10,
              right: 14,
              backgroundColor: theme.primaryColor,
              borderRadius: 999,
              paddingHorizontal: 8,
              paddingVertical: 3,
            }}
          >
            <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>{badge}</Text>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, flexWrap: 'wrap' }}>
            <Text style={{ color: theme.textColor, fontWeight: '700', fontSize: big ? 18 : 15 }}>
              {plan.displayName}
            </Text>
            {statusChip(status)}
          </View>
          {canSelect ? (
            <View
              style={{
                width: 18,
                height: 18,
                borderRadius: 999,
                borderWidth: 2,
                borderColor: isSel ? theme.primaryColor : '#cbd5e1',
                backgroundColor: isSel ? theme.primaryColor : 'transparent',
              }}
            />
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 2, alignItems: 'baseline' }}>
          {price ? (
            <Text style={{ color: theme.textColor, fontWeight: '700', fontSize: big ? 16 : 14 }}>{price}</Text>
          ) : null}
          <Text style={{ color: theme.mutedTextColor, fontSize: 12 }}>{plan.planType}</Text>
          {plan.originalDisplayPrice ? (
            <Text style={{ color: theme.mutedTextColor, fontSize: 12, textDecorationLine: 'line-through' }}>
              {plan.originalDisplayPrice}
            </Text>
          ) : null}
        </View>
        {sub ? <Text style={{ color: theme.mutedTextColor, fontSize: 12, marginTop: 6 }}>{sub}</Text> : null}
      </Pressable>
    );
  };

  const Features = () => (
    <View style={{ gap: 10 }}>
      {content.features.map((f, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View
            style={{
              width: 20,
              height: 20,
              borderRadius: 999,
              backgroundColor: theme.primaryColor,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: '#fff', fontSize: 11 }}>✓</Text>
          </View>
          <Text style={{ color: theme.textColor, fontSize: 14, flex: 1 }}>{f.text}</Text>
        </View>
      ))}
    </View>
  );

  const highlightPlan = plans.find((p) => p.identifier === content.highlightPlanIdentifier) ?? plans[0];
  const links = legalLinks(config);

  return (
    <View style={{ flex: 1, backgroundColor: theme.backgroundColor }}>
      {content.showCloseButton ? (
        <Pressable onPress={onClose} style={{ paddingHorizontal: 18, paddingTop: 14 }}>
          <Text style={{ color: theme.mutedTextColor, fontSize: 24 }}>×</Text>
        </Pressable>
      ) : null}

      <ScrollView contentContainerStyle={{ padding: 18, gap: 16, flexGrow: 1 }}>
        {content.heroImageUrl ? (
          <Image source={{ uri: content.heroImageUrl }} style={{ width: '100%', height: 150, borderRadius: radius }} />
        ) : content.logoUrl ? (
          <Image source={{ uri: content.logoUrl }} style={{ width: 56, height: 56, borderRadius: 12 }} />
        ) : null}

        <View>
          <Text style={{ color: theme.textColor, fontSize: 24, fontWeight: '800' }}>{content.title}</Text>
          {content.subtitle ? (
            <Text style={{ color: theme.mutedTextColor, fontSize: 14, marginTop: 6 }}>{content.subtitle}</Text>
          ) : null}
        </View>

        {template === 'features' ? <Features /> : null}

        {plans.length === 0 ? (
          <Text style={{ color: theme.mutedTextColor, fontSize: 13, textAlign: 'center' }}>
            No plans available.
          </Text>
        ) : template === 'single' ? (
          <View style={{ gap: 16 }}>
            {highlightPlan ? <PlanCard plan={highlightPlan} big /> : null}
            {content.features.length > 0 ? <Features /> : null}
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {plans.map((p) => (
              <PlanCard key={p.identifier} plan={p} selectable />
            ))}
          </View>
        )}

        <View style={{ marginTop: 'auto', gap: 12 }}>
          <Pressable
            onPress={handleCta}
            disabled={busy || !purchasable}
            style={{
              backgroundColor: theme.primaryColor,
              borderRadius: radius,
              paddingVertical: 14,
              alignItems: 'center',
              opacity: busy || !purchasable ? 0.7 : 1,
            }}
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>{ctaLabel}</Text>
            )}
          </Pressable>

          {content.showRestore ? (
            <Pressable onPress={onRestore}>
              <Text style={{ color: theme.primaryColor, fontSize: 13, fontWeight: '600', textAlign: 'center' }}>
                Restore purchases
              </Text>
            </Pressable>
          ) : null}

          {content.showFooter !== false && content.footer?.disclaimer ? (
            <Text style={{ color: theme.mutedTextColor, fontSize: 11, textAlign: 'center' }}>
              {content.footer.disclaimer}
            </Text>
          ) : null}

          {links.length > 0 ? (
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
              {links.map((link) => (
                <Pressable key={link.url} accessibilityRole="link" onPress={() => void Linking.openURL(link.url)}>
                  <Text style={{ color: theme.mutedTextColor, fontSize: 11, textDecorationLine: 'underline' }}>
                    {link.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}
