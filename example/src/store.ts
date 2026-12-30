/**
 * The store side of a purchase, done with expo-iap. Subfay does not run the
 * store transaction: the app buys with StoreKit / Play Billing, then hands the
 * result to Subfay, which checks it with Apple or Google on the server.
 *
 * Any IAP library works; only `receiptFor()` needs to match what Subfay expects.
 */
import { Platform } from 'react-native';
import {
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  type Purchase,
} from 'expo-iap';
import type { OfferingPlanProduct } from '@subfay/react-native';

let connected: Promise<unknown> | null = null;

/** Opens the store connection once. */
export function connect(): Promise<unknown> {
  connected ??= initConnection().catch((error) => {
    connected = null;
    throw error;
  });
  return connected;
}

/** Localized prices from the store, keyed by store product id. */
export async function loadPrices(productIds: string[]): Promise<Record<string, string>> {
  await connect();
  if (productIds.length === 0) return {};
  const products = (await fetchProducts({ skus: productIds, type: 'all' })) ?? [];
  const prices: Record<string, string> = {};
  for (const product of products as Array<{ id: string; displayPrice: string }>) {
    prices[product.id] = product.displayPrice;
  }
  return prices;
}

export function isSubscription(product: OfferingPlanProduct): boolean {
  return product.type?.toLowerCase() === 'subscription';
}

/**
 * Starts the store purchase sheet and waits for the store's answer.
 *
 * `accountToken` is the Subfay customer id (a UUID). It goes into Apple's
 * `appAccountToken` and Google's `obfuscatedAccountId`, so the store's own
 * server notifications (renewals, refunds) reach the same customer.
 */
export async function buy(product: OfferingPlanProduct, accountToken: string | undefined): Promise<Purchase> {
  await connect();
  const sku = product.storeProductId;

  const result = new Promise<Purchase>((resolve, reject) => {
    const ok = purchaseUpdatedListener((purchase) => {
      if (purchase.productId !== sku) return;
      ok.remove();
      fail.remove();
      resolve(purchase);
    });
    const fail = purchaseErrorListener((error) => {
      ok.remove();
      fail.remove();
      reject(new Error(`${error.code}: ${error.message}`));
    });
  });

  const apple = { sku, ...(accountToken ? { appAccountToken: accountToken } : {}) };
  const google = { skus: [sku], ...(accountToken ? { obfuscatedAccountId: accountToken } : {}) };

  if (isSubscription(product)) {
    await requestPurchase({ type: 'subs', request: { apple, google } });
  } else {
    await requestPurchase({ type: 'in-app', request: { apple, google } });
  }
  return result;
}

/**
 * What Subfay needs to check the purchase with the store:
 * - iOS: the StoreKit 2 transaction id.
 * - Android: "packageName|productId|purchaseToken".
 */
export function receiptFor(purchase: Purchase):
  | { platform: 'ios'; transactionId: string }
  | { platform: 'android'; receiptData: string } {
  if (Platform.OS === 'ios') {
    const transactionId = 'transactionId' in purchase && purchase.transactionId ? purchase.transactionId : purchase.id;
    return { platform: 'ios', transactionId };
  }
  const packageName = 'packageNameAndroid' in purchase ? purchase.packageNameAndroid : null;
  if (!packageName || !purchase.purchaseToken) {
    throw new Error('The Play purchase has no package name or purchase token.');
  }
  return { platform: 'android', receiptData: `${packageName}|${purchase.productId}|${purchase.purchaseToken}` };
}

/**
 * Finishes (iOS) or acknowledges/consumes (Android) the transaction. Call it
 * only after Subfay said the purchase is valid: an unfinished transaction is
 * delivered again on the next launch, so nothing is lost if validation failed.
 */
export async function finish(purchase: Purchase, isConsumable: boolean): Promise<void> {
  await finishTransaction({ purchase, isConsumable });
}

/** Everything the store returns for this device's account. */
export async function storePurchases(): Promise<Purchase[]> {
  await connect();
  return (await getAvailablePurchases({ onlyIncludeActiveItemsIOS: true })) ?? [];
}
