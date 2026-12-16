#!/usr/bin/env node
/**
 * Server-side verification for the QuickEats order pipeline.
 *
 * Runs against the linked Supabase project with the publishable/anon key, so it
 * exercises exactly what the app is allowed to do: checkout through
 * place_order(), the order row-level security rules, and (with --staff) the
 * merchant status machine.
 *
 *   npm run verify:orders
 *   npm run verify:orders -- --staff
 *   npm run verify:orders -- --region=ZW
 *
 * Staff mode signs in with the development account created by
 * supabase/dev-staff.sql. Override with TEST_STAFF_EMAIL, TEST_STAFF_PASSWORD,
 * or TEST_INVITE_CODE. The same account doubles as the signed-in customer for
 * claim, cancel, capacity and address checks, so no extra Auth users are made.
 *
 * The default region is ZW, matching the app's default. Pass --region=ZM to
 * check the Zambian catalog.
 *
 * This script creates real rows. Orders are labelled
 * delivery_notes = '[verify] automated check'; rejected validation calls create
 * nothing. Remove leftovers in the dashboard with:
 *   delete from public.orders where delivery_notes like '[verify]%';
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function readEnvFile(file) {
  const values = {};
  if (!existsSync(file)) return values;

  for (const rawLine of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const separator = line.indexOf('=');
    if (separator === -1) continue;

    values[line.slice(0, separator).trim()] = line
      .slice(separator + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
  }

  return values;
}

const envFile = readEnvFile(join(projectRoot, '.env.local'));
const SUPABASE_URL = (
  process.env.EXPO_PUBLIC_SUPABASE_URL ||
  envFile.EXPO_PUBLIC_SUPABASE_URL ||
  ''
).replace(/\/+$/, '');
const ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || envFile.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

const withStaff = process.argv.includes('--staff');
const regionArg = process.argv.find((arg) => arg.startsWith('--region='));
const REGION_CODE = (regionArg?.split('=')[1] ?? 'ZW').toUpperCase();
if (!['ZW', 'ZM'].includes(REGION_CODE)) {
  console.error('Region must be ZW or ZM.');
  process.exit(1);
}
const staffEmail = process.env.TEST_STAFF_EMAIL || 'kitchen@quickeats.dev';
const staffPassword = process.env.TEST_STAFF_PASSWORD || 'QuickEatsDev1!';
const inviteCode =
  process.env.TEST_INVITE_CODE ||
  (REGION_CODE === 'ZW' ? 'ZW-KFC-DEV-01' : 'KFC-DEV-01');

const VERIFY_NOTE = '[verify] automated check';
const ADDRESS =
  REGION_CODE === 'ZW'
    ? 'Plot 123, Avondale, Harare'
    : 'Plot 123, Kabulonga, Lusaka';
const TEST_PHONE = REGION_CODE === 'ZW' ? '+263771234567' : '+260971234567';
// Synthetic Expo token used by the push registration checks. It matches the
// server-side format but never reaches Expo: the staff check removes it again.
const TEST_PUSH_TOKEN = 'ExponentPushToken[verify0000000000]';

if (!SUPABASE_URL || !ANON_KEY) {
  console.error(
    'Missing EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY.\n' +
      'Fill them in .env.local or export them before running this check.',
  );
  process.exit(1);
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

async function http(path, { method = 'GET', body, token, headers = {} } = {}) {
  const response = await fetch(SUPABASE_URL + path, {
    method,
    headers: {
      apikey: ANON_KEY,
      Authorization: `Bearer ${token ?? ANON_KEY}`,
      'Content-Type': 'application/json',
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  return { status: response.status, ok: response.ok, data };
}

const rest = (path, options) => http(`/rest/v1${path}`, options);
const rpc = (fn, args, token) =>
  http(`/rest/v1/rpc/${fn}`, { method: 'POST', body: args, token });

function errorMessage(result) {
  if (typeof result.data?.message === 'string') return result.data.message;
  if (typeof result.data?.error_description === 'string') return result.data.error_description;
  if (typeof result.data?.msg === 'string') return result.data.msg;
  if (typeof result.data === 'string' && result.data.trim()) return result.data;
  return `HTTP ${result.status}`;
}

function errorCode(result) {
  return errorMessage(result).split(':')[0].trim();
}

// ---------------------------------------------------------------------------
// Assertions and reporting
// ---------------------------------------------------------------------------

const checks = [];

async function run(name, fn) {
  try {
    const detail = await fn();
    if (detail && detail.skip) {
      checks.push({ name, status: 'skip', detail: detail.skip });
    } else {
      checks.push({ name, status: 'pass', detail });
    }
  } catch (error) {
    checks.push({
      name,
      status: 'fail',
      detail: error instanceof Error ? error.message : String(error),
    });
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

function expectFunctionError(result, code, label) {
  assert(result.status >= 400, `${label}: expected an error, got HTTP ${result.status}`);
  const actual = errorCode(result);
  assertEqual(actual, code, `${label} error code`);
  return `HTTP ${result.status} ${actual}`;
}

// ---------------------------------------------------------------------------
// Menu helpers
// ---------------------------------------------------------------------------

async function loadGroups(itemId) {
  const result = await rest(
    `/menu_option_groups?select=key,title,is_required,min_selections,selection,sort_order,` +
      `menu_options(key,label,price_delta_ngwee,is_available,sort_order)` +
      `&menu_item_id=eq.${itemId}&order=sort_order`,
  );

  assert(result.ok, `menu_option_groups query failed with HTTP ${result.status}`);
  return result.data ?? [];
}

/** Mirrors the server rule: a required group needs one pick, and min_selections wins. */
function planSelections(item, groups) {
  const picks = [];

  for (const group of groups) {
    const required = Math.max(group.min_selections ?? 0, group.is_required ? 1 : 0);
    const available = (group.menu_options ?? [])
      .filter((option) => option.is_available)
      .sort((left, right) => left.sort_order - right.sort_order);

    if (required > available.length) {
      throw new Error(
        `option group ${group.key} needs ${required} picks but only ${available.length} are available`,
      );
    }

    for (const option of available.slice(0, required)) {
      picks.push({
        groupKey: group.key,
        groupTitle: group.title,
        optionKey: option.key,
        label: option.label,
        delta: option.price_delta_ngwee,
      });
    }
  }

  const unit = Math.max(
    0,
    item.base_price_ngwee + picks.reduce((sum, pick) => sum + pick.delta, 0),
  );

  return { unit, picks };
}

function optionKeys(picks) {
  return picks.map((pick) => `${pick.groupKey}:${pick.optionKey}`);
}

async function loadSettings(restaurantId) {
  const result = await rest(
    `/restaurant_settings?select=restaurant_id,is_accepting_orders,auto_accept,delivery_fee_ngwee,prep_time_minutes,max_active_orders,accept_deadline_seconds,re_alert_every_seconds` +
      `&restaurant_id=eq.${restaurantId}`,
  );
  assert(result.ok, `restaurant_settings query failed with HTTP ${result.status}`);
  return (result.data ?? [])[0] ?? null;
}

function orderPayload({ slug, items, idempotencyKey, phone = TEST_PHONE }) {
  return {
    p_restaurant_slug: slug,
    p_items: items,
    p_delivery_address: ADDRESS,
    p_customer_name: 'Automated check',
    p_customer_phone: phone,
    p_delivery_notes: VERIFY_NOTE,
    p_payment_method: 'cash',
    p_idempotency_key: idempotencyKey,
    p_region_code: REGION_CODE,
  };
}

// ---------------------------------------------------------------------------
// Shared state
// ---------------------------------------------------------------------------

const state = {
  target: null, // { item, groups, plan, restaurant, settings, order }
};

const staff = {
  token: null,
  userId: null,
  restaurantId: null,
  restaurantSlug: null,
  restaurantName: null,
  item: null,
  groups: null,
  plan: null,
  order: null,
  originalSettings: null,
};

async function resolveTarget() {
  if (state.target) return state.target;

  const items = await rest(
    `/menu_items?select=id,slug,name,base_price_ngwee,restaurant_id,restaurants(slug,name,is_active)` +
      `&is_available=eq.true&region_code=eq.${REGION_CODE}&limit=100`,
  );
  assert(items.ok, `menu_items query failed with HTTP ${items.status}`);
  assert((items.data ?? []).length > 0, 'no available menu items were returned');

  const settingsResult = await rest(
    `/restaurant_settings?select=restaurant_id,is_accepting_orders,auto_accept,delivery_fee_ngwee`,
  );
  assert(settingsResult.ok, `restaurant_settings query failed with HTTP ${settingsResult.status}`);
  const settingsById = new Map(
    (settingsResult.data ?? []).map((row) => [row.restaurant_id, row]),
  );

  const candidates = items.data.filter((item) => {
    const restaurant = Array.isArray(item.restaurants) ? item.restaurants[0] : item.restaurants;
    return Boolean(restaurant?.is_active) && settingsById.get(item.restaurant_id)?.is_accepting_orders;
  });

  assert(
    candidates.length > 0,
    'no available item belongs to an active restaurant that is accepting orders (is supabase/seed.sql applied?)',
  );

  // Prefer an item with required customizations so option pricing is covered.
  for (const item of candidates.slice(0, 8)) {
    const groups = await loadGroups(item.id);
    const plan = planSelections(item, groups);

    if (plan.picks.length > 0) {
      state.target = {
        item,
        groups,
        plan,
        restaurant: Array.isArray(item.restaurants) ? item.restaurants[0] : item.restaurants,
        settings: settingsById.get(item.restaurant_id),
      };
      return state.target;
    }
  }

  const item = candidates[0];
  const groups = await loadGroups(item.id);

  state.target = {
    item,
    groups,
    plan: planSelections(item, groups),
    restaurant: Array.isArray(item.restaurants) ? item.restaurants[0] : item.restaurants,
    settings: settingsById.get(item.restaurant_id),
  };

  return state.target;
}

// ---------------------------------------------------------------------------
// Anonymous (customer / publishable key) checks
// ---------------------------------------------------------------------------

async function runAnonymousChecks() {
  await run('publishable key can read the menu catalog', async () => {
    const result = await rest('/restaurants?select=slug,name&is_active=eq.true');
    assert(result.ok, `HTTP ${result.status}`);
    assert((result.data ?? []).length >= 2, 'expected the seeded restaurants');
    return `${result.data.length} active restaurants`;
  });

  await run('orders and order_items are not readable without staff access', async () => {
    const orders = await rest('/orders?select=id&limit=1');
    assert(
      orders.status === 401 || orders.status === 403,
      `expected 401/403 from the anon role, got HTTP ${orders.status}`,
    );

    const items = await rest('/order_items?select=id&limit=1');
    assert(
      items.status === 401 || items.status === 403,
      `expected 401/403 for order_items, got HTTP ${items.status}`,
    );

    return `orders HTTP ${orders.status}, order_items HTTP ${items.status}`;
  });

  await run('anonymous callers cannot claim a staff invite', async () => {
    const result = await rpc('claim_restaurant_staff', {
      p_code: 'KFC-DEV-01',
      p_region_code: 'ZM',
    });
    assert(
      result.status === 401 || result.status === 403 || result.status === 404,
      `expected a permission error, got HTTP ${result.status}`,
    );
    return `HTTP ${result.status}`;
  });

  await run('place_order rejects an empty cart', async () => {
    const target = await resolveTarget();
    const result = await rpc(
      'place_order',
      orderPayload({ slug: target.restaurant.slug, items: [] }),
    );
    return expectFunctionError(result, 'EMPTY_CART', 'empty cart');
  });

  await run('place_order rejects more than 50 cart lines', async () => {
    const target = await resolveTarget();
    const items = Array.from({ length: 51 }, () => ({
      itemSlug: target.item.slug,
      quantity: 1,
      optionKeys: [],
    }));
    const result = await rpc(
      'place_order',
      orderPayload({ slug: target.restaurant.slug, items }),
    );
    return expectFunctionError(result, 'CART_TOO_LARGE', 'oversized cart');
  });

  await run('place_order requires a delivery address', async () => {
    const target = await resolveTarget();
    const payload = orderPayload({
      slug: target.restaurant.slug,
      items: [{ itemSlug: target.item.slug, quantity: 1, optionKeys: [] }],
    });
    payload.p_delivery_address = '   ';
    const result = await rpc('place_order', payload);
    return expectFunctionError(result, 'MISSING_ADDRESS', 'blank address');
  });

  await run('place_order rejects an unknown restaurant', async () => {
    const target = await resolveTarget();
    const result = await rpc(
      'place_order',
      orderPayload({
        slug: 'not-a-restaurant',
        items: [{ itemSlug: target.item.slug, quantity: 1, optionKeys: [] }],
      }),
    );
    return expectFunctionError(result, 'RESTAURANT_NOT_FOUND', 'unknown restaurant');
  });

  await run('place_order rejects an unavailable item slug', async () => {
    const target = await resolveTarget();
    const result = await rpc(
      'place_order',
      orderPayload({
        slug: target.restaurant.slug,
        items: [{ itemSlug: 'not-a-menu-item', quantity: 1, optionKeys: [] }],
      }),
    );
    return expectFunctionError(result, 'ITEM_UNAVAILABLE', 'unknown item');
  });

  await run('place_order rejects an option key that is not on the item', async () => {
    const target = await resolveTarget();
    const result = await rpc(
      'place_order',
      orderPayload({
        slug: target.restaurant.slug,
        items: [
          { itemSlug: target.item.slug, quantity: 1, optionKeys: ['bogus-group:bogus-option'] },
        ],
      }),
    );
    return expectFunctionError(result, 'INVALID_OPTION', 'tampered option key');
  });

  await run('place_order rejects duplicate option keys', async () => {
    const target = await resolveTarget();
    const option = target.groups
      .flatMap((group) => (group.menu_options ?? []).map((entry) => ({ group, entry })))
      .find(({ entry }) => entry.is_available);

    if (!option) return { skip: 'the chosen item has no available options' };

    const key = `${option.group.key}:${option.entry.key}`;
    const result = await rpc(
      'place_order',
      orderPayload({
        slug: target.restaurant.slug,
        items: [{ itemSlug: target.item.slug, quantity: 1, optionKeys: [key, key] }],
      }),
    );
    return expectFunctionError(result, 'DUPLICATE_OPTION', 'duplicate option');
  });

  await run('place_order rejects a zero quantity', async () => {
    const target = await resolveTarget();
    const result = await rpc(
      'place_order',
      orderPayload({
        slug: target.restaurant.slug,
        items: [{ itemSlug: target.item.slug, quantity: 0, optionKeys: [] }],
      }),
    );
    return expectFunctionError(result, 'INVALID_QUANTITY', 'zero quantity');
  });

  await run('place_order computes prices from the menu, not the request', async () => {
    const target = await resolveTarget();
    const quantity = 2;
    const key = `verify-pricing-${Date.now().toString(36)}`;

    // Client-supplied prices are deliberately wrong: the function must ignore them.
    const result = await rpc(
      'place_order',
      orderPayload({
        slug: target.restaurant.slug,
        idempotencyKey: key,
        items: [
          {
            itemSlug: target.item.slug,
            quantity,
            optionKeys: optionKeys(target.plan.picks),
            note: 'Extra napkins please',
            unitPrice: 1,
            lineTotal: 1,
            basePrice: 1,
          },
        ],
      }),
    );

    assert(result.ok, `place_order failed: ${errorMessage(result)}`);

    const order = result.data;
    assert(order?.id, 'place_order returned no order payload');

    assertEqual(order.subtotal_ngwee, target.plan.unit * quantity, 'subtotal');
    assertEqual(
      order.delivery_fee_ngwee,
      target.settings.delivery_fee_ngwee,
      'delivery fee',
    );
    assertEqual(order.total_ngwee, order.subtotal_ngwee + order.delivery_fee_ngwee, 'total');
    assert(/^[0-9A-F]{6}$/.test(order.short_code), `unexpected short code ${order.short_code}`);
    assertEqual(order.items.length, 1, 'order item count');
    assertEqual(order.items[0].quantity, quantity, 'line quantity');
    assertEqual(order.items[0].unit_price_ngwee, target.plan.unit, 'line unit price');
    assertEqual(
      order.items[0].line_total_ngwee,
      target.plan.unit * quantity,
      'line total',
    );
    assertEqual(order.delivery_address, ADDRESS, 'delivery address');
    assertEqual(order.customer_phone, TEST_PHONE, 'delivery phone');
    assertEqual(order.payment_method, 'cash', 'payment method');
    assertEqual(order.payment_status, 'pending', 'payment status');
    assertEqual(
      order.status,
      target.settings.auto_accept ? 'accepted' : 'placed',
      'initial status',
    );

    const snapshot = (order.items[0].options ?? [])
      .map((entry) => `${entry.groupKey}:${entry.optionKey}`)
      .sort();
    assertEqual(
      JSON.stringify(snapshot),
      JSON.stringify(optionKeys(target.plan.picks).sort()),
      'option snapshot',
    );

    if (target.plan.picks.length > 0 && target.plan.unit > 0) {
      const expectedDelta = target.plan.picks.reduce((sum, pick) => sum + pick.delta, 0);
      assertEqual(
        order.items[0].unit_price_ngwee,
        target.item.base_price_ngwee + expectedDelta,
        'options price applied once',
      );
    }

    state.target.order = order;
    state.target.idempotencyKey = key;

    return `#${order.short_code} ${order.restaurant_name} K${order.total_ngwee / 100} (${order.status})`;
  });

  await run('repeating an idempotency key returns the same order', async () => {
    const target = await resolveTarget();
    const order = target.order;
    assert(order, 'the pricing check must succeed first');

    const result = await rpc(
      'place_order',
      orderPayload({
        slug: target.restaurant.slug,
        idempotencyKey: target.idempotencyKey,
        items: [
          {
            itemSlug: target.item.slug,
            quantity: 2,
            optionKeys: optionKeys(target.plan.picks),
            note: 'Extra napkins please',
          },
        ],
      }),
    );

    assert(result.ok, `retry failed: ${errorMessage(result)}`);
    assertEqual(result.data.id, order.id, 'order id');
    assertEqual(result.data.short_code, order.short_code, 'short code');
    assertEqual(result.data.tracking_token, order.tracking_token, 'tracking token');
    return `#${order.short_code} reused`;
  });

  await run('each order gets a private tracking token', async () => {
    const target = await resolveTarget();
    const order = target.order;
    assert(order, 'the pricing check must succeed first');

    assert(order.tracking_token, 'place_order returned no tracking token');
    assert(
      /^[0-9a-f]{32}$/.test(order.tracking_token),
      `unexpected tracking token format: ${order.tracking_token}`,
    );

    return `${order.tracking_token.slice(0, 6)}…`;
  });

  await run('a guest can follow their own order by token only', async () => {
    const target = await resolveTarget();
    const order = target.order;
    assert(order?.tracking_token, 'no tracking token to test');

    const tracked = await rpc('track_order', {
      p_token: order.tracking_token,
      p_region_code: REGION_CODE,
    });

    await run('tracking from another region is rejected', async () => {
      if (!state.target?.order?.tracking_token) {
        return { skip: 'the tracking check must succeed first' };
      }

      const wrongRegion = REGION_CODE === 'ZW' ? 'ZM' : 'ZW';
      const result = await rpc('track_order', {
        p_token: state.target.order.tracking_token,
        p_region_code: wrongRegion,
      });
      return expectFunctionError(result, 'REGION_MISMATCH', 'cross-region tracking');
    });
    assert(tracked.ok, `track_order failed: ${errorMessage(tracked)}`);
    assertEqual(tracked.data.id, order.id, 'tracked order id');
    assertEqual(tracked.data.short_code, order.short_code, 'tracked short code');
    assertEqual(tracked.data.total_ngwee, order.total_ngwee, 'tracked total');
    assertEqual(tracked.data.items?.length, order.items.length, 'tracked item count');

    const wrong = await rpc('track_order', {
      p_token: '0'.repeat(32),
      p_region_code: REGION_CODE,
    });
    assertEqual(wrong.status, 400, 'unknown token status');
    assertEqual(errorCode(wrong), 'ORDER_NOT_FOUND', 'unknown token error');

    const shortToken = await rpc('track_order', {
      p_token: 'abc',
      p_region_code: REGION_CODE,
    });
    assertEqual(shortToken.status, 400, 'short token status');
    assertEqual(errorCode(shortToken), 'ORDER_NOT_FOUND', 'short token error');

    // The point of the token is that it replaces table access, not widens it.
    const table = await rest('/orders?select=id&limit=1');
    assertEqual(table.status, 401, 'orders table stays closed to guests');

    return `#${order.short_code} readable by token only`;
  });

  await run('guest push registration validates the token and order receipt', async () => {
    const malformed = await rpc('register_order_push_token', {
      p_tracking_token: '0'.repeat(32),
      p_expo_token: 'not-an-expo-token',
      p_platform: 'android',
    });
    assertEqual(malformed.status, 400, 'malformed token status');
    assertEqual(errorCode(malformed), 'INVALID_PUSH_TOKEN', 'malformed token error');

    const unknownReceipt = await rpc('register_order_push_token', {
      p_tracking_token: '0'.repeat(32),
      p_expo_token: TEST_PUSH_TOKEN,
      p_platform: 'android',
    });
    assertEqual(unknownReceipt.status, 400, 'unknown receipt status');
    assertEqual(errorCode(unknownReceipt), 'ORDER_NOT_FOUND', 'unknown receipt error');

    return 'malformed token and unknown receipt rejected';
  });

  await run('push token tables and the worker claim are closed to clients', async () => {
    const tokens = await rest('/push_tokens?select=id&limit=1');
    assert(
      tokens.status === 401 || tokens.status === 403,
      `push_tokens should not be readable, got HTTP ${tokens.status}`,
    );

    const claim = await rpc('claim_notification_jobs', { p_limit: 1 });
    assert(
      claim.status === 401 || claim.status === 403 || claim.status === 404,
      `claim_notification_jobs should be service-role only, got HTTP ${claim.status}`,
    );

    return `push_tokens HTTP ${tokens.status}, claim HTTP ${claim.status}`;
  });

  await run('place_order rejects a hand-made idempotency key', async () => {
    const target = await resolveTarget();
    const result = await rpc(
      'place_order',
      orderPayload({
        slug: target.restaurant.slug,
        idempotencyKey: 'short',
        items: [
          {
            itemSlug: target.item.slug,
            quantity: 1,
            optionKeys: optionKeys(target.plan.picks),
          },
        ],
      }),
    );
    return expectFunctionError(result, 'INVALID_IDEMPOTENCY_KEY', 'short idempotency key');
  });

  await run('place_order rejects a phone number that is not international format', async () => {
    const target = await resolveTarget();
    const result = await rpc(
      'place_order',
      orderPayload({
        slug: target.restaurant.slug,
        idempotencyKey: `verify-phone-${Date.now().toString(36)}`,
        phone: '077 123 4567',
        items: [
          {
            itemSlug: target.item.slug,
            quantity: 1,
            optionKeys: optionKeys(target.plan.picks),
          },
        ],
      }),
    );
    return expectFunctionError(result, 'INVALID_PHONE', 'local-format phone');
  });

  await run('a guest can cancel a placed order with its tracking token', async () => {
    const target = await resolveTarget();
    const placed = await rpc(
      'place_order',
      orderPayload({
        slug: target.restaurant.slug,
        idempotencyKey: `verify-cancel-${Date.now().toString(36)}`,
        items: [
          {
            itemSlug: target.item.slug,
            quantity: 1,
            optionKeys: optionKeys(target.plan.picks),
          },
        ],
      }),
    );
    assert(placed.ok, `place_order failed: ${errorMessage(placed)}`);
    assert(
      ['placed', 'accepted'].includes(placed.data.status),
      `unexpected starting status ${placed.data.status}`,
    );

    const wrongRegion = REGION_CODE === 'ZW' ? 'ZM' : 'ZW';
    const wrong = await rpc('cancel_order_by_token', {
      p_token: placed.data.tracking_token,
      p_region_code: wrongRegion,
    });
    expectFunctionError(wrong, 'REGION_MISMATCH', 'cross-region cancel');

    const cancelled = await rpc('cancel_order_by_token', {
      p_token: placed.data.tracking_token,
      p_region_code: REGION_CODE,
      p_reason: 'Changed my mind (automated check)',
    });
    assert(cancelled.ok, `cancel failed: ${errorMessage(cancelled)}`);
    assertEqual(cancelled.data.status, 'cancelled', 'status after cancel');

    const tracked = await rpc('track_order', {
      p_token: placed.data.tracking_token,
      p_region_code: REGION_CODE,
    });
    assert(tracked.ok, `tracking failed: ${errorMessage(tracked)}`);
    assertEqual(tracked.data.status, 'cancelled', 'tracked status after cancel');

    const again = await rpc('cancel_order_by_token', {
      p_token: placed.data.tracking_token,
      p_region_code: REGION_CODE,
    });
    expectFunctionError(again, 'ORDER_NOT_CANCELLABLE', 'second cancel');

    return `#${placed.data.short_code} cancelled by token`;
  });

  await run('a guest cannot cancel by order id without an account', async () => {
    const result = await rpc('cancel_order', {
      p_order_id: '00000000-0000-0000-0000-000000000000',
      p_region_code: REGION_CODE,
    });
    assert(
      result.status === 401 || result.status === 403 || result.status === 404,
      `expected a permission error, got HTTP ${result.status}`,
    );
    return `HTTP ${result.status}`;
  });
}

// ---------------------------------------------------------------------------
// Staff (merchant) checks
// ---------------------------------------------------------------------------

function requireStaff() {
  if (!staff.token) throw new Error('staff sign-in must succeed first');
  if (!staff.restaurantId) throw new Error('the invite claim must succeed first');
}

async function runStaffChecks() {
  await run(`staff account signs in (${staffEmail})`, async () => {
    const result = await http('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: { email: staffEmail, password: staffPassword },
    });

    assert(result.ok, `sign-in failed: ${errorMessage(result)}`);

    staff.token = result.data.access_token;
    staff.userId = result.data.user?.id;
    assert(staff.token && staff.userId, 'sign-in returned no session');

    return `user ${staff.userId.slice(0, 8)}…`;
  });

  await run(`invite code ${inviteCode} links the staff account`, async () => {
    if (!staff.token) return { skip: 'no staff session' };

    const result = await rpc(
      'claim_restaurant_staff',
      { p_code: inviteCode, p_region_code: REGION_CODE },
      staff.token,
    );
    assert(result.ok, `claim failed: ${errorMessage(result)}`);

    staff.restaurantId = result.data.restaurantId;
    staff.restaurantSlug = result.data.restaurantSlug;
    staff.restaurantName = result.data.restaurantName;

    return `${staff.restaurantName} (${result.data.role})`;
  });

  await run('an invite from another region is rejected', async () => {
    if (!staff.token) return { skip: 'no staff session' };

    const wrongInvite = REGION_CODE === 'ZW' ? 'KFC-DEV-01' : 'ZW-KFC-DEV-01';
    const result = await rpc(
      'claim_restaurant_staff',
      { p_code: wrongInvite, p_region_code: REGION_CODE },
      staff.token,
    );
    return expectFunctionError(result, 'REGION_MISMATCH', 'cross-region invite');
  });

  await run('the membership row is visible to the staff account', async () => {
    requireStaff();

    const result = await rest(
      `/restaurant_members?select=restaurant_id,role&user_id=eq.${staff.userId}`,
      { token: staff.token },
    );
    assert(result.ok, `HTTP ${result.status}`);
    assert(
      (result.data ?? []).some((row) => row.restaurant_id === staff.restaurantId),
      'membership row missing',
    );

    return `${result.data.length} membership(s)`;
  });

  await run('staff can read their restaurant menu item for the test order', async () => {
    requireStaff();

    const result = await rest(
      `/menu_items?select=id,slug,name,base_price_ngwee&restaurant_id=eq.${staff.restaurantId}` +
        `&is_available=eq.true&limit=1`,
    );
    assert(result.ok, `HTTP ${result.status}`);
    assert((result.data ?? []).length > 0, 'the restaurant has no available items');

    staff.item = result.data[0];
    staff.groups = await loadGroups(staff.item.id);
    staff.plan = planSelections(staff.item, staff.groups);

    return `${staff.item.name}`;
  });

  await run('staff can pause new orders and the server enforces it', async () => {
    requireStaff();
    const settings = await loadSettings(staff.restaurantId);
    assert(settings, 'restaurant settings row missing');

    const patch = (value) =>
      rpc(
        'update_restaurant_settings',
        {
          p_restaurant_id: staff.restaurantId,
          p_region_code: REGION_CODE,
          p_is_accepting_orders: value,
        },
        staff.token,
      );

    const paused = await patch(false);
    assert(paused.ok, `could not pause: ${errorMessage(paused)}`);

    if (!staff.originalSettings) staff.originalSettings = settings;

    try {
      const blocked = await rpc(
        'place_order',
        orderPayload({
          slug: staff.restaurantSlug,
          items: [{ itemSlug: staff.item.slug, quantity: 1, optionKeys: [] }],
        }),
      );
      expectFunctionError(blocked, 'RESTAURANT_PAUSED', 'paused restaurant');
    } finally {
      const resumed = await patch(true);
      assert(resumed.ok, `could not resume: ${errorMessage(resumed)}`);
    }

    return 'blocked while paused, resumed afterwards';
  });

  await run('staff can turn auto-accept off so new orders wait for a human', async () => {
    requireStaff();

    const result = await rpc(
      'update_restaurant_settings',
      {
        p_restaurant_id: staff.restaurantId,
        p_region_code: REGION_CODE,
        p_auto_accept: false,
        p_is_accepting_orders: true,
      },
      staff.token,
    );
    assert(result.ok, `HTTP ${result.status}: ${errorMessage(result)}`);
    const settings = await loadSettings(staff.restaurantId);
    assertEqual(settings?.auto_accept, false, 'auto_accept flag');

    return 'auto-accept disabled';
  });

  await run('staff can tune prep time, accept deadline, and re-alert cadence', async () => {
    requireStaff();
    const original = staff.originalSettings ?? (await loadSettings(staff.restaurantId));
    assert(original, 'restaurant settings row missing');
    if (!staff.originalSettings) staff.originalSettings = original;

    const patch = (payload) =>
      rpc(
        'update_restaurant_settings',
        {
          p_restaurant_id: staff.restaurantId,
          p_region_code: REGION_CODE,
          ...payload,
        },
        staff.token,
      );

    const updated = await patch({
      p_prep_time_minutes: 30,
      p_accept_deadline_seconds: 240,
      p_re_alert_every_seconds: 90,
    });
    assert(updated.ok, `could not update timing settings: ${errorMessage(updated)}`);

    try {
      const saved = await loadSettings(staff.restaurantId);
      assertEqual(saved?.prep_time_minutes, 30, 'prep_time_minutes');
      assertEqual(saved?.accept_deadline_seconds, 240, 'accept_deadline_seconds');
      assertEqual(saved?.re_alert_every_seconds, 90, 're_alert_every_seconds');

      expectFunctionError(
        await patch({ p_prep_time_minutes: 0 }),
        'INVALID_PREP_TIME',
        'prep time below minimum',
      );
      expectFunctionError(
        await patch({ p_accept_deadline_seconds: 20 }),
        'INVALID_ACCEPT_DEADLINE',
        'deadline below minimum',
      );
      expectFunctionError(
        await patch({ p_re_alert_every_seconds: 5 }),
        'INVALID_RE_ALERT',
        're-alert below minimum',
      );
      expectFunctionError(
        await patch({ p_accept_deadline_seconds: 60, p_re_alert_every_seconds: 60 }),
        'RE_ALERT_AFTER_DEADLINE',
        're-alert not shorter than deadline',
      );

      return 'timing settings saved; invalid ranges rejected';
    } finally {
      const restored = await patch({
        p_prep_time_minutes: original.prep_time_minutes,
        p_accept_deadline_seconds: original.accept_deadline_seconds,
        p_re_alert_every_seconds: original.re_alert_every_seconds,
      });
      assert(restored.ok, `could not restore timing settings: ${errorMessage(restored)}`);
    }
  });

  await run('settings changes from another region are rejected', async () => {
    requireStaff();
    const wrongRegion = REGION_CODE === 'ZW' ? 'ZM' : 'ZW';
    const result = await rpc(
      'update_restaurant_settings',
      {
        p_restaurant_id: staff.restaurantId,
        p_region_code: wrongRegion,
        p_is_accepting_orders: false,
      },
      staff.token,
    );
    return expectFunctionError(result, 'REGION_MISMATCH', 'cross-region settings');
  });

  await run('a customer order lands in the staff queue as "placed"', async () => {
    requireStaff();

    const placed = await rpc(
      'place_order',
      orderPayload({
        slug: staff.restaurantSlug,
        idempotencyKey: `verify-staff-${Date.now().toString(36)}`,
        items: [
          {
            itemSlug: staff.item.slug,
            quantity: 1,
            optionKeys: optionKeys(staff.plan.picks),
            note: 'Staff flow check',
          },
        ],
      }),
    );
    assert(placed.ok, `place_order failed: ${errorMessage(placed)}`);
    assertEqual(placed.data.status, 'placed', 'status (auto-accept is off)');
    assertEqual(placed.data.accepted_at, null, 'accepted_at');

    const queue = await rest(
      `/orders?select=id,short_code,status&restaurant_id=eq.${staff.restaurantId}` +
        `&status=in.(placed,accepted,preparing,ready)&id=eq.${placed.data.id}`,
      { token: staff.token },
    );
    assert(queue.ok, `queue query failed: HTTP ${queue.status}`);
    assertEqual(queue.data?.length, 1, 'queue rows for the new order');

    staff.order = placed.data;
    return `#${placed.data.short_code} in queue`;
  });

  await run('a signed-in account can claim its guest order', async () => {
    requireStaff();
    assert(staff.order?.tracking_token, 'the queue order carries no tracking token');

    const claimed = await rpc(
      'claim_order',
      { p_token: staff.order.tracking_token, p_region_code: REGION_CODE },
      staff.token,
    );
    assert(claimed.ok, `claim failed: ${errorMessage(claimed)}`);
    assertEqual(claimed.data.id, staff.order.id, 'claimed order id');
    assertEqual(claimed.data.status, staff.order.status, 'claimed order status');

    const again = await rpc(
      'claim_order',
      { p_token: staff.order.tracking_token, p_region_code: REGION_CODE },
      staff.token,
    );
    assert(again.ok, `repeating the claim failed: ${errorMessage(again)}`);
    assertEqual(again.data.id, staff.order.id, 'repeat claim order id');

    return `#${claimed.data.short_code} linked to the account`;
  });

  await run('claiming from another region is rejected', async () => {
    requireStaff();
    const wrongRegion = REGION_CODE === 'ZW' ? 'ZM' : 'ZW';
    const result = await rpc(
      'claim_order',
      { p_token: staff.order.tracking_token, p_region_code: wrongRegion },
      staff.token,
    );
    return expectFunctionError(result, 'REGION_MISMATCH', 'cross-region claim');
  });

  await run('queue access from another region is rejected', async () => {
    requireStaff();
    const wrongRegion = REGION_CODE === 'ZW' ? 'ZM' : 'ZW';
    const result = await rpc(
      'get_merchant_queue',
      {
        p_restaurant_id: staff.restaurantId,
        p_region_code: wrongRegion,
      },
      staff.token,
    );
    return expectFunctionError(result, 'REGION_MISMATCH', 'cross-region queue');
  });

  await run('merchant order detail uses the active region', async () => {
    requireStaff();
    assert(staff.order, 'the queue check must succeed first');

    const result = await rpc(
      'get_merchant_order',
      {
        p_order_id: staff.order.id,
        p_region_code: REGION_CODE,
      },
      staff.token,
    );
    assert(result.ok, `order detail failed: ${errorMessage(result)}`);
    assertEqual(result.data.id, staff.order.id, 'order detail id');

    return `#${result.data.short_code} detail loaded`;
  });

  await run('merchant order detail rejects another region', async () => {
    requireStaff();
    assert(staff.order, 'the queue check must succeed first');

    const wrongRegion = REGION_CODE === 'ZW' ? 'ZM' : 'ZW';
    const result = await rpc(
      'get_merchant_order',
      {
        p_order_id: staff.order.id,
        p_region_code: wrongRegion,
      },
      staff.token,
    );
    return expectFunctionError(result, 'REGION_MISMATCH', 'cross-region order detail');
  });

  await run('illegal status jumps are refused', async () => {
    requireStaff();
    assert(staff.order, 'the queue check must succeed first');

    const result = await rpc(
      'advance_order_status',
      { p_order_id: staff.order.id, p_next: 'ready', p_region_code: REGION_CODE },
      staff.token,
    );
    return expectFunctionError(result, 'INVALID_TRANSITION', 'placed -> ready');
  });

  await run('status changes from another region are rejected', async () => {
    requireStaff();
    assert(staff.order, 'the queue check must succeed first');

    const wrongRegion = REGION_CODE === 'ZW' ? 'ZM' : 'ZW';
    const result = await rpc(
      'advance_order_status',
      {
        p_order_id: staff.order.id,
        p_next: 'accepted',
        p_region_code: wrongRegion,
      },
      staff.token,
    );
    return expectFunctionError(result, 'REGION_MISMATCH', 'cross-region status change');
  });

  await run('an order cannot be completed before it is ready', async () => {
    requireStaff();

    const result = await rpc(
      'advance_order_status',
      {
        p_order_id: staff.order.id,
        p_next: 'completed',
        p_region_code: REGION_CODE,
      },
      staff.token,
    );
    return expectFunctionError(result, 'INVALID_TRANSITION', 'placed -> completed');
  });

  await run('rejecting without a reason is refused', async () => {
    requireStaff();

    const result = await rpc(
      'advance_order_status',
      {
        p_order_id: staff.order.id,
        p_next: 'rejected',
        p_region_code: REGION_CODE,
      },
      staff.token,
    );
    return expectFunctionError(result, 'REASON_REQUIRED', 'reject without reason');
  });

  await run('staff can accept, prepare and mark the order ready', async () => {
    requireStaff();

    const advance = async (next) => {
      const result = await rpc(
        'advance_order_status',
        {
          p_order_id: staff.order.id,
          p_next: next,
          p_region_code: REGION_CODE,
        },
        staff.token,
      );
      assert(result.ok, `${next} failed: ${errorMessage(result)}`);
      assertEqual(result.data.status, next, `status after ${next}`);
      staff.order = result.data;
    };

    await advance('accepted');
    assert(staff.order.accepted_at, 'accepted_at must be set');
    assert(staff.order.estimated_ready_at, 'estimated_ready_at must be set');

    await advance('preparing');
    await advance('ready');
    assert(staff.order.ready_at, 'ready_at must be set');

    return `#${staff.order.short_code} reached ready at ${new Date(staff.order.ready_at).toISOString()}`;
  });

  await run('the customer cannot cancel once the kitchen has started', async () => {
    requireStaff();

    const result = await rpc(
      'cancel_order',
      {
        p_order_id: staff.order.id,
        p_region_code: REGION_CODE,
        p_reason: 'Too late (automated check)',
      },
      staff.token,
    );
    return expectFunctionError(result, 'ORDER_NOT_CANCELLABLE', 'cancel a ready order');
  });

  await run('the customer tracking token follows kitchen progress', async () => {
    requireStaff();
    assert(staff.order?.tracking_token, 'the queue order carries no tracking token');

    const tracked = await rpc('track_order', {
      p_token: staff.order.tracking_token,
      p_region_code: REGION_CODE,
    });
    assert(tracked.ok, `track_order failed: ${errorMessage(tracked)}`);
    assertEqual(tracked.data.id, staff.order.id, 'tracked order id');
    assertEqual(tracked.data.status, 'ready', 'tracked status');
    assert(tracked.data.ready_at, 'tracked ready_at');

    return `#${tracked.data.short_code} ready for the customer`;
  });

  await run('a ready order cannot move backwards', async () => {
    requireStaff();

    const result = await rpc(
      'advance_order_status',
      {
        p_order_id: staff.order.id,
        p_next: 'accepted',
        p_region_code: REGION_CODE,
      },
      staff.token,
    );
    return expectFunctionError(result, 'INVALID_TRANSITION', 'ready -> accepted');
  });

  await run('handing over a ready order completes it and clears the queue', async () => {
    requireStaff();

    const completed = await rpc(
      'advance_order_status',
      {
        p_order_id: staff.order.id,
        p_next: 'completed',
        p_region_code: REGION_CODE,
      },
      staff.token,
    );
    assert(completed.ok, `completing failed: ${errorMessage(completed)}`);
    assertEqual(completed.data.status, 'completed', 'status');
    assert(completed.data.completed_at, 'completed_at must be set');
    staff.order = completed.data;

    const queue = await rest(
      `/orders?select=id&restaurant_id=eq.${staff.restaurantId}&id=eq.${staff.order.id}` +
        `&status=in.(placed,accepted,preparing,ready)`,
      { token: staff.token },
    );
    assert(queue.ok, `queue query failed: HTTP ${queue.status}`);
    assertEqual(queue.data?.length, 0, 'completed order still in the active queue');

    return `#${staff.order.short_code} handed over at ${new Date(
      staff.order.completed_at,
    ).toISOString()}`;
  });

  await run('a completed order cannot move again', async () => {
    requireStaff();

    const result = await rpc(
      'advance_order_status',
      {
        p_order_id: staff.order.id,
        p_next: 'ready',
        p_region_code: REGION_CODE,
      },
      staff.token,
    );
    return expectFunctionError(result, 'INVALID_TRANSITION', 'completed -> ready');
  });

  await run('the customer tracking token shows the handover', async () => {
    requireStaff();

    const tracked = await rpc('track_order', {
      p_token: staff.order.tracking_token,
      p_region_code: REGION_CODE,
    });
    assert(tracked.ok, `track_order failed: ${errorMessage(tracked)}`);
    assertEqual(tracked.data.status, 'completed', 'tracked status');
    assert(tracked.data.completed_at, 'tracked completed_at');

    return `#${tracked.data.short_code} complete for the customer`;
  });

  await run('rejecting with a reason closes the order and clears the queue', async () => {
    requireStaff();

    const placed = await rpc(
      'place_order',
      orderPayload({
        slug: staff.restaurantSlug,
        idempotencyKey: `verify-reject-${Date.now().toString(36)}`,
        items: [{ itemSlug: staff.item.slug, quantity: 1, optionKeys: optionKeys(staff.plan.picks) }],
      }),
    );
    assert(placed.ok, `place_order failed: ${errorMessage(placed)}`);
    assertEqual(placed.data.status, 'placed', 'new order status');

    const rejected = await rpc(
      'advance_order_status',
      {
        p_order_id: placed.data.id,
        p_next: 'rejected',
        p_note: 'Out of stock (automated check)',
        p_region_code: REGION_CODE,
      },
      staff.token,
    );
    assert(rejected.ok, `reject failed: ${errorMessage(rejected)}`);
    assertEqual(rejected.data.status, 'rejected', 'status');
    assertEqual(
      rejected.data.rejection_reason,
      'Out of stock (automated check)',
      'rejection reason',
    );

    const queue = await rest(
      `/orders?select=id&restaurant_id=eq.${staff.restaurantId}&id=eq.${placed.data.id}` +
        `&status=in.(placed,accepted,preparing,ready)`,
      { token: staff.token },
    );
    assert(queue.ok, `queue query failed: HTTP ${queue.status}`);
    assertEqual(queue.data?.length, 0, 'rejected order still in the active queue');

    const tracked = await rpc('track_order', {
      p_token: placed.data.tracking_token,
      p_region_code: REGION_CODE,
    });
    assert(tracked.ok, `track_order failed: ${errorMessage(tracked)}`);
    assertEqual(tracked.data.status, 'rejected', 'tracked status');
    assertEqual(
      tracked.data.rejection_reason,
      'Out of stock (automated check)',
      'tracked rejection reason',
    );

    return `#${placed.data.short_code} rejected`;
  });

  await run('staff-triggered expiry leaves fresh orders alone', async () => {
    requireStaff();

    const placed = await rpc(
      'place_order',
      orderPayload({
        slug: staff.restaurantSlug,
        idempotencyKey: `verify-expiry-${Date.now().toString(36)}`,
        items: [{ itemSlug: staff.item.slug, quantity: 1, optionKeys: optionKeys(staff.plan.picks) }],
      }),
    );
    assert(placed.ok, `place_order failed: ${errorMessage(placed)}`);
    assertEqual(placed.data.status, 'placed', 'fresh order status');

    const expired = await rpc(
      'expire_my_restaurant_orders',
      { p_region_code: REGION_CODE },
      staff.token,
    );
    assert(expired.ok, `expiry failed: ${errorMessage(expired)}`);
    assert(typeof expired.data === 'number', 'expiry must return a count');

    const still = await rest(`/orders?select=status&id=eq.${placed.data.id}`, {
      token: staff.token,
    });
    assert(still.ok, `order query failed: HTTP ${still.status}`);
    assertEqual(still.data?.[0]?.status, 'placed', 'fresh order expired too early');

    // Close it so the queue does not keep an unaccepted test order around.
    const rejected = await rpc(
      'advance_order_status',
      {
        p_order_id: placed.data.id,
        p_next: 'rejected',
        p_note: 'Automated expiry check',
        p_region_code: REGION_CODE,
      },
      staff.token,
    );
    assert(rejected.ok, `cleanup reject failed: ${errorMessage(rejected)}`);

    return `fresh order stayed placed while expiry ran`;
  });

  await run('anonymous clients cannot trigger expiry', async () => {
    const result = await rpc('expire_my_restaurant_orders', {
      p_region_code: REGION_CODE,
    });
    assertEqual(result.ok, false, 'anonymous expiry call must fail');
    return `HTTP ${result.status}`;
  });

  await run('another restaurant cannot be read or advanced', async () => {
    requireStaff();

    const otherRestaurants = await rest(
      `/restaurants?select=id&region_code=eq.${REGION_CODE}` +
        `&id=neq.${staff.restaurantId}&is_active=eq.true&limit=1`,
    );
    const other = (otherRestaurants.data ?? [])[0];

    if (!other) return { skip: 'no second restaurant found in this region' };

    const otherMenu = await rest(
      `/menu_items?select=id,slug,base_price_ngwee&restaurant_id=eq.${other.id}` +
        `&region_code=eq.${REGION_CODE}&is_available=eq.true&limit=1`,
    );
    if (!(otherMenu.data ?? []).length) return { skip: 'the other restaurant has no items' };

    const otherInfo = await rest(
      `/restaurants?select=slug&id=eq.${other.id}`,
    );
    const otherSlug = otherInfo.data?.[0]?.slug;
    if (!otherSlug) return { skip: 'could not resolve the other restaurant slug' };

    const otherItem = otherMenu.data[0];
    const otherGroups = await loadGroups(otherItem.id);
    const otherPlan = planSelections(otherItem, otherGroups);

    const placed = await rpc(
      'place_order',
      orderPayload({
        slug: otherSlug,
        idempotencyKey: `verify-other-${Date.now().toString(36)}`,
        items: [
          {
            itemSlug: otherItem.slug,
            quantity: 1,
            optionKeys: optionKeys(otherPlan.picks),
          },
        ],
      }),
    );
    assert(placed.ok, `place_order at the other restaurant failed: ${errorMessage(placed)}`);

    const read = await rest(
      `/orders?select=id&id=eq.${placed.data.id}`,
      { token: staff.token },
    );
    assert(read.ok, `cross-restaurant read failed: HTTP ${read.status}`);
    assertEqual(read.data?.length, 0, 'staff could read another restaurant order');

    const advance = await rpc(
      'advance_order_status',
      {
        p_order_id: placed.data.id,
        p_next: 'accepted',
        p_region_code: REGION_CODE,
      },
      staff.token,
    );
    expectFunctionError(advance, 'NOT_AUTHORISED', 'cross-restaurant advance');

    const cancel = await rpc(
      'cancel_order',
      {
        p_order_id: placed.data.id,
        p_region_code: REGION_CODE,
        p_reason: 'Not mine (automated check)',
      },
      staff.token,
    );
    expectFunctionError(cancel, 'NOT_AUTHORISED_ORDER', 'cancelling a guest order');

    return `#${placed.data.short_code} at ${otherSlug} stayed invisible`;
  });

  await run('a signed-in customer order is linked to their account', async () => {
    requireStaff();

    const placed = await rpc(
      'place_order',
      orderPayload({
        slug: staff.restaurantSlug,
        idempotencyKey: `verify-history-${Date.now().toString(36)}`,
        items: [
          {
            itemSlug: staff.item.slug,
            quantity: 1,
            optionKeys: optionKeys(staff.plan.picks),
          },
        ],
      }),
      staff.token,
    );
    assert(placed.ok, `place_order failed: ${errorMessage(placed)}`);

    const history = await rest(
      `/orders?select=id,status,customer_id&id=eq.${placed.data.id}`,
      { token: staff.token },
    );
    assert(history.ok, `history query failed: HTTP ${history.status}`);
    assertEqual(history.data?.length, 1, 'history rows for the new order');
    assertEqual(history.data[0].customer_id, staff.userId, 'order owner');

    const cancelled = await rpc(
      'cancel_order',
      {
        p_order_id: placed.data.id,
        p_region_code: REGION_CODE,
        p_reason: 'History check cleanup',
      },
      staff.token,
    );
    assert(cancelled.ok, `cleanup cancel failed: ${errorMessage(cancelled)}`);

    return `#${placed.data.short_code} owned by ${staff.userId.slice(0, 8)}…`;
  });

  await run('a saved address stays inside its own region', async () => {
    requireStaff();
    const wrongRegion = REGION_CODE === 'ZW' ? 'ZM' : 'ZW';
    const label = `Verify ${Date.now().toString(36)}`;

    const saved = await rpc(
      'save_customer_address',
      {
        p_address_id: null,
        p_region_code: REGION_CODE,
        p_label: label,
        p_address: '12 Verify Close (automated check)',
        p_landmark: null,
        p_is_default: false,
      },
      staff.token,
    );
    assert(saved.ok, `save failed: ${errorMessage(saved)}`);
    assert(saved.data?.id, 'save returned no address id');

    const listed = await rpc(
      'get_customer_addresses',
      { p_region_code: REGION_CODE },
      staff.token,
    );
    assert(listed.ok, `list failed: ${errorMessage(listed)}`);
    assert(
      (listed.data ?? []).some((row) => row.id === saved.data.id),
      'the saved address is missing from its region',
    );

    const elsewhere = await rpc(
      'get_customer_addresses',
      { p_region_code: wrongRegion },
      staff.token,
    );
    assert(elsewhere.ok, `cross-region list failed: ${errorMessage(elsewhere)}`);
    assert(
      !(elsewhere.data ?? []).some((row) => row.id === saved.data.id),
      'the address leaked into another region',
    );

    const foreign = await rpc(
      'save_customer_address',
      {
        p_address_id: '11111111-1111-1111-1111-111111111111',
        p_region_code: REGION_CODE,
        p_label: label,
        p_address: 'Someone else address',
      },
      staff.token,
    );
    expectFunctionError(foreign, 'ADDRESS_NOT_FOUND', 'updating a foreign address');

    const removed = await rpc(
      'delete_customer_address',
      { p_address_id: saved.data.id, p_region_code: REGION_CODE },
      staff.token,
    );
    assert(removed.ok, `delete failed: ${errorMessage(removed)}`);
    assertEqual(removed.data, true, 'delete result');

    const after = await rpc(
      'get_customer_addresses',
      { p_region_code: REGION_CODE },
      staff.token,
    );
    assert(after.ok, `post-delete list failed: ${errorMessage(after)}`);
    assert(
      !(after.data ?? []).some((row) => row.id === saved.data.id),
      'the deleted address is still listed',
    );

    return `${label} created, region-scoped and deleted`;
  });

  await run('anonymous callers cannot read saved addresses', async () => {
    const result = await rpc('get_customer_addresses', { p_region_code: REGION_CODE });
    assert(
      result.status === 401 || result.status === 403 || result.status === 404,
      `expected a permission error, got HTTP ${result.status}`,
    );
    return `HTTP ${result.status}`;
  });

  await run('a full kitchen refuses new orders instead of stacking them', async () => {
    requireStaff();
    const original = await loadSettings(staff.restaurantId);
    assert(original?.max_active_orders, 'the capacity setting is missing');

    const queue = await rpc(
      'get_merchant_queue',
      { p_restaurant_id: staff.restaurantId, p_region_code: REGION_CODE },
      staff.token,
    );
    assert(queue.ok, `queue read failed: ${errorMessage(queue)}`);
    if ((queue.data ?? []).length > 0) {
      return { skip: 'the test kitchen still has active orders from an earlier run' };
    }

    const setCapacity = (value) =>
      rpc(
        'update_restaurant_settings',
        {
          p_restaurant_id: staff.restaurantId,
          p_region_code: REGION_CODE,
          p_max_active_orders: value,
        },
        staff.token,
      );

    const placedAt = (tag) =>
      rpc(
        'place_order',
        orderPayload({
          slug: staff.restaurantSlug,
          idempotencyKey: `verify-capacity-${tag}-${Date.now().toString(36)}`,
          items: [
            {
              itemSlug: staff.item.slug,
              quantity: 1,
              optionKeys: optionKeys(staff.plan.picks),
            },
          ],
        }),
        staff.token,
      );

    const lowered = await setCapacity(1);
    assert(lowered.ok, `could not lower capacity: ${errorMessage(lowered)}`);

    try {
      const first = await placedAt('a');
      assert(first.ok, `first order failed: ${errorMessage(first)}`);

      const blocked = await placedAt('b');
      expectFunctionError(blocked, 'RESTAURANT_AT_CAPACITY', 'over-capacity order');

      const cancelled = await rpc(
        'cancel_order',
        {
          p_order_id: first.data.id,
          p_region_code: REGION_CODE,
          p_reason: 'Capacity check cleanup',
        },
        staff.token,
      );
      assert(cancelled.ok, `capacity cleanup cancel failed: ${errorMessage(cancelled)}`);
      assertEqual(cancelled.data.status, 'cancelled', 'capacity order status');

      const retried = await placedAt('c');
      assert(retried.ok, `order after freeing capacity failed: ${errorMessage(retried)}`);

      const cleanup = await rpc(
        'cancel_order',
        {
          p_order_id: retried.data.id,
          p_region_code: REGION_CODE,
          p_reason: 'Capacity check cleanup',
        },
        staff.token,
      );
      assert(cleanup.ok, `second capacity cleanup failed: ${errorMessage(cleanup)}`);

      return 'blocked at the ceiling, accepted again after a cancellation';
    } finally {
      const restored = await setCapacity(original.max_active_orders);
      assert(restored.ok, `could not restore capacity: ${errorMessage(restored)}`);
    }
  });

  await run('staff can register, refresh, and remove a device push token', async () => {
    requireStaff();

    const registered = await rpc(
      'register_push_token',
      {
        p_expo_token: TEST_PUSH_TOKEN,
        p_platform: 'android',
        p_device_label: 'verify-orders',
      },
      staff.token,
    );
    assert(registered.ok, `register failed: ${errorMessage(registered)}`);

    const refreshed = await rpc(
      'register_push_token',
      {
        p_expo_token: TEST_PUSH_TOKEN,
        p_platform: 'android',
        p_device_label: 'verify-orders',
      },
      staff.token,
    );
    assert(refreshed.ok, `refresh failed: ${errorMessage(refreshed)}`);

    const removed = await rpc(
      'unregister_push_token',
      { p_expo_token: TEST_PUSH_TOKEN },
      staff.token,
    );
    assert(removed.ok, `unregister failed: ${errorMessage(removed)}`);

    return 'registered, refreshed, removed';
  });

  await run('restaurant settings are restored to their seeded values', async () => {
    requireStaff();
    if (!staff.originalSettings) return { skip: 'original settings were never captured' };

    const result = await rpc(
      'update_restaurant_settings',
      {
        p_restaurant_id: staff.restaurantId,
        p_region_code: REGION_CODE,
        p_is_accepting_orders: staff.originalSettings.is_accepting_orders,
        p_auto_accept: staff.originalSettings.auto_accept,
        p_prep_time_minutes: staff.originalSettings.prep_time_minutes,
        p_accept_deadline_seconds: staff.originalSettings.accept_deadline_seconds,
        p_re_alert_every_seconds: staff.originalSettings.re_alert_every_seconds,
      },
      staff.token,
    );

    assert(result.ok, `HTTP ${result.status}: ${errorMessage(result)}`);
    const restored = await loadSettings(staff.restaurantId);
    assertEqual(
      restored?.is_accepting_orders,
      staff.originalSettings.is_accepting_orders,
      'is_accepting_orders',
    );
    assertEqual(restored?.auto_accept, staff.originalSettings.auto_accept, 'auto_accept');
    assertEqual(
      restored?.max_active_orders,
      staff.originalSettings.max_active_orders,
      'max_active_orders',
    );
    assertEqual(
      restored?.prep_time_minutes,
      staff.originalSettings.prep_time_minutes,
      'prep_time_minutes',
    );
    assertEqual(
      restored?.accept_deadline_seconds,
      staff.originalSettings.accept_deadline_seconds,
      'accept_deadline_seconds',
    );
    assertEqual(
      restored?.re_alert_every_seconds,
      staff.originalSettings.re_alert_every_seconds,
      're_alert_every_seconds',
    );

    return `accepting=${staff.originalSettings.is_accepting_orders}, auto_accept=${staff.originalSettings.auto_accept}, capacity=${staff.originalSettings.max_active_orders}, prep=${staff.originalSettings.prep_time_minutes}, deadline=${staff.originalSettings.accept_deadline_seconds}, re-alert=${staff.originalSettings.re_alert_every_seconds}`;
  });
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function preflight() {
  const result = await rest('/restaurant_settings?select=restaurant_id&limit=1');

  if (result.status === 404) {
    console.error(
      'The orders schema is not installed on this project yet.\n\n' +
        'Run these in the Supabase SQL editor, in order, then run this check again:\n' +
        '  1. supabase/migrations/20261210000000_orders_and_merchant.sql\n' +
        '  2. supabase/seed.sql\n' +
        '  3. supabase/dev-staff.sql        (needed for --staff)\n',
    );
    return false;
  }

  if (!result.ok) {
    console.error(`Cannot read the orders schema: HTTP ${result.status} ${errorMessage(result)}`);
    return false;
  }

  // Settings are seeded, not created by the migration. Without them every
  // checkout check fails for a reason that is hard to guess from the output.
  if ((result.data ?? []).length === 0) {
    console.error(
      'The orders tables exist, but no restaurant has operational settings yet.\n\n' +
        'Apply the seed data in the Supabase SQL editor, then run this check again:\n' +
        '  supabase/seed.sql\n',
    );
    if (withStaff) {
      console.error('\nThe seed also creates the development invite code KFC-DEV-01.');
    }
    return false;
  }

  return true;
}

console.log(`QuickEats order verification -> ${SUPABASE_URL}`);
console.log(withStaff ? 'Mode: customer + staff' : 'Mode: customer only (pass --staff for the kitchen flow)');
console.log('');

if (await preflight()) {
  await runAnonymousChecks();

  if (withStaff) {
    await runStaffChecks();
  }

  let passed = 0;
  let failed = 0;
  let skipped = 0;

  for (const check of checks) {
    const tag = check.status === 'pass' ? 'PASS' : check.status === 'skip' ? 'SKIP' : 'FAIL';
    if (check.status === 'pass') passed += 1;
    else if (check.status === 'skip') skipped += 1;
    else failed += 1;

    console.log(`[${tag}] ${check.name}`);
    if (check.detail) console.log(`       ${check.detail}`);
  }

  console.log('');
  console.log(`${passed} passed, ${failed} failed, ${skipped} skipped`);

  if (state.target?.order) {
    console.log(`\nTest order #${state.target.order.short_code} (${state.target.order.status}).`);
  }

  console.log(
    "\nThese checks create real rows labelled '[verify] automated check'.\n" +
      'Clean them up in the Supabase SQL editor with:\n' +
      "  delete from public.orders where delivery_notes like '[verify]%';",
  );

  process.exitCode = failed > 0 ? 1 : 0;
} else {
  process.exitCode = 1;
}
