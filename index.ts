import { NativeModules, NativeEventEmitter, Platform } from 'react-native';
import { useState, useEffect } from 'react';

const { InAppSDKModule } = NativeModules;
const eventEmitter = new NativeEventEmitter(InAppSDKModule);

// Types
export interface Customer {
  id: string;
  externalId: string;
  email?: string;
  displayName?: string;
}

export interface ConfigOptions {
  cacheExpiration?: number;
  automaticSync?: boolean;
  logLevel?: LogLevel;
  timeout?: number;
  baseURL?: string;
}

export enum Environment {
  PRODUCTION = 'production',
  SANDBOX = 'sandbox',
}

export enum LogLevel {
  VERBOSE = 'verbose',
  DEBUG = 'debug',
  INFO = 'info',
  WARNING = 'warning',
  ERROR = 'error',
  NONE = 'none',
}

export class InAppError extends Error {
  constructor(
    message: string,
    public type:
      | 'networkError'
      | 'authenticationError'
      | 'invalidConfiguration'
      | 'serverError'
      | 'cacheError'
      | 'unknown',
    public statusCode?: number
  ) {
    super(message);
    this.name = 'InAppError';
  }
}

// Main SDK Class
class InAppSDK {
  private listeners: Map<string, (entitlements: string[]) => void> = new Map();

  /**
   * Configure the SDK
   */
  async configure(
    apiKey: string,
    environment: Environment = Environment.PRODUCTION,
    options: ConfigOptions = {}
  ): Promise<void> {
    try {
      await InAppSDKModule.configure(apiKey, environment, options);
    } catch (error) {
      throw this.handleError(error);
    }
  }

  /**
   * Identify the current user
   */
  async identify(externalUserId: string): Promise<Customer> {
    try {
      return await InAppSDKModule.identify(externalUserId);
    } catch (error) {
      throw this.handleError(error);
    }
  }

  /**
   * Get current customer
   */
  async getCurrentCustomer(): Promise<Customer | null> {
    try {
      return await InAppSDKModule.getCurrentCustomer();
    } catch (error) {
      throw this.handleError(error);
    }
  }

  /**
   * Logout current user
   */
  logout(): void {
    InAppSDKModule.logout();
  }

  /**
   * Get all entitlements
   */
  async getEntitlements(): Promise<string[]> {
    try {
      return await InAppSDKModule.getEntitlements();
    } catch (error) {
      throw this.handleError(error);
    }
  }

  /**
   * Check if user has entitlement
   */
  async hasEntitlement(key: string): Promise<boolean> {
    try {
      return await InAppSDKModule.hasEntitlement(key);
    } catch (error) {
      throw this.handleError(error);
    }
  }

  /**
   * Manually sync entitlements
   */
  async syncEntitlements(): Promise<string[]> {
    try {
      return await InAppSDKModule.syncEntitlements();
    } catch (error) {
      throw this.handleError(error);
    }
  }

  /**
   * Observe entitlement changes
   */
  observeEntitlements(callback: (entitlements: string[]) => void): () => void {
    const id = Math.random().toString(36);
    this.listeners.set(id, callback);

    const subscription = eventEmitter.addListener(
      'onEntitlementsChanged',
      callback
    );

    return () => {
      subscription.remove();
      this.listeners.delete(id);
    };
  }

  private handleError(error: any): InAppError {
    if (error instanceof InAppError) return error;

    return new InAppError(
      error?.message || 'Unknown error',
      'unknown'
    );
  }
}

// Export singleton instance
export default new InAppSDK();

// React Hooks
export function useEntitlements(): {
  entitlements: string[];
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
} {
  const [entitlements, setEntitlements] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const loadEntitlements = async () => {
    try {
      setLoading(true);
      setError(null);
      const result = await InAppSDKModule.getEntitlements();
      setEntitlements(result);
    } catch (err) {
      setError(err as Error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEntitlements();

    const unsubscribe = eventEmitter.addListener(
      'onEntitlementsChanged',
      setEntitlements
    );

    return () => unsubscribe.remove();
  }, []);

  return { entitlements, loading, error, refresh: loadEntitlements };
}

export function useHasEntitlement(key: string): {
  hasEntitlement: boolean;
  loading: boolean;
  error: Error | null;
} {
  const { entitlements, loading, error } = useEntitlements();
  const hasEntitlement = entitlements.includes(key);

  return { hasEntitlement, loading, error };
}

export function useCustomer(): {
  customer: Customer | null;
  loading: boolean;
  error: Error | null;
} {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    InAppSDKModule.getCurrentCustomer()
      .then(setCustomer)
      .catch(setError)
      .finally(() => setLoading(false));
  }, []);

  return { customer, loading, error };
}
