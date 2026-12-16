import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { configurePushNotifications, isPushPlatform } from '../lib/pushNotifications';
import { merchantSupabase } from '../lib/supabase';

type PushData = {
  route?: unknown;
  orderId?: unknown;
};

async function targetFor(data: PushData): Promise<string | null> {
  if (data.route === 'merchant') {
    // Without a staff session the order detail screen has nothing to show, so
    // the sign-in card on /merchant is the useful destination.
    const session = await merchantSupabase?.auth
      .getSession()
      .then(({ data: current }) => current.session)
      .catch(() => null);

    if (!session) return '/merchant';

    const orderId = typeof data.orderId === 'string' ? data.orderId : '';
    return orderId ? `/merchant/order/${orderId}` : '/merchant';
  }

  if (data.route === 'orders') return '/orders';
  return null;
}

/**
 * Opens the kitchen queue or the tracked order when a push notification is
 * tapped, including the tap that cold-starts the app. Mounted once by the root
 * layout so pushed routes behave like normal deep links.
 */
export default function PushNotificationBridge() {
  const router = useRouter();
  const handledRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isPushPlatform()) return;
    configurePushNotifications();

    let active = true;

    const open = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;

      // A cold-start tap can arrive both as the last response and as the first
      // listener event; open it once.
      const identifier = response.notification.request.identifier;
      if (handledRef.current === identifier) return;
      handledRef.current = identifier;

      const data = (response.notification.request.content.data ?? {}) as PushData;
      void Notifications.clearLastNotificationResponseAsync().catch(() => {});

      void targetFor(data).then((target) => {
        if (active && target) router.push(target);
      });
    };

    open(Notifications.getLastNotificationResponse());
    const subscription = Notifications.addNotificationResponseReceivedListener(open);

    return () => {
      active = false;
      subscription.remove();
    };
  }, [router]);

  return null;
}
