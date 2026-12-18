import { Subfay, type OfferingPlan, type OfferingPlanProduct } from '@subfay/react-native';

import type { LogEntry } from './log';
import { buy, finish, isSubscription, receiptFor } from './store';

type Log = (kind: LogEntry['kind'], text: string, data?: unknown) => void;

/**
 * The whole purchase, step by step:
 * 1. the store sheet (expo-iap),
 * 2. Subfay checks it with Apple/Google on the server and grants the entitlement,
 * 3. only then the transaction is finished.
 *
 * The app never decides access itself: it reads the answer from Subfay.
 */
export async function purchaseProduct(product: OfferingPlanProduct, log: Log): Promise<boolean> {
  const customer = await Subfay.getCurrentCustomer();
  if (!customer) {
    log('error', 'Identify a user first (Identify screen).');
    return false;
  }

  log('call', `→ store: buy ${product.storeProductId}`);
  const purchase = await buy(product, customer.customerId);
  log('ok', '✓ store: purchase returned', { id: purchase.id, productId: purchase.productId });

  const receipt = receiptFor(purchase);
  log('call', '→ Subfay.validatePurchase', receipt);
  const result = await Subfay.validatePurchase(receipt);
  log(result.isValid ? 'ok' : 'error', result.isValid ? '✓ valid' : '✗ rejected', result);

  if (!result.isValid) {
    log('info', 'Transaction left unfinished: the store delivers it again on next launch.');
    return false;
  }

  await finish(purchase, !isSubscription(product) && product.type?.toLowerCase() === 'consumable');
  log('ok', '✓ store: transaction finished');
  log('info', 'Entitlements now', await Subfay.getEntitlements());
  return true;
}

export async function purchasePlan(plan: OfferingPlan, log: Log): Promise<boolean> {
  const product = plan.products[0];
  if (!product) {
    log('error', `Plan ${plan.identifier} has no store product.`);
    return false;
  }
  return purchaseProduct(product, log);
}
