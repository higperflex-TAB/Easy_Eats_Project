import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RegionCode } from '../config/regions';

const ACTIVE_ORDER_TOKEN_KEY = 'quickeats.activeOrderToken';

/**
 * Remembers the tracking token of the order the customer just placed, so a
 * guest can reopen the app and still follow it. The token is a private receipt
 * string, not an account credential.
 */
type StoredActiveOrder = {
  token: string;
  regionCode: RegionCode;
};

export async function readActiveOrderToken(
  regionCode: RegionCode,
): Promise<string | null> {
  try {
    const stored = await AsyncStorage.getItem(ACTIVE_ORDER_TOKEN_KEY);
    if (!stored) return null;

    const parsed: unknown = JSON.parse(stored);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !('token' in parsed) ||
      !('regionCode' in parsed) ||
      typeof parsed.token !== 'string' ||
      parsed.regionCode !== regionCode
    ) {
      await AsyncStorage.removeItem(ACTIVE_ORDER_TOKEN_KEY);
      return null;
    }

    return parsed.token;
  } catch {
    return null;
  }
}

export async function saveActiveOrderToken(
  token: string | null,
  regionCode: RegionCode,
): Promise<void> {
  try {
    if (token) {
      const stored: StoredActiveOrder = { token, regionCode };
      await AsyncStorage.setItem(ACTIVE_ORDER_TOKEN_KEY, JSON.stringify(stored));
    } else {
      await AsyncStorage.removeItem(ACTIVE_ORDER_TOKEN_KEY);
    }
  } catch {
    // Tracking is a convenience; a storage failure must not break checkout.
  }
}
