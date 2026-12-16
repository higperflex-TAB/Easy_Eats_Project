import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import {
  AndroidImportance,
  AndroidNotificationVisibility,
  IosAuthorizationStatus,
} from 'expo-notifications';
import { Platform } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import { merchantSupabase, supabase } from './supabase';

/**
 * Remote push delivery for order alerts.
 *
 * The device token is stored server-side by the register_* functions in
 * supabase/migrations/20261217000000_push_notifications.sql, and delivery is
 * drained by supabase/functions/push-worker. Nothing here talks to Expo's push
 * API directly.
 *
 * Remote push needs a development/production build with an EAS project id.
 * Expo Go on Android cannot register for remote push (SDK 53+), and a project
 * without `extra.eas.projectId` cannot obtain an Expo push token at all. Both
 * cases resolve to 'unavailable' so the app keeps working with the in-app
 * kitchen alert and tracking polling.
 */
export const PUSH_CHANNEL_ID = 'orders';

export type PushRegistrationResult = 'registered' | 'denied' | 'unavailable';

let handlerInstalled = false;

export function isPushPlatform() {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

/** Foreground presentation. Call once, before the first notification arrives. */
export function configurePushNotifications() {
  if (!isPushPlatform() || handlerInstalled) return;
  handlerInstalled = true;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

/** The EAS project id is build-time configuration, not a runtime secret. */
function easProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as
    | { eas?: { projectId?: unknown } }
    | undefined;
  const fromExtra = extra?.eas?.projectId;
  if (typeof fromExtra === 'string' && fromExtra.trim()) return fromExtra.trim();

  const fromEasConfig = Constants.easConfig?.projectId;
  if (typeof fromEasConfig === 'string' && fromEasConfig.trim()) {
    return fromEasConfig.trim();
  }

  return null;
}

async function permissionGranted() {
  const settings = await Notifications.getPermissionsAsync();
  return (
    settings.granted ||
    settings.ios?.status === IosAuthorizationStatus.PROVISIONAL
  );
}

async function requestPermission() {
  if (await permissionGranted()) return true;

  const settings = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true },
  });

  return (
    settings.granted ||
    settings.ios?.status === IosAuthorizationStatus.PROVISIONAL
  );
}

async function prepareChannel() {
  if (Platform.OS !== 'android') return;

  // Must exist before the permission prompt on Android 13+, otherwise the
  // system prompt never appears.
  await Notifications.setNotificationChannelAsync(PUSH_CHANNEL_ID, {
    name: 'Order updates',
    description:
      'New orders for the kitchen and status changes for the order you are tracking.',
    importance: AndroidImportance.MAX,
    sound: 'default',
    enableVibrate: true,
    vibrationPattern: [0, 250, 250, 250],
    lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
  });
}

async function expoPushToken(): Promise<string | null> {
  const projectId = easProjectId();
  if (!projectId) return null;

  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    return data;
  } catch {
    // Expo Go on Android, missing credentials, or no network.
    return null;
  }
}

async function resolveToken(): Promise<PushRegistrationResult | string> {
  if (!isPushPlatform()) return 'unavailable';

  try {
    await prepareChannel();
  } catch {
    // A channel failure should not stop the account registration attempt.
  }

  let granted = false;
  try {
    granted = await requestPermission();
  } catch {
    return 'unavailable';
  }
  if (!granted) return 'denied';

  const token = await expoPushToken();
  return token ?? 'unavailable';
}

function isResult(value: PushRegistrationResult | string): value is PushRegistrationResult {
  return value === 'registered' || value === 'denied' || value === 'unavailable';
}

async function registerAccountToken(
  client: SupabaseClient,
  deviceLabel: string,
): Promise<PushRegistrationResult> {
  const resolved = await resolveToken();
  if (isResult(resolved)) return resolved;

  try {
    const { error } = await client.rpc('register_push_token', {
      p_expo_token: resolved,
      p_platform: Platform.OS,
      p_device_label: deviceLabel,
    });
    if (error) throw error;
    return 'registered';
  } catch {
    return 'unavailable';
  }
}

/** Signed-in customer: follows every order on the account. */
export function registerCustomerPushToken(): Promise<PushRegistrationResult> {
  if (!supabase) return Promise.resolve('unavailable');
  return registerAccountToken(supabase, 'QuickEats customer app');
}

/** Restaurant staff: uses the separate staff session, never the customer one. */
export function registerMerchantPushToken(): Promise<PushRegistrationResult> {
  if (!merchantSupabase) return Promise.resolve('unavailable');
  return registerAccountToken(merchantSupabase, 'QuickEats kitchen');
}

/**
 * Guest tracking: the order receipt token is the credential. Only the newest
 * unfinished order is attached, and the worker removes the row once it ends.
 */
export async function registerGuestOrderPushToken(
  trackingToken: string | null,
): Promise<PushRegistrationResult> {
  if (!isPushPlatform() || !supabase) return 'unavailable';
  if (!trackingToken) return 'unavailable';

  const resolved = await resolveToken();
  if (isResult(resolved)) return resolved;

  try {
    const { error } = await supabase.rpc('register_order_push_token', {
      p_tracking_token: trackingToken,
      p_expo_token: resolved,
      p_platform: Platform.OS,
      p_device_label: 'QuickEats guest tracking',
    });
    if (error) throw error;
    return 'registered';
  } catch {
    return 'unavailable';
  }
}

/**
 * Called after checkout. Signed-in customers register the account token, which
 * covers their order history; guests register the receipt token for this order.
 */
export function registerPushForCheckout(options: {
  trackingToken: string | null;
  signedIn: boolean;
}): Promise<PushRegistrationResult> {
  return options.signedIn
    ? registerCustomerPushToken()
    : registerGuestOrderPushToken(options.trackingToken);
}

/** Best effort: a stale row is also dropped when Expo reports the token gone. */
export async function unregisterPushToken(client: SupabaseClient | null) {
  if (!client || !isPushPlatform()) return;

  const token = await expoPushToken();
  if (!token) return;

  try {
    await client.rpc('unregister_push_token', { p_expo_token: token });
  } catch {
    // Sign-out must succeed even when the device is offline.
  }
}

/** Opening the kitchen queue means the staff has seen the pending count. */
export function clearNotificationBadge() {
  if (!isPushPlatform()) return;
  void Notifications.setBadgeCountAsync(0).catch(() => {});
}
