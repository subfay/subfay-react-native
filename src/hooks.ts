import { useCallback, useEffect, useState } from 'react';
import type { ConsumableBalance } from '@subfay/sdk';

import { Subfay } from './instance';
import type { CustomerIdentity } from './sdk';

/**
 * Active entitlement keys, kept in sync with the SDK.
 *
 * Reads start from cache, so a mounted component shows the user's real access
 * on the first frame rather than defaulting to locked and correcting itself.
 */
export function useEntitlements(): {
  entitlements: string[];
  loading: boolean;
  isStale: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
} {
  const [entitlements, setEntitlements] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [isStale, setIsStale] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const keys = await Subfay.syncEntitlements();
      setEntitlements(keys);
      setIsStale(Subfay.isStale);
    } catch (err) {
      setError(err as Error);
    }
  }, []);

  useEffect(() => {
    let active = true;

    // Cached value first so the UI is correct immediately, network second.
    Subfay.getEntitlements()
      .then((keys) => {
        if (!active) return;
        setEntitlements(keys);
        setIsStale(Subfay.isStale);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsubscribe = Subfay.observeEntitlements((keys) => {
      if (!active) return;
      setEntitlements(keys);
      setIsStale(Subfay.isStale);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return { entitlements, loading, isStale, error, refresh };
}

/**
 * Whether the customer holds a specific entitlement.
 *
 * `isActive` is false while loading, so gate paid features on it directly and
 * they stay closed until the answer is known.
 */
export function useHasEntitlement(key: string): {
  isActive: boolean;
  loading: boolean;
  isStale: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
} {
  const { entitlements, loading, isStale, error, refresh } = useEntitlements();
  return {
    isActive: entitlements.includes(key),
    loading,
    isStale,
    error,
    refresh,
  };
}

/**
 * The identified user. This is the identity, not the profile — see
 * `Subfay.getCustomerProfile()` if you need email, locale or custom attributes.
 */
export function useCustomer(): {
  customer: CustomerIdentity | null;
  loading: boolean;
  error: Error | null;
} {
  const [customer, setCustomer] = useState<CustomerIdentity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let active = true;

    Subfay.getCurrentCustomer()
      .then((value) => {
        if (active) setCustomer(value);
      })
      .catch((err) => {
        if (active) setError(err as Error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return { customer, loading, error };
}

/**
 * Consumable balances. Unlike entitlements these are not cached offline —
 * a stale coin count that lets a user spend twice is worse than no count.
 */
export function useBalances(): {
  balances: ConsumableBalance[];
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
} {
  const [balances, setBalances] = useState<ConsumableBalance[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      setBalances(await Subfay.getBalances());
    } catch (err) {
      setError(err as Error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { balances, loading, error, refresh };
}
