# Subfay React Native SDK

Entitlements, customers and consumable balances for React Native apps.

Pure JavaScript. No native module, no `pod install`, no rebuild — it ships over
OTA like the rest of your bundle.

## Install

```bash
npm install @subfay/react-native
```

Optional, but recommended — without it the session lives in memory and the user
is re-identified on every cold start:

```bash
npm install @react-native-async-storage/async-storage
```

The SDK picks up AsyncStorage automatically when it is installed.

## Quick start

```typescript
import { Subfay, useHasEntitlement } from '@subfay/react-native';

// Once, at startup. Publishable key only — see "Which key" below.
await Subfay.configure('pk_live_xxxxx', 'production');

// When the user signs in
await Subfay.identify('user_12345');
```

```tsx
function PremiumScreen() {
  const { isActive, loading } = useHasEntitlement('premium');

  if (loading) return <Spinner />;
  return isActive ? <PremiumContent /> : <Paywall />;
}
```

## Which key

Subfay issues four keys per app. This SDK takes the **publishable** one:

| Key | Where |
|---|---|
| `pk_live_` / `pk_test_` | Here — it ships inside your app |
| `sk_live_` / `sk_test_` | Your server only |

`configure()` rejects an `sk_` key rather than letting it reach a device. It
also rejects a key whose environment does not match the one you passed, so a
sandbox key cannot quietly end up in a production build.

## Purchases

This SDK does not run store transactions. Take the purchase with
`expo-in-app-purchases` or `react-native-iap`, send the receipt to **your**
server, and validate it there:

```
app  ──purchase──▶  store
app  ──receipt───▶  your server  ──POST /iap/validate (sk_)──▶  Subfay
app  ◀──entitlement via this SDK──────────────────────────────────┘
```

The receipt is validated with your secret key, which is why that step belongs on
your server. Once Subfay records the entitlement, it shows up here.

### Name the user in the purchase

Pass `Subfay.getStoreAccountToken()` into every store purchase. Apple and Google
send it back in their own notifications, so Subfay knows whose purchase it is
even when the notification arrives before your app has validated it.

With `expo-iap` or `react-native-iap`:

```typescript
import { requestPurchase } from 'expo-iap'; // or 'react-native-iap'

const token = await Subfay.getStoreAccountToken(); // throws before identify()

await requestPurchase({
  type: 'subs', // 'in-app' for one-time products
  request: {
    apple: { sku, appAccountToken: token },
    google: {
      skus: [sku],
      obfuscatedAccountId: token,
      // subscriptions also need subscriptionOffers here
    },
  },
});
```

Older versions of these libraries use `ios` / `android` instead of `apple` /
`google`, and `obfuscatedAccountIdAndroid` instead of `obfuscatedAccountId`.
Check the types of the version you have installed.

### Validate, then finish

Register the purchase listener once at app start, not on the paywall screen, and
call `validatePurchase` **before** `finishTransaction`. The store delivers an
unfinished purchase again on the next launch, so one interrupted by a crash or a
lost connection is still validated. Once finished, it is not delivered again.

```typescript
import { Platform } from 'react-native';
import { finishTransaction, purchaseUpdatedListener } from 'expo-iap';

// At app start, after configure() and identify()
purchaseUpdatedListener(async (purchase) => {
  if (purchase.purchaseState !== 'purchased') return; // e.g. pending on Android

  const transactionId =
    Platform.OS === 'ios' ? purchase.transactionId : purchase.purchaseToken;
  if (!transactionId) return;

  try {
    const { isValid } = await Subfay.validatePurchase({
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      transactionId,
    });
    if (isValid) {
      await finishTransaction({ purchase, isConsumable: false });
    }
  } catch (error) {
    // Leave it unfinished: the store delivers it again on the next launch.
    console.warn('Purchase not validated yet', error);
  }
});
```

## Paywall

Design a paywall in the Subfay dashboard (Offerings → Design paywall) and render
it natively — no app update needed to change it. The UI lives in a subpath so the
core SDK stays pure-JS:

```tsx
import { Paywall } from '@subfay/react-native/ui';
import { Subfay } from '@subfay/react-native';

// Prices come from the store, keyed by store product id:
const products = await fetchProducts({ skus: ['pro_monthly', 'pro_yearly'], type: 'subs' }); // expo-iap
const prices = Object.fromEntries(products.map((p) => [p.id, p.displayPrice]));

<Paywall
  prices={prices}
  onPurchase={async (plan) => {
    // Start the store transaction with your IAP library. The purchase listener
    // from "Validate, then finish" validates and finishes it.
    const sku = plan.products[0]?.storeProductId;
    if (!sku) return;
    const token = await Subfay.getStoreAccountToken();
    await requestPurchase({
      type: 'subs',
      request: {
        apple: { sku, appAccountToken: token },
        google: { skus: [sku], obfuscatedAccountId: token },
      },
    });
  }}
  onRestore={() => restorePurchases()}
  onClose={() => navigation.goBack()}
/>
```

`Paywall` fetches the current offering itself (pass `offering` to skip the
fetch). Purchases stay in your hands — the SDK never runs a store transaction —
so `onPurchase` is where you call your IAP library. When the offering has no paywall configured, it
renders `fallback` (default: nothing) so you can show your own UI.

**Prices and legal links.** Each plan card shows the localized store price you
pass in `prices`. A subscription plan without a price cannot be bought, because
Apple and Google require the price on the purchase screen. The "Terms of Use"
and "Privacy Policy" links you set in the dashboard are always shown under the
button; the dashboard will not save a subscription paywall without them. In
development builds the paywall warns in the console when either is missing.

You can also read the offering data directly:

```typescript
const offering = await Subfay.getCurrentOffering(); // { plans, currentPlan, paywall } | null
```

## Offline

Entitlements are cached and survive a failed refresh. A user who paid and then
lost signal keeps their access; `isStale` tells you the values were not
confirmed this session.

```typescript
const { entitlements, isStale } = useEntitlements();
```

Balances are deliberately **not** cached — a stale coin count that lets someone
spend twice is worse than showing nothing.

## API

### `Subfay.configure(apiKey, environment?, options?)`

| Option | Default | |
|---|---|---|
| `baseUrl` | production API | Point at staging or a local server |
| `timeout` | `30000` | Request timeout, ms |
| `staleAfter` | `300000` | How long a cached snapshot is trusted before a foreground refresh |
| `storage` | AsyncStorage, else memory | Supply MMKV, SecureStore or a test double |
| `refreshOnForeground` | `true` | Refresh when the app returns to the foreground |
| `fetch` | global | Custom transport |

### Customer

- `identify(externalId)` → `CustomerIdentity` — your own user id. Safe to call
  on every launch.
- `getCurrentCustomer()` → `CustomerIdentity | null`
- `getStoreAccountToken()` → `string` — the customer id to put into a store
  purchase. Throws `SubfayNotIdentifiedError` before `identify()`.
- `getCustomerProfile({ refresh? })` → `Customer` — email, locale, custom
  attributes. A separate call because most screens do not need it.
- `logout()`

`identify()` returns an identity (`customerId`, `externalId`, `isNewCustomer`),
not a full profile — that is what the endpoint returns, and fetching the profile
would cost a second round trip on your login path.

### Entitlements

- `getEntitlements()` → `string[]` — active keys, from cache
- `getEntitlementDetails()` → `Entitlement[]` — with expiry
- `hasEntitlement(key)` → `boolean`
- `syncEntitlements()` → refetch
- `observeEntitlements(cb)` → unsubscribe function

Duplicate keys are collapsed to the grant that expires last, so a renewal
overlapping the term it replaced reads as one entitlement.

### Balances

- `getBalances()` → `ConsumableBalance[]`
- `getBalance(productId)` → `number` (`0` when absent)
- `consume(productId, amount, { idempotencyKey, reason? })` → new balance

There is no `grant()`. Granting needs a secret key — award balances from your
server.

`idempotencyKey` should identify the action, not the attempt, so a retry after a
dropped response does not charge the user twice.

## Hooks

| Hook | Returns |
|---|---|
| `useEntitlements()` | `entitlements`, `loading`, `isStale`, `error`, `refresh` |
| `useHasEntitlement(key)` | `isActive`, `loading`, `isStale`, `error`, `refresh` |
| `useCustomer()` | `customer`, `loading`, `error` |
| `useBalances()` | `balances`, `loading`, `error`, `refresh` |

`isActive` is `false` while loading, so gating a paid feature on it directly
keeps it closed until the answer is known.

Hooks read the shared `Subfay` instance — there is no provider to mount, and
non-component code (a navigation guard, an interceptor) can ask the same
question.

## Testing

Inject `fetch` and a storage double:

```typescript
import { SubfaySDK, MemoryStorage } from '@subfay/react-native';

const sdk = new SubfaySDK();
await sdk.configure('pk_test_...', 'sandbox', {
  storage: new MemoryStorage(),
  refreshOnForeground: false,
  fetch: myFakeFetch,
});
```

## Example app

`example/` is an Expo app that runs each flow (configure, identify, entitlements, paywall, purchase, restore, balances) on its own screen with a live log. See [example/README.md](example/README.md).
