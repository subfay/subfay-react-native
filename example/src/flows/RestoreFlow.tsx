import React from 'react';
import { Subfay } from '@subfay/react-native';

import { useLog, type LogEntry } from '../log';
import { receiptFor, storePurchases } from '../store';
import { Button, Section } from '../ui';

type Log = (kind: LogEntry['kind'], text: string, data?: unknown) => void;

/**
 * Restore: send every purchase the store knows for this account to Subfay.
 * Also how users coming from RevenueCat or StoreKit 1 keep what they bought:
 * StoreKit 2 sees those purchases with the same transaction ids.
 */
export async function restoreAll(log: Log): Promise<void> {
  log('call', '→ store: getAvailablePurchases');
  const purchases = await storePurchases();
  log('ok', `✓ store: ${purchases.length} purchase(s)`, purchases.map((p) => p.productId));

  for (const purchase of purchases) {
    const receipt = receiptFor(purchase);
    try {
      const result = await Subfay.validatePurchase(receipt);
      log(result.isValid ? 'ok' : 'error', `${result.isValid ? '✓' : '✗'} ${purchase.productId}`, result);
    } catch (error) {
      log('error', `✗ ${purchase.productId}`, error);
    }
  }
  log('info', 'Entitlements now', await Subfay.syncEntitlements());
}

export function RestoreFlow() {
  const { log } = useLog();
  return (
    <Section
      title="Restore purchases"
      hint="Apple requires a Restore button when you sell non-consumables or subscriptions. Identify the user first."
    >
      <Button title="Restore" onPress={() => restoreAll(log).catch((e) => log('error', '✗ restore', e))} />
    </Section>
  );
}
