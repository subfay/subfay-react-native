import type { SubfayEnvironment } from '@subfay/react-native';

/**
 * Values the example starts with. Set them in `.env` (see `.env.example`), or
 * type a key on the Configure screen. Only a publishable `pk_` key belongs in an
 * app: the SDK refuses `sk_` keys.
 */
export const defaults = {
  apiKey: process.env.EXPO_PUBLIC_SUBFAY_API_KEY ?? '',
  environment: (process.env.EXPO_PUBLIC_SUBFAY_ENVIRONMENT === 'production'
    ? 'production'
    : 'sandbox') as SubfayEnvironment,
  baseUrl: process.env.EXPO_PUBLIC_SUBFAY_BASE_URL || undefined,
};
