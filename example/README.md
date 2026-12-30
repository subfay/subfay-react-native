# Subfay React Native example

A small app that runs every Subfay flow on its own screen, so you can try each
step, see the exact SDK call and read what came back in the log at the bottom.
Use it to test your Subfay setup before you wire Subfay into your own app, and
copy the parts you need.

| Screen | What it shows | SDK calls |
| --- | --- | --- |
| 1. Configure | Set up the SDK with your publishable key | `Subfay.configure` |
| 2. Identify | Link the device to your own user id, sign out | `identify`, `getCurrentCustomer`, `getCustomerProfile`, `logout` |
| 3. Entitlements | What the user has access to, with expiry dates | `useEntitlements`, `hasEntitlement`, `getEntitlementDetails`, `syncEntitlements` |
| 4. Offering & paywall | The current offering, and the paywall designed in the dashboard | `getCurrentOffering`, `<Paywall>` |
| 5. Purchase | Buy with the store, validate with Subfay, then finish the transaction | `validatePurchase` (+ expo-iap) |
| 6. Restore | Send the store's purchases for this account to Subfay | `validatePurchase` per purchase, `syncEntitlements` |
| 7. Balances | Spend coins or credits, safely retried | `useBalances`, `consume` |

The app never decides access itself. Subfay's server checks every purchase with
Apple or Google and grants the entitlement; the app only reads the answer.

## Before you start: the dashboard

1. Create the app in the Subfay dashboard and copy its **publishable key**
   (`pk_test_` for Sandbox). The secret `sk_` key never goes into an app.
2. Add your store products (same ids as in App Store Connect / Play Console),
   map them to entitlements, group them into an offering and mark it current.
   Design a paywall for it if you want to try screen 4.
3. **Apple:** in App Store Connect, set *App Store Server Notifications* to
   **Version 2** and point both the production and sandbox URLs at your Subfay
   endpoint. Version 1 notifications are not supported.
4. **Google:** connect Play's real-time developer notifications to Subfay, as the
   dashboard describes.

## Run it

Store purchases need a development build; they do not work in Expo Go.

```bash
# in the repo root: build the SDK the example uses (file:..)
npm install && npm run build

cd example
cp .env.example .env          # put your pk_test_ key in it
npm install
npx expo run:ios              # or: npx expo run:android
```

Set `ios.bundleIdentifier` and `android.package` in `app.json` to your app's
ids, otherwise the store returns no products.

Test with an App Store **Sandbox** account or a Play **license tester**, so no
real money is charged. Use the `pk_test_` key with them: Sandbox purchases go to
the Sandbox environment.

## How a purchase goes

`src/purchase.ts` is the part to copy:

1. The store sheet opens through expo-iap. The Subfay customer id goes in as
   Apple's `appAccountToken` / Google's `obfuscatedAccountId`, so renewals and
   refunds that the stores report to Subfay land on the same customer.
2. `Subfay.validatePurchase()` sends the store's proof to Subfay:
   the StoreKit 2 transaction id on iOS, `packageName|productId|purchaseToken`
   on Android (`src/store.ts`, `receiptFor`).
3. Only when Subfay says the purchase is valid is the transaction finished. An
   unfinished transaction comes back on the next launch, so nothing is lost.

Coming from RevenueCat or StoreKit 1: StoreKit 2 sees those purchases with the
same transaction ids, so screen 6 (Restore) moves them to Subfay.

## Files

- `src/App.tsx` – the list of flows
- `src/flows/*` – one screen per flow
- `src/store.ts` – the store side (expo-iap); swap it for react-native-iap or your own
- `src/purchase.ts` – buy → validate → finish
- `src/log.tsx` – the on-screen log
