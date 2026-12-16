/**
 * QuickEats push worker.
 *
 * Drains public.notification_outbox and sends Expo push messages to:
 *   - restaurant staff (restaurant_members -> push_tokens.user_id)
 *   - signed-in customers (orders.customer_id -> push_tokens.user_id)
 *   - guests (push_tokens.order_id, registered with the tracking token)
 *
 * Invoked every minute by pg_cron through pg_net. It must be called with the
 * project's secret key (the `apikey` header): the outbox contains every
 * restaurant's orders. `verify_jwt` is disabled for this function in
 * supabase/config.jsonc, and the handler checks that key itself, because the
 * newer `sb_secret_...` keys are not JWTs.
 *
 * Delivery is at-least-once. Jobs are claimed atomically (SKIP LOCKED) and
 * retried with backoff; an invocation that dies after sending but before
 * marking the row sent may repeat that notification.
 */

import { createClient } from 'npm:@supabase/supabase-js@2';

type RecipientRole = 'restaurant' | 'customer' | 'courier';

type OutboxJob = {
  id: number;
  order_id: string;
  recipient_role: RecipientRole;
  event: string;
  payload: Record<string, unknown>;
  attempts: number;
  created_at: string;
};

type OrderRow = {
  id: string;
  restaurant_id: string;
  customer_id: string | null;
  status: string;
  short_code: string;
  total_ngwee: number;
  rejection_reason: string | null;
  restaurants: { region_code: string; name: string } | null;
};

type PushToken = { expo_token: string; user_id: string | null; order_id: string | null };

type ExpoMessage = {
  to: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  sound: 'default' | null;
  priority: 'high';
  channelId: string;
  badge?: number;
};

type ExpoTicket = {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
};

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const MAX_ATTEMPTS = 5;
const STALE_AFTER_MS = 30 * 60 * 1000;
const MAX_JOBS_PER_RUN = 25;

/**
 * The worker bypasses RLS, so it needs the project's secret key. Newer projects
 * expose it as named secret keys (`SUPABASE_SECRET_KEYS`); older ones also set
 * the legacy `SUPABASE_SERVICE_ROLE_KEY` JWT. Accept whichever exists.
 */
function envSecretKeys(): string[] {
  const keys = new Set<string>();

  const named = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (named) {
    try {
      const parsed = JSON.parse(named) as Record<string, unknown>;
      for (const value of Object.values(parsed)) {
        if (typeof value === 'string' && value.trim()) keys.add(value.trim());
      }
    } catch {
      // Fall through to the single-value variables.
    }
  }

  for (const name of ['SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY']) {
    const value = Deno.env.get(name);
    if (value?.trim()) keys.add(value.trim());
  }

  return [...keys];
}

const secretKeys = envSecretKeys();

const db = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  secretKeys[0] ?? '',
  { auth: { persistSession: false, autoRefreshToken: false } },
);

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const encoder = new TextEncoder();

async function sha256(value: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

/**
 * Accepts the project's secret key whether it is the legacy service_role JWT or
 * the newer `sb_secret_...` key, which carries no role claim. Comparing SHA-256
 * digests keeps the check constant-time and hides key length.
 */
async function isServiceCaller(token: string) {
  if (!token || secretKeys.length === 0) return false;

  const provided = await sha256(token);
  for (const candidate of secretKeys) {
    const expected = await sha256(candidate);
    let difference = 0;
    for (let index = 0; index < expected.length; index += 1) {
      difference |= provided[index] ^ expected[index];
    }
    if (difference === 0) return true;
  }

  return false;
}

function formatMoney(ngwee: number, regionCode: string) {
  if (regionCode === 'ZM') {
    return `K${Math.round(ngwee / 100)}`;
  }
  return `$${(ngwee / 100).toFixed(2)}`;
}

function isTerminal(status: string) {
  return ['completed', 'rejected', 'cancelled', 'expired'].includes(status);
}

/** True for the status events that close an order. */
function isTerminalEvent(event: string) {
  return ['completed', 'rejected', 'cancelled', 'expired'].includes(event);
}

function buildMessage(
  job: OutboxJob,
  order: OrderRow,
  token: string,
  restaurantSettings: { notification_sound: boolean } | null,
  badge?: number,
): ExpoMessage {
  const code = order.short_code || String(job.payload.shortCode ?? '');
  const region = order.restaurants?.region_code ?? 'ZW';
  const amount = formatMoney(order.total_ngwee, region);
  const payloadAutoAccept = job.payload.autoAccept === true;
  const route = job.recipient_role === 'restaurant' ? 'merchant' : 'orders';

  let title = 'Order update';
  let body = code ? `#${code}` : 'Open QuickEats for the latest status.';

  switch (job.event) {
    case 'order.placed':
      title = 'New order';
      body = payloadAutoAccept
        ? `#${code} · ${amount} · auto-accepted, start cooking`
        : `#${code} · ${amount} · accept to start cooking`;
      break;
    case 'order.re_alert':
      title = 'Order still waiting';
      body = `#${code} · ${amount} · not accepted yet`;
      break;
    case 'order.accepted':
      title = 'Order accepted';
      body = `#${code} · The kitchen is starting.`;
      break;
    case 'order.preparing':
      title = 'Order in the kitchen';
      body = `#${code} · Your food is being prepared.`;
      break;
    case 'order.ready':
      title = 'Order ready';
      body = `#${code} · Ready for pickup.`;
      break;
    case 'order.completed':
      title = 'Order completed';
      body = `#${code} · Enjoy your meal.`;
      break;
    case 'order.rejected':
      title = 'Order rejected';
      body = order.rejection_reason
        ? `#${code} · ${order.rejection_reason}`
        : `#${code} · The kitchen could not take this order.`;
      break;
    case 'order.cancelled':
      title = 'Order cancelled';
      body = `#${code} · The order was cancelled.`;
      break;
    case 'order.expired':
      title = 'Order expired';
      body = `#${code} · The kitchen did not respond in time.`;
      break;
    default:
      break;
  }

  const sound =
    job.recipient_role === 'restaurant' && restaurantSettings?.notification_sound === false
      ? null
      : 'default';

  const message: ExpoMessage = {
    to: token,
    title,
    body,
    data: {
      route,
      orderId: order.id,
      shortCode: code,
      event: job.event,
    },
    sound,
    priority: 'high',
    channelId: 'orders',
  };

  if (badge !== undefined) message.badge = badge;

  return message;
}

async function tokensFor(job: OutboxJob, order: OrderRow): Promise<PushToken[]> {
  if (job.recipient_role === 'customer') {
    const tokens = new Map<string, PushToken>();

    if (order.customer_id) {
      const { data, error } = await db
        .from('push_tokens')
        .select('expo_token, user_id, order_id')
        .eq('user_id', order.customer_id)
        .eq('enabled', true);
      if (error) throw error;
      for (const token of (data ?? []) as PushToken[]) tokens.set(token.expo_token, token);
    }

    const { data: guestTokens, error: guestError } = await db
      .from('push_tokens')
      .select('expo_token, user_id, order_id')
      .eq('order_id', order.id)
      .eq('enabled', true);
    if (guestError) throw guestError;
    for (const token of (guestTokens ?? []) as PushToken[]) tokens.set(token.expo_token, token);

    return [...tokens.values()];
  }

  if (job.recipient_role === 'restaurant') {
    const { data: members, error: memberError } = await db
      .from('restaurant_members')
      .select('user_id')
      .eq('restaurant_id', order.restaurant_id);
    if (memberError) throw memberError;

    const userIds = (members ?? [])
      .map((row) => String((row as { user_id: string }).user_id))
      .filter(Boolean);
    if (userIds.length === 0) return [];

    const { data, error } = await db
      .from('push_tokens')
      .select('expo_token, user_id, order_id')
      .in('user_id', userIds)
      .eq('enabled', true);
    if (error) throw error;

    const tokens = new Map<string, PushToken>();
    for (const token of (data ?? []) as PushToken[]) tokens.set(token.expo_token, token);
    return [...tokens.values()];
  }

  // Couriers do not exist yet; a courier job is skipped rather than failed.
  return [];
}

async function restaurantSettingsFor(order: OrderRow) {
  const { data, error } = await db
    .from('restaurant_settings')
    .select('notification_sound')
    .eq('restaurant_id', order.restaurant_id)
    .maybeSingle();
  if (error) throw error;
  return (data as { notification_sound: boolean } | null) ?? null;
}

async function queueBadgeFor(order: OrderRow) {
  const { count, error } = await db
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('restaurant_id', order.restaurant_id)
    .eq('status', 'placed');
  if (error) throw error;
  return count ?? undefined;
}

/**
 * Signed-in customers get an icon badge for their orders still in progress.
 * Guests have no account to count against, so their notifications carry no
 * badge rather than a number that could get stuck.
 */
async function customerBadgeFor(order: OrderRow) {
  if (!order.customer_id) return undefined;

  const { count, error } = await db
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('customer_id', order.customer_id)
    .in('status', ['placed', 'accepted', 'preparing', 'ready']);
  if (error) throw error;
  return count ?? undefined;
}

async function sendToExpo(messages: ExpoMessage[]) {
  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(messages),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Expo push HTTP ${response.status}: ${text.slice(0, 400)}`);
  }

  let parsed: { data?: ExpoTicket[]; errors?: unknown };
  try {
    parsed = JSON.parse(text) as { data?: ExpoTicket[]; errors?: unknown };
  } catch {
    throw new Error(`Expo push returned invalid JSON: ${text.slice(0, 200)}`);
  }

  if (!Array.isArray(parsed.data)) {
    throw new Error(`Expo push returned no tickets: ${text.slice(0, 200)}`);
  }

  return parsed.data;
}

async function markJob(
  job: OutboxJob,
  status: 'sent' | 'skipped' | 'failed' | 'dead',
  lastError: string | null,
) {
  const now = new Date();
  const update: Record<string, unknown> = {
    status,
    last_error: lastError ? lastError.slice(0, 500) : null,
    claimed_at: null,
  };

  if (status === 'sent') {
    update.sent_at = now.toISOString();
  }

  if (status === 'failed') {
    // 30s, 60s, 120s, ... capped at 15 minutes; the row returns to 'pending'.
    const backoffSeconds = Math.min(15 * 60, 30 * 2 ** Math.max(0, job.attempts - 1));
    update.status = 'pending';
    update.available_at = new Date(now.getTime() + backoffSeconds * 1000).toISOString();
  }

  const { error } = await db
    .from('notification_outbox')
    .update(update)
    .eq('id', job.id)
    .eq('status', 'sending');
  if (error) throw error;
}

async function deleteTokens(tokens: string[]) {
  if (tokens.length === 0) return;
  const { error } = await db.from('push_tokens').delete().in('expo_token', tokens);
  if (error) throw error;
}

async function processJob(job: OutboxJob, summary: Record<string, number>) {
  if (Date.now() - new Date(job.created_at).getTime() > STALE_AFTER_MS) {
    await markJob(job, 'skipped', 'STALE');
    summary.skipped += 1;
    return;
  }

  const { data: orderData, error: orderError } = await db
    .from('orders')
    .select(
      'id, restaurant_id, customer_id, status, short_code, total_ngwee, rejection_reason, restaurants ( region_code, name )',
    )
    .eq('id', job.order_id)
    .maybeSingle();

  if (orderError) throw orderError;
  if (!orderData) {
    await markJob(job, 'skipped', 'ORDER_NOT_FOUND');
    summary.skipped += 1;
    return;
  }

  const order = orderData as unknown as OrderRow;

  // Do not deliver a status that the order has already moved past.
  if (isTerminal(order.status) && !isTerminalEvent(job.event.replace('order.', ''))) {
    await markJob(job, 'skipped', 'OUTDATED');
    summary.skipped += 1;
    return;
  }

  // Kitchen reminders only matter while the order is still waiting for a human.
  // A cancellation notice is still worth sending after that point.
  const isKitchenReminder = job.event === 'order.placed' || job.event === 'order.re_alert';
  if (job.recipient_role === 'restaurant' && isKitchenReminder && order.status !== 'placed') {
    await markJob(job, 'skipped', 'ALREADY_HANDLED');
    summary.skipped += 1;
    return;
  }

  const tokens = await tokensFor(job, order);
  if (tokens.length === 0) {
    await markJob(job, 'skipped', 'NO_TOKENS');
    summary.skipped += 1;
    return;
  }

  const settings =
    job.recipient_role === 'restaurant' ? await restaurantSettingsFor(order) : null;
  const badge =
    job.recipient_role === 'restaurant'
      ? await queueBadgeFor(order)
      : await customerBadgeFor(order);

  const messages = tokens
    .slice(0, 100)
    .map((token) => buildMessage(job, order, token.expo_token, settings, badge));

  const tickets = await sendToExpo(messages);
  const deadTokens: string[] = [];
  let delivered = 0;
  let lastError: string | null = null;

  tickets.forEach((ticket, index) => {
    if (ticket.status === 'ok') {
      delivered += 1;
      return;
    }
    const token = messages[index]?.to;
    const errorCode = ticket.details?.error ?? ticket.message ?? 'UNKNOWN';
    if (errorCode === 'DeviceNotRegistered' && token) {
      deadTokens.push(token);
    }
    lastError = [lastError, `${errorCode}${token ? `:${token.slice(-8)}` : ''}`]
      .filter(Boolean)
      .join(', ');
  });

  await deleteTokens(deadTokens);

  if (delivered > 0) {
    await markJob(job, 'sent', lastError ? `PARTIAL ${lastError}` : null);
    summary.sent += 1;
  } else if (job.attempts >= MAX_ATTEMPTS) {
    await markJob(job, 'dead', lastError ?? 'NO_DELIVERY');
    summary.dead += 1;
  } else {
    await markJob(job, 'failed', lastError ?? 'SEND_FAILED');
    summary.retried += 1;
  }

  // Guest tokens only exist for one unfinished order. Once it is terminal the
  // receipt is no longer useful, so stop delivering to that device.
  if (isTerminal(order.status)) {
    const { error } = await db.from('push_tokens').delete().eq('order_id', order.id);
    if (error) throw error;
  }
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);
  }

  // The gateway does not verify JWTs for this function; the secret key is the
  // credential. It arrives on `apikey` from pg_net (Supabase's recommended
  // pattern) or on `Authorization` from a manual call.
  const provided =
    request.headers.get('apikey')?.trim() ||
    (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();

  if (!(await isServiceCaller(provided))) {
    return jsonResponse({ error: 'SERVICE_ROLE_REQUIRED' }, 401);
  }

  if (!Deno.env.get('SUPABASE_URL') || secretKeys.length === 0) {
    return jsonResponse({ error: 'WORKER_NOT_CONFIGURED' }, 500);
  }

  const summary = { claimed: 0, sent: 0, skipped: 0, retried: 0, dead: 0 };
  const errors: string[] = [];

  const { data: jobs, error: claimError } = await db.rpc('claim_notification_jobs', {
    p_limit: MAX_JOBS_PER_RUN,
  });

  if (claimError) {
    return jsonResponse({ error: 'CLAIM_FAILED', detail: claimError.message }, 500);
  }

  const claimedJobs = (jobs ?? []) as OutboxJob[];
  summary.claimed = claimedJobs.length;

  for (const job of claimedJobs) {
    try {
      await processJob(job, summary as unknown as Record<string, number>);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`job ${job.id}: ${message}`);
      try {
        // Put the row back with backoff instead of leaving it in 'sending'.
        await markJob({ ...job, attempts: Math.max(1, job.attempts) }, 'failed', message);
      } catch {
        // If this also fails, the five-minute reclaim in claim_notification_jobs
        // picks the row up again.
      }
    }
  }

  return jsonResponse({ ...summary, errors: errors.slice(0, 10) });
});
