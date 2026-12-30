import { describe, it, expect, beforeEach, vi } from 'vitest';

import { SubfaySDK } from '../sdk';
import { MemoryStorage } from '../storage';
import {
  SubfayConfigurationError,
  SubfayNotConfiguredError,
  SubfayNotIdentifiedError,
} from '../errors';

const PK = 'pk_live_abcdefghijklmnopqrstuvwxyz123456';
const PK_TEST = 'pk_test_abcdefghijklmnopqrstuvwxyz123456';

// Mirrors the real POST /customers/identify response: a flat identity, not a
// nested Customer. The SDK previously assumed the nested shape and silently
// ended up with an undefined customer.
const identifyResponse = {
  customerId: 'cus_1',
  externalId: 'user_1',
  token: 'tok_abc',
  expiresAt: '2030-01-01T00:00:00Z',
  isNewCustomer: true,
};

function entitlements(keys: string[]) {
  return {
    customerId: 'cus_1',
    entitlements: keys.map((key, i) => ({
      id: `ent_${i}`,
      key,
      isActive: true,
    })),
  };
}

/**
 * Stands in for the network at the fetch boundary, so these tests exercise the
 * real core client — its envelope handling, headers and error mapping —
 * rather than a mock of it.
 */
function fakeFetch(route: (url: string) => unknown) {
  return vi.fn(async (url: string) => ({
    ok: true,
    status: 200,
    headers: { get: (h: string) => (h === 'content-type' ? 'application/json' : null) },
    json: async () => ({ success: true, data: route(url) }),
  })) as unknown as typeof fetch;
}

function defaultRoute(url: string) {
  return url.includes('/customers/identify')
    ? identifyResponse
    : entitlements(['premium']);
}

function makeSdk(fetchImpl: typeof fetch, storage = new MemoryStorage()) {
  return {
    sdk: new SubfaySDK(),
    storage,
    options: {
      storage,
      refreshOnForeground: false,
      fetch: fetchImpl,
    } as const,
  };
}

describe('configure', () => {
  let sdk: SubfaySDK;

  beforeEach(() => {
    sdk = new SubfaySDK();
  });

  it('refuses a secret key, because this code ships inside the app bundle', async () => {
    await expect(
      sdk.configure('sk_live_abcdefghij', 'production', {
        storage: new MemoryStorage(),
      })
    ).rejects.toThrow(SubfayConfigurationError);
  });

  it('names the problem when handed a secret key', async () => {
    await expect(
      sdk.configure('sk_live_abcdefghij', 'production', {
        storage: new MemoryStorage(),
      })
    ).rejects.toThrow(/secret key/i);
  });

  it('rejects a key whose prefix does not match the environment', async () => {
    await expect(
      sdk.configure(PK_TEST, 'production', { storage: new MemoryStorage() })
    ).rejects.toThrow(/mismatch/i);
  });

  it('accepts a matching sandbox key', async () => {
    await expect(
      sdk.configure(PK_TEST, 'sandbox', {
        storage: new MemoryStorage(),
        refreshOnForeground: false,
      })
    ).resolves.toBeUndefined();
  });

  it('rejects an unrecognised prefix', async () => {
    await expect(
      sdk.configure('whatever_123', 'production', { storage: new MemoryStorage() })
    ).rejects.toThrow(/Unrecognised API key/i);
  });

  it('requires configure() before use', async () => {
    await expect(sdk.getBalances()).rejects.toThrow(SubfayNotConfiguredError);
  });
});

describe('entitlements', () => {
  it('reports entitlements after identify', async () => {
    const { sdk, options } = makeSdk(fakeFetch(defaultRoute));
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');

    expect(await sdk.getEntitlements()).toEqual(['premium']);
    expect(await sdk.hasEntitlement('premium')).toBe(true);
    expect(await sdk.hasEntitlement('pro')).toBe(false);
  });

  it('sends the publishable key on identify', async () => {
    const fetchImpl = fakeFetch(defaultRoute);
    const { sdk, options } = makeSdk(fetchImpl);
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');

    const firstCall = (fetchImpl as unknown as { mock: { calls: any[][] } }).mock
      .calls[0];
    expect(firstCall).toBeDefined();
    expect(firstCall![1].headers['X-API-Key']).toBe(PK);
  });

  it('keeps cached entitlements and flags staleness when the network fails', async () => {
    let offline = false;
    const fetchImpl = vi.fn(async (url: string) => {
      if (offline) throw new TypeError('Network request failed');
      return {
        ok: true,
        status: 200,
        headers: {
          get: (h: string) => (h === 'content-type' ? 'application/json' : null),
        },
        json: async () => ({ success: true, data: defaultRoute(url) }),
      };
    }) as unknown as typeof fetch;

    const { sdk, options } = makeSdk(fetchImpl);
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');
    expect(sdk.isStale).toBe(false);

    offline = true;
    const keys = await sdk.syncEntitlements();

    // The user paid for this; being offline must not revoke it.
    expect(keys).toEqual(['premium']);
    expect(sdk.isStale).toBe(true);
  });

  it('notifies observers only when the active set actually changes', async () => {
    let current = ['premium'];
    const { sdk, options } = makeSdk(
      fakeFetch((url) =>
        url.includes('/customers/identify')
          ? identifyResponse
          : entitlements(current)
      )
    );
    await sdk.configure(PK, 'production', options);

    const seen: string[][] = [];
    sdk.observeEntitlements((keys) => seen.push(keys));

    await sdk.identify('user_1');
    expect(seen).toEqual([['premium']]);

    // Same set — should stay quiet.
    await sdk.syncEntitlements();
    expect(seen).toEqual([['premium']]);

    current = ['premium', 'pro'];
    await sdk.syncEntitlements();
    expect(seen).toEqual([['premium'], ['premium', 'pro']]);
  });

  // The backend returns one row per grant, so a renewal produces two rows for
  // the same key. Seeded data has real examples of this.
  it('collapses duplicate keys, keeping the one that expires last', async () => {
    const { sdk, options } = makeSdk(
      fakeFetch((url) =>
        url.includes('/customers/identify')
          ? identifyResponse
          : {
              customerId: 'cus_1',
              entitlements: [
                {
                  id: 'e1',
                  key: 'premium',
                  isActive: true,
                  expiresAt: '2026-08-05T00:00:00Z',
                },
                {
                  id: 'e2',
                  key: 'premium',
                  isActive: true,
                  expiresAt: '2026-08-07T00:00:00Z',
                },
              ],
            }
      )
    );
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');

    expect(await sdk.getEntitlements()).toEqual(['premium']);

    const detail = await sdk.getEntitlementDetails();
    expect(detail).toHaveLength(1);
    expect(detail[0]!.expiresAt).toBe('2026-08-07T00:00:00Z');
  });

  it('treats an entitlement with no expiry as outlasting a dated one', async () => {
    const { sdk, options } = makeSdk(
      fakeFetch((url) =>
        url.includes('/customers/identify')
          ? identifyResponse
          : {
              customerId: 'cus_1',
              entitlements: [
                {
                  id: 'e1',
                  key: 'premium',
                  isActive: true,
                  expiresAt: '2026-08-05T00:00:00Z',
                },
                { id: 'e2', key: 'premium', isActive: true },
              ],
            }
      )
    );
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');

    const detail = await sdk.getEntitlementDetails();
    expect(detail).toHaveLength(1);
    expect(detail[0]!.expiresAt).toBeUndefined();
  });

  it('ignores entitlements the backend marks inactive', async () => {
    const { sdk, options } = makeSdk(
      fakeFetch((url) =>
        url.includes('/customers/identify')
          ? identifyResponse
          : {
              customerId: 'cus_1',
              entitlements: [
                { id: 'e1', key: 'premium', isActive: true },
                { id: 'e2', key: 'lapsed', isActive: false },
              ],
            }
      )
    );
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');

    expect(await sdk.getEntitlements()).toEqual(['premium']);
  });
});

describe('session persistence', () => {
  it('restores the previous session so a relaunch does not flash the paywall', async () => {
    const storage = new MemoryStorage();

    const first = new SubfaySDK();
    await first.configure(PK, 'production', {
      storage,
      refreshOnForeground: false,
      fetch: fakeFetch(defaultRoute),
    });
    await first.identify('user_1');

    // Simulates a cold start against the same storage.
    const second = new SubfaySDK();
    await second.configure(PK, 'production', {
      storage,
      refreshOnForeground: false,
      fetch: fakeFetch(defaultRoute),
    });

    expect((await second.getCurrentCustomer())?.externalId).toBe('user_1');
    expect(await second.getEntitlements()).toEqual(['premium']);
    // Restored but unverified until a sync confirms it.
    expect(second.isStale).toBe(true);
  });

  it('clears customer and entitlements on logout', async () => {
    const { sdk, storage, options } = makeSdk(fakeFetch(defaultRoute));
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');
    await sdk.logout();

    expect(await sdk.getCurrentCustomer()).toBeNull();
    expect(await sdk.getEntitlements()).toEqual([]);
    expect(await storage.getItem('@subfay/session')).toBeNull();
  });
});

describe('balances', () => {
  // The API returns an empty array, not null, for a customer with no balances.
  it('returns 0 rather than null for a product with no balance', async () => {
    const { sdk, options } = makeSdk(
      fakeFetch((url) => {
        if (url.includes('/customers/identify')) return identifyResponse;
        if (url.includes('/balances')) return [];
        return entitlements([]);
      })
    );
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');

    expect(await sdk.getBalance('coins')).toBe(0);
  });

  it('reports the balance for a product the customer holds', async () => {
    const { sdk, options } = makeSdk(
      fakeFetch((url) => {
        if (url.includes('/customers/identify')) return identifyResponse;
        if (url.includes('/balances'))
          return [
            {
              id: 'b1',
              customerId: 'cus_1',
              productId: 'coins',
              balance: 120,
              updatedAt: '2026-01-01T00:00:00Z',
            },
          ];
        return entitlements([]);
      })
    );
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');

    expect(await sdk.getBalance('coins')).toBe(120);
    expect(await sdk.getBalance('gems')).toBe(0);
  });

  // The core client used to demand a server key here, which made consume
  // unusable from the client apps it exists for. The API only gates grant.
  it('consumes with a publishable key and returns the new balance', async () => {
    const { sdk, options } = makeSdk(
      fakeFetch((url) => {
        if (url.includes('/customers/identify')) return identifyResponse;
        if (url.includes('/consume'))
          return { newBalance: 70, previousBalance: 100, amount: 30 };
        if (url.includes('/balances')) return [];
        return entitlements([]);
      })
    );
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');

    const newBalance = await sdk.consume('coins', 30, {
      idempotencyKey: 'order_1',
      reason: 'power_up',
    });
    expect(newBalance).toBe(70);
  });

  it('forwards the idempotency key so a retry cannot double-charge', async () => {
    const fetchImpl = fakeFetch((url) => {
      if (url.includes('/customers/identify')) return identifyResponse;
      if (url.includes('/consume')) return { newBalance: 70 };
      return entitlements([]);
    });
    const { sdk, options } = makeSdk(fetchImpl);
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');
    await sdk.consume('coins', 30, { idempotencyKey: 'order_42' });

    const consumeCall = (
      fetchImpl as unknown as { mock: { calls: any[][] } }
    ).mock.calls.find((c) => String(c[0]).includes('/consume'));
    expect(consumeCall).toBeDefined();
    expect(JSON.parse(consumeCall![1].body).idempotencyKey).toBe('order_42');
  });

  it('does not expose grant, which needs a secret key', () => {
    const sdk = new SubfaySDK();
    expect((sdk as unknown as Record<string, unknown>).grant).toBeUndefined();
    expect((sdk as unknown as Record<string, unknown>).grantBalance).toBeUndefined();
  });
});

describe('validatePurchase', () => {
  const validated = {
    isValid: true,
    activeEntitlements: [{ id: 'e1', key: 'pro', isActive: true }],
    expirationDates: { pro: '2999-01-01T00:00:00Z' },
  };

  /** identify → validate → entitlements, so the flow after a real purchase. */
  function purchaseRoute(entitlementKeys: string[]) {
    return (url: string) => {
      if (url.includes('/customers/identify')) return identifyResponse;
      if (url.includes('/iap/validate')) return validated;
      return entitlements(entitlementKeys);
    };
  }

  it('sends the transaction and reports the store verdict', async () => {
    const fetchImpl = fakeFetch(purchaseRoute(['pro']));
    const { sdk, options } = makeSdk(fetchImpl);
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');

    const result = await sdk.validatePurchase({
      platform: 'ios',
      transactionId: '2000000900000001',
    });

    expect(result.isValid).toBe(true);
    const called = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls
      .map(([url]: [string]) => url);
    expect(called.some((u) => u.includes('/iap/validate'))).toBe(true);
  });

  /**
   * The app should not have to repeat who the user is on every purchase; the
   * identity established at login is the one the grant belongs to.
   */
  it('defaults appUserId to the identified user', async () => {
    const fetchImpl = fakeFetch(purchaseRoute(['pro']));
    const { sdk, options } = makeSdk(fetchImpl);
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');

    await sdk.validatePurchase({ platform: 'ios', transactionId: '1' });

    const call = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls
      .find(([url]: [string]) => url.includes('/iap/validate'));
    expect(JSON.parse(call[1].body).appUserId).toBe('user_1');
  });

  it('refuses to validate when nobody has been identified', async () => {
    const fetchImpl = fakeFetch(purchaseRoute(['pro']));
    const { sdk, options } = makeSdk(fetchImpl);
    await sdk.configure(PK, 'production', options);

    await expect(
      sdk.validatePurchase({ platform: 'ios', transactionId: '1' })
    ).rejects.toThrow(/identify/i);
  });

  /**
   * The whole point of validating is that access appears. If the cache were not
   * refreshed the user would have paid and still be locked out until the next
   * foreground event.
   */
  it('makes the new entitlement visible without a second call', async () => {
    // The backend only grants once the purchase is validated, so entitlements
    // read before that call must come back empty — otherwise this would pass
    // even if the cache were never refreshed.
    let granted = false;
    const fetchImpl = fakeFetch((url: string) => {
      if (url.includes('/customers/identify')) return identifyResponse;
      if (url.includes('/iap/validate')) {
        granted = true;
        return validated;
      }
      return entitlements(granted ? ['pro'] : []);
    });

    const { sdk, options } = makeSdk(fetchImpl);
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');

    expect(await sdk.hasEntitlement('pro')).toBe(false);

    await sdk.validatePurchase({ platform: 'ios', transactionId: '1' });

    expect(await sdk.hasEntitlement('pro')).toBe(true);
  });
});

describe('getStoreAccountToken', () => {
  it('returns the Subfay customer id, not the app user id', async () => {
    const { sdk, options } = makeSdk(fakeFetch(defaultRoute));
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');

    expect(await sdk.getStoreAccountToken()).toBe(identifyResponse.customerId);
  });

  it('works from the restored session on the next launch', async () => {
    const { sdk, storage, options } = makeSdk(fakeFetch(defaultRoute));
    await sdk.configure(PK, 'production', options);
    await sdk.identify('user_1');

    const next = makeSdk(fakeFetch(defaultRoute), storage);
    await next.sdk.configure(PK, 'production', next.options);

    expect(await next.sdk.getStoreAccountToken()).toBe(identifyResponse.customerId);
  });

  it('refuses before identify and after logout', async () => {
    const { sdk, options } = makeSdk(fakeFetch(defaultRoute));
    await sdk.configure(PK, 'production', options);
    await expect(sdk.getStoreAccountToken()).rejects.toThrow(SubfayNotIdentifiedError);

    await sdk.identify('user_1');
    await sdk.logout();
    await expect(sdk.getStoreAccountToken()).rejects.toThrow(SubfayNotIdentifiedError);
  });
});
