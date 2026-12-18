import React, { useState } from 'react';
import { Modal, View } from 'react-native';
import { Subfay, type CurrentOffering } from '@subfay/react-native';
import { Paywall } from '@subfay/react-native/ui';

import { useLog } from '../log';
import { purchasePlan } from '../purchase';
import { loadPrices } from '../store';
import { Button, Row, Section } from '../ui';
import { restoreAll } from './RestoreFlow';

/**
 * Offerings and the dashboard paywall. The paywall's design, plans and texts
 * come from the Subfay dashboard; the prices come from the store.
 */
export function PaywallFlow() {
  const { run, log } = useLog();
  const [offering, setOffering] = useState<CurrentOffering | null>();
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);

  const load = async () => {
    const result = await run('Subfay.getCurrentOffering', () => Subfay.getCurrentOffering());
    setOffering(result ?? null);
    const ids = (result?.plans ?? []).flatMap((p) => p.products.map((x) => x.storeProductId));
    const storePrices = await run('store: fetchProducts (prices)', () => loadPrices(ids));
    setPrices(storePrices ?? {});
  };

  return (
    <>
      <Section title="Current offering" hint="Mark an offering as current in the dashboard. null means none is current.">
        <Button title="getCurrentOffering()" onPress={load} />
        {offering === null ? <Row label="Offering" value="none (show your own UI)" /> : null}
        {offering?.plans.map((plan) => (
          <Row
            key={plan.identifier}
            label={plan.displayName}
            value={plan.products.map((p) => `${p.storeProductId} ${prices[p.storeProductId] ?? '(no store price)'}`).join('\n')}
          />
        ))}
        {offering?.currentPlan ? <Row label="User's plan" value={offering.currentPlan.identifier} /> : null}
      </Section>
      <Section
        title="Dashboard paywall"
        hint="<Paywall> draws the design from the dashboard. A subscription without a store price cannot be bought."
      >
        <Button title="Open <Paywall>" onPress={() => setOpen(true)} disabled={!offering} />
      </Section>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, paddingTop: 48 }}>
          <Paywall
            offering={offering ?? null}
            prices={prices}
            onPurchase={async (plan) => {
              if (await purchasePlan(plan, log).catch((e) => (log('error', '✗ purchase', e), false))) setOpen(false);
            }}
            onRestore={() => restoreAll(log)}
            onClose={() => setOpen(false)}
          />
        </View>
      </Modal>
    </>
  );
}
