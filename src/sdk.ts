import {
  SubfayClient,
  AuthenticationError,
  NotFoundError,
  type Customer,
  type ConsumableBalance,
  type CurrentOffering,
  type Entitlement,
  type IdentifyCustomerResponse,
  type PurchasePlatform,
  type ValidatePurchaseResponse,
} from '@subfay/sdk';

import { Emitter } from './emitter';
import { detectStorage, type SubfayStorage } from './storage';
import {
  SubfayConfigurationError,
  SubfayNotConfiguredError,
  SubfayNotIdentifiedError,
} from './errors';

export type SubfayEnvironment = 'production' | 'sandbox';

export interface SubfayOptions {
  /** Overrides the API host. Mostly useful for staging and tests. */
  baseUrl?: string;
  /** Request timeout in milliseconds. Defaults to 30000. */
  timeout?: number;
  /**
   * How long a cached entitlement snapshot is trusted before a foreground
   * event triggers a refresh, in milliseconds. Defaults to 5 minutes.
   */
  staleAfter?: number;
  /**
   * Persistence layer. Defaults to AsyncStorage when installed, memory
   * otherwise. Pass your own to use MMKV, SecureStore or a test double.
   */
  storage?: SubfayStorage;
  /**
   * Refresh entitlements when the app returns to the foreground.
   * Defaults to true. Has no effect outside React Native.
   */
  refreshOnForeground?: boolean;
  /**
   * Custom fetch implementation. Defaults to the global one. Useful for tests,
   * or to route requests through your own retry or logging layer.
   */
  fetch?: typeof fetch;
}

/**
 * Who the current user is. Deliberately not a full Customer: identify() returns
 * an identity, and fetching the profile costs an extra round trip most apps do
 * not need on the login path. Use getCustomer() when you want the profile.
 */
export interface CustomerIdentity {
  customerId: string;
  externalId: string;
  isNewCustomer: boolean;
}

interface PersistedSession {
  token: string;
  identity: CustomerIdentity;
  entitlementKeys: string[];
  syncedAt: number;
}

const STORAGE_KEY = '@subfay/session';
const DEFAULT_STALE_AFTER = 5 * 60 * 1000;

/**
 * Loads React Native's AppState without a static import, so this package also
 * runs under plain Node (tests, SSR) where 'react-native' cannot resolve.
 */
function getAppState(): { addEventListener: Function } | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const rn = require('react-native');
    return rn?.AppState ?? null;
  } catch {
    return null;
  }
}

export class SubfaySDK {
  private client: SubfayClient | null = null;
  private storage: SubfayStorage = detectStorage();
  private staleAfter = DEFAULT_STALE_AFTER;

  private identity: CustomerIdentity | null = null;
  private profile: Customer | null = null;
  private entitlementKeys: string[] = [];
  private detail: Entitlement[] = [];
  private syncedAt = 0;
  private restored: Promise<void> | null = null;
  private appStateSubscription: { remove?: () => void } | null = null;

  private readonly entitlementsChanged = new Emitter<string[]>();

  /**
   * True when the entitlements on hand came from cache and a refresh since
   * failed — typically the device being offline. The values are still usable,
   * they are just not known to be current.
   */
  isStale = false;

  // ==========================================================================
  // Lifecycle
  // ==========================================================================

  /**
   * Configures the SDK. Call once, before anything else — usually at module
   * scope or in your root component.
   *
   * Pass a publishable (`pk_`) key. Secret keys are rejected: this code ships
   * inside your app bundle, where anyone can read it, and an `sk_` key there
   * would let them grant balances on your account.
   */
  async configure(
    apiKey: string,
    environment: SubfayEnvironment = 'production',
    options: SubfayOptions = {}
  ): Promise<void> {
    if (!apiKey) {
      throw new SubfayConfigurationError('An API key is required.');
    }

    if (apiKey.startsWith('sk_')) {
      throw new SubfayConfigurationError(
        'Refusing to use a secret key in a client app. ' +
          'You passed an sk_ key; this SDK needs the publishable pk_ key from ' +
          'the same app. The secret key belongs on your server only.'
      );
    }

    if (!apiKey.startsWith('pk_')) {
      throw new SubfayConfigurationError(
        `Unrecognised API key format '${apiKey.slice(0, 8)}…'. ` +
          'Expected a publishable key beginning with pk_live_ or pk_test_.'
      );
    }

    const expectedPrefix = environment === 'sandbox' ? 'pk_test_' : 'pk_live_';
    if (!apiKey.startsWith(expectedPrefix)) {
      throw new SubfayConfigurationError(
        `Key/environment mismatch: environment is '${environment}' but the key ` +
          `does not start with ${expectedPrefix}. Use the key issued for that environment.`
      );
    }

    if (options.storage) {
      this.storage = options.storage;
    }
    if (typeof options.staleAfter === 'number') {
      this.staleAfter = options.staleAfter;
    }

    this.client = new SubfayClient({
      apiKey,
      ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
      ...(options.timeout ? { timeout: options.timeout } : {}),
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });

    this.restored = this.restoreSession();
    await this.restored;

    if (options.refreshOnForeground !== false) {
      this.watchForeground();
    }
  }

  /**
   * Clears the current customer and cached entitlements. The SDK stays
   * configured, so a later identify() works without reconfiguring.
   */
  async logout(): Promise<void> {
    this.identity = null;
    this.profile = null;
    this.entitlementKeys = [];
    this.detail = [];
    this.syncedAt = 0;
    this.isStale = false;
    this.client?.setToken('');

    await this.storage.removeItem(STORAGE_KEY);
    this.entitlementsChanged.emit([]);
  }

  // ==========================================================================
  // Customer
  // ==========================================================================

  /**
   * Identifies the current user and fetches their entitlements. Safe to call on
   * every launch; the backend treats a repeat externalId as the same customer.
   */
  async identify(externalId: string): Promise<CustomerIdentity> {
    const client = this.requireClient();

    const response: IdentifyCustomerResponse = await client.identify({
      externalId,
    });
    client.setToken(response.token);

    this.identity = {
      customerId: response.customerId,
      externalId: response.externalId,
      isNewCustomer: response.isNewCustomer ?? false,
    };
    // A different user means the previous profile no longer applies.
    this.profile = null;

    await this.syncEntitlements();
    await this.persist(response.token);

    return this.identity;
  }

  /** The identified user, or null if identify() has not run. */
  async getCurrentCustomer(): Promise<CustomerIdentity | null> {
    await this.restored;
    return this.identity;
  }

  /**
   * The value to put into a store purchase so Apple's and Google's own
   * notifications name the user: `appAccountToken` on iOS,
   * `obfuscatedAccountId` on Android. It is the Subfay customer id, a UUID (the
   * only format Apple accepts) with no personal data.
   *
   * Throws SubfayNotIdentifiedError when nobody is identified, rather than
   * letting a purchase start that names no user.
   */
  async getStoreAccountToken(): Promise<string> {
    this.requireClient();
    await this.restored;

    if (!this.identity) {
      throw new SubfayNotIdentifiedError(
        'Call identify() before starting a store purchase.'
      );
    }

    return this.identity.customerId;
  }

  /**
   * Fetches the full customer profile — email, locale, custom attributes.
   * Cached after the first call; pass `{ refresh: true }` to refetch.
   */
  async getCustomerProfile(options: { refresh?: boolean } = {}): Promise<Customer> {
    const client = this.requireClient();
    await this.restored;

    if (!this.identity) {
      throw new SubfayNotIdentifiedError(
        'Call identify() before reading the customer profile.'
      );
    }

    if (this.profile && !options.refresh) {
      return this.profile;
    }

    this.profile = await client.getCustomer();
    return this.profile;
  }

  // ==========================================================================
  // Entitlements
  // ==========================================================================

  /** Active entitlement keys, served from cache. */
  async getEntitlements(): Promise<string[]> {
    await this.restored;
    return [...this.entitlementKeys];
  }

  /** Full entitlement records, including expiry, served from cache. */
  async getEntitlementDetails(): Promise<Entitlement[]> {
    await this.restored;
    return [...this.detail];
  }

  async hasEntitlement(key: string): Promise<boolean> {
    await this.restored;
    return this.entitlementKeys.includes(key);
  }

  /**
   * Sends a completed store purchase to the backend for verification.
   *
   * Call this as soon as the store reports success, before finishing the
   * transaction: the backend asks Apple or Google directly whether the
   * transaction is real and what it bought, so a client that lies gains
   * nothing. On success the entitlement cache is refreshed, which means
   * `hasEntitlement()` reflects the new purchase without a second call.
   *
   * `appUserId` defaults to the identified user, so the common path is just
   * `validatePurchase({ platform: 'ios', transactionId })`.
   */
  async validatePurchase(purchase: {
    platform: PurchasePlatform;
    transactionId?: string;
    receiptData?: string;
    appUserId?: string;
  }): Promise<ValidatePurchaseResponse> {
    const client = this.requireClient();
    await this.restored;

    const appUserId = purchase.appUserId ?? this.identity?.externalId;
    if (!appUserId) {
      throw new SubfayNotIdentifiedError(
        'Call identify() before validating a purchase, or pass appUserId explicitly.'
      );
    }

    // Built key by key rather than spread with undefined values: the core
    // client is compiled with exactOptionalPropertyTypes, so an explicit
    // `transactionId: undefined` is not the same as omitting it.
    const result = await client.validatePurchase({
      platform: purchase.platform,
      appUserId,
      ...(purchase.transactionId !== undefined
        ? { transactionId: purchase.transactionId }
        : {}),
      ...(purchase.receiptData !== undefined
        ? { receiptData: purchase.receiptData }
        : {}),
    });

    // The grant already happened server-side; refreshing here is what makes it
    // visible to hasEntitlement() and the hooks. A failed refresh must not turn
    // a successful purchase into a thrown error, so it is best-effort.
    if (result.isValid) {
      try {
        await this.syncEntitlements();
      } catch {
        this.isStale = true;
      }
    }

    return result;
  }

  /**
   * Refetches entitlements.
   *
   * On a network failure the cached values are kept and `isStale` is set rather
   * than throwing — a user who is offline should keep the access they already
   * paid for. Authentication failures do throw, because a rejected key is a
   * wiring problem the caller needs to see.
   */
  async syncEntitlements(): Promise<string[]> {
    const client = this.requireClient();

    if (!this.identity) {
      throw new SubfayNotIdentifiedError(
        'Call identify() before reading entitlements.'
      );
    }

    try {
      const result = await client.getEntitlements();
      const active = (result.entitlements ?? []).filter((e) => e.isActive);

      // The backend can return several rows for the same key with overlapping
      // windows — a renewal and the term it replaced, for instance. Callers
      // asking "does this user have premium" want one answer, and the one that
      // matters is the row that expires last.
      this.detail = keepFurthestExpiry(active);
      this.syncedAt = Date.now();
      this.isStale = false;

      const keys = this.detail.map((e) => e.key);
      const changed = !sameKeys(keys, this.entitlementKeys);
      this.entitlementKeys = keys;

      if (changed) {
        this.entitlementsChanged.emit([...keys]);
      }

      await this.persist();
      return [...keys];
    } catch (error) {
      if (error instanceof AuthenticationError) {
        throw error;
      }

      this.isStale = true;
      return [...this.entitlementKeys];
    }
  }

  /**
   * Subscribes to entitlement changes. Fires only when the active set actually
   * differs, so a refresh that confirms the status quo stays quiet.
   * Returns an unsubscribe function.
   */
  observeEntitlements(listener: (entitlements: string[]) => void): () => void {
    return this.entitlementsChanged.subscribe(listener);
  }

  // ==========================================================================
  // Offerings & Paywall
  // ==========================================================================

  /**
   * Fetches the current offering — its plans and, when designed in the
   * dashboard, the visual paywall config the <Paywall> component renders.
   *
   * Returns null when no offering is marked current, so callers can fall back
   * to their own UI. Uses the identified customer (if any) so the response can
   * flag the user's active plan for upgrade/downgrade display.
   */
  async getCurrentOffering(): Promise<CurrentOffering | null> {
    const client = this.requireClient();
    await this.restored;

    try {
      return await client.getCurrentOffering(this.identity?.customerId);
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  // ==========================================================================
  // Balances
  // ==========================================================================

  async getBalances(): Promise<ConsumableBalance[]> {
    return this.requireClient().getBalances();
  }

  async getBalance(productId: string): Promise<number> {
    const balance = await this.requireClient().getBalance(productId);
    return balance?.balance ?? 0;
  }

  /**
   * Spends from a consumable balance.
   *
   * `idempotencyKey` should identify the action, not the attempt, so a retry
   * after a dropped response does not double-charge the user.
   *
   * There is deliberately no grant() here. Granting requires a secret key,
   * which cannot live in a client app — award balances from your server.
   */
  async consume(
    productId: string,
    amount: number,
    options: { idempotencyKey: string; reason?: string }
  ): Promise<number> {
    const result = await this.requireClient().consumeBalance(productId, {
      amount,
      idempotencyKey: options.idempotencyKey,
      ...(options.reason ? { reason: options.reason } : {}),
    });

    return result.newBalance;
  }

  // ==========================================================================
  // Internals
  // ==========================================================================

  private requireClient(): SubfayClient {
    if (!this.client) {
      throw new SubfayNotConfiguredError(
        'Subfay.configure() must be called before using the SDK.'
      );
    }
    return this.client;
  }

  private async persist(token?: string): Promise<void> {
    if (!this.identity) return;

    const existing = token ? null : await this.readSession();
    const resolvedToken = token ?? existing?.token;
    if (!resolvedToken) return;

    const session: PersistedSession = {
      token: resolvedToken,
      identity: this.identity,
      entitlementKeys: this.entitlementKeys,
      syncedAt: this.syncedAt,
    };

    try {
      await this.storage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      // Persistence is an optimisation; failing to write must not break the app.
    }
  }

  private async readSession(): Promise<PersistedSession | null> {
    try {
      const raw = await this.storage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as PersistedSession) : null;
    } catch {
      return null;
    }
  }

  /**
   * Rehydrates the previous session so a relaunch renders paid content
   * immediately instead of flashing the paywall while the network call runs.
   */
  private async restoreSession(): Promise<void> {
    const session = await this.readSession();
    if (!session) return;

    this.identity = session.identity;
    this.entitlementKeys = session.entitlementKeys ?? [];
    this.syncedAt = session.syncedAt ?? 0;
    this.client?.setToken(session.token);

    // Restored values are unverified until a successful sync.
    this.isStale = true;
  }

  private watchForeground(): void {
    const appState = getAppState();
    if (!appState || this.appStateSubscription) return;

    const handler = (state: string) => {
      if (state !== 'active') return;
      if (!this.identity) return;
      if (Date.now() - this.syncedAt < this.staleAfter) return;

      // Fire and forget: syncEntitlements already absorbs network failures, and
      // a foreground refresh must never surface as an unhandled rejection.
      void this.syncEntitlements().catch(() => undefined);
    };

    this.appStateSubscription = appState.addEventListener('change', handler) ?? null;
  }

  /** Releases the foreground listener. Mostly for tests and hot reload. */
  teardown(): void {
    this.appStateSubscription?.remove?.();
    this.appStateSubscription = null;
    this.entitlementsChanged.clear();
  }
}

/**
 * Collapses duplicate entitlement keys, keeping the row that grants access
 * longest. A missing expiry means it does not expire, so it always wins.
 */
function keepFurthestExpiry(entitlements: Entitlement[]): Entitlement[] {
  const best = new Map<string, Entitlement>();

  for (const entitlement of entitlements) {
    const current = best.get(entitlement.key);
    if (!current) {
      best.set(entitlement.key, entitlement);
      continue;
    }

    if (!current.expiresAt) continue;
    if (!entitlement.expiresAt) {
      best.set(entitlement.key, entitlement);
      continue;
    }

    if (Date.parse(entitlement.expiresAt) > Date.parse(current.expiresAt)) {
      best.set(entitlement.key, entitlement);
    }
  }

  return Array.from(best.values());
}

function sameKeys(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((key, i) => key === sortedB[i]);
}
