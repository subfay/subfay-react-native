import React, { useState } from 'react';
import { Subfay, type OfferingPlan } from '@subfay/react-native';

import { useLog } from '../log';
import { purchaseProduct } from '../purchase';
import { loadPrices } from '../store';
import { Button, Row, Section } from '../ui';

/**
 * A purchase without the paywall: list the products of the current offering
 * with their store prices, buy one, let Subfay validate it on the server.
 */
export function PurchaseFlow() {
  const { run, log } = useLog();
  const [plans, setPlans] = useState<OfferingPlan[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});

  const load = async () => {
    const offering = await run('Subfay.getCurrentOffering', () => Subfay.getCurrentOffering());
    const list = offering?.plans ?? [];
    setPlans(list);
    const ids = list.flatMap((p) => p.products.map((x) => x.storeProductId));
    setPrices((await run('store: fetchProducts', () => loadPrices(ids))) ?? {});
  };

  return (
    <>
      <Section
        title="1. Load products"
        hint="Products come from the current offering; prices from the App Store / Play Store. Use a Sandbox tester or a Play license tester: no real money."
      >
        <Button title="Load offering + store prices" onPress={load} />
      </Section>
      {plans.map((plan) =>
        plan.products.map((product) => (
          <Section key={`${plan.identifier}:${product.storeProductId}`} title={`2. Buy: ${plan.displayName}`}>
            <Row label="Store product" value={product.storeProductId} />
            <Row label="Type" value={product.type} />
            <Row label="Price" value={prices[product.storeProductId] ?? 'not returned by the store'} />
            <Button
              title="Buy → validate → finish"
              disabled={!prices[product.storeProductId]}
              onPress={() => purchaseProduct(product, log).catch((e) => log('error', '✗ purchase', e))}
            />
          </Section>
        ))
      )}
    </>
  );
}
