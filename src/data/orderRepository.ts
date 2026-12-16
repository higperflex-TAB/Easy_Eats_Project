import { merchantSupabase, supabase } from '../lib/supabase';
import type { RegionCode } from '../config/regions';
import {
  type MerchantMembership,
  type Order,
  type OrderItem,
  type OrderOptionSnapshot,
  type OrderStatus,
  type PlaceOrderInput,
  type RestaurantSettings,
} from './orderTypes';

export class OrderError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'OrderError';
    this.code = code;
  }
}

type RawOrderItem = {
  id: string;
  item_slug: string;
  item_name: string;
  quantity: number;
  unit_price_ngwee: number;
  line_total_ngwee: number;
  options_snapshot: OrderOptionSnapshot[] | null;
  note: string | null;
  sort_order: number;
};

type RawOrder = {
  id: string;
  short_code: string;
  status: OrderStatus;
  restaurant_id: string;
  subtotal_ngwee: number;
  delivery_fee_ngwee: number;
  total_ngwee: number;
  payment_method: Order['paymentMethod'];
  payment_status: Order['paymentStatus'];
  customer_name: string | null;
  customer_phone: string | null;
  delivery_address: string;
  delivery_notes: string | null;
  placed_at: string;
  estimated_ready_at: string | null;
  accepted_at: string | null;
  ready_at: string | null;
  completed_at: string | null;
  rejection_reason: string | null;
  tracking_token?: string | null;
  restaurants?:
    | { slug: string; name: string; region_code: RegionCode }
    | { slug: string; name: string; region_code: RegionCode }[]
    | null;
  order_items?: RawOrderItem[] | null;
};

function requireClient() {
  if (!supabase) {
    throw new OrderError('NOT_CONFIGURED', 'Live orders need Supabase configuration.');
  }
  return supabase;
}

/**
 * Staff calls read the merchant session, not the customer session, so a staff
 * sign-in and a customer sign-in can coexist on one device.
 */
function requireMerchantClient() {
  if (!merchantSupabase) {
    throw new OrderError('NOT_CONFIGURED', 'The restaurant portal needs Supabase configuration.');
  }
  return merchantSupabase;
}

/** Supabase raises `MESSAGE` or `MESSAGE:detail`; keep the machine code. */
function toOrderError(error: unknown) {
  if (error instanceof OrderError) return error;

  const raw =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message: unknown }).message)
      : 'Something went wrong while talking to the orders service.';

  const [code] = raw.split(':');
  return new OrderError(code.trim(), raw);
}

export function describeOrderError(error: unknown) {
  if (!(error instanceof OrderError)) {
    return 'Something went wrong. Please try again.';
  }

  const detail = error.message.includes(':')
    ? error.message.slice(error.message.indexOf(':') + 1)
    : '';

  switch (error.code) {
    case 'NOT_CONFIGURED':
      return 'Live orders need the Supabase connection to be configured.';
    case 'RESTAURANT_PAUSED':
      return 'This restaurant has paused new orders. Try again shortly.';
    case 'RESTAURANT_NOT_FOUND':
      return 'This restaurant is not accepting orders right now.';
    case 'ITEM_UNAVAILABLE':
      return `${detail || 'An item'} is no longer available. Remove it and try again.`;
    case 'INVALID_OPTION':
    case 'MISSING_REQUIRED_OPTION':
      return 'One of the customizations is no longer valid. Re-open the item and choose again.';
    case 'EMPTY_CART':
      return 'Your cart is empty.';
    case 'MISSING_ADDRESS':
      return 'Add a delivery address before checking out.';
    case 'NOT_AUTHENTICATED':
      return 'Sign in to continue.';
    case 'NOT_AUTHORISED':
    case 'NOT_AUTHORISED_ORDER':
      return 'This account is not linked to that restaurant.';
    case 'INVALID_TRANSITION':
      return 'This order changed in another device. The queue has been refreshed.';
    case 'REASON_REQUIRED':
      return 'Add a short reason before rejecting the order.';
    case 'ORDER_NOT_FOUND':
      return 'That order no longer exists.';
    case 'ORDER_NOT_CANCELLABLE':
      return 'The kitchen has already started cooking, so this order can no longer be cancelled.';
    case 'ORDER_ALREADY_CLAIMED':
      return 'That order is already linked to a different account.';
    case 'RESTAURANT_AT_CAPACITY':
      return 'This kitchen is at capacity right now. Try again in a few minutes.';
    case 'INVALID_MAX_ACTIVE_ORDERS':
      return 'Kitchen capacity must be between 1 and 500 orders.';
    case 'INVALID_PREP_TIME':
      return 'Prep time must be between 1 and 240 minutes.';
    case 'INVALID_ACCEPT_DEADLINE':
      return 'The acceptance deadline must be between 30 seconds and 60 minutes.';
    case 'INVALID_RE_ALERT':
      return 'The re-alert interval must be between 15 and 900 seconds.';
    case 'RE_ALERT_AFTER_DEADLINE':
      return 'The re-alert interval must be shorter than the acceptance deadline.';
    case 'REGION_MISMATCH':
      return 'This order belongs to a different region. Switch region and try again.';
    case 'INVALID_IDEMPOTENCY_KEY':
      return 'The checkout request was rejected. Go back to the cart and try again.';
    case 'INVALID_INVITE_CODE':
      return 'That invite code is not valid or has expired.';
    case 'INVALID_QUANTITY':
      return 'One of the quantities is outside the allowed range.';
    case 'INVALID_PHONE':
      return 'That phone number cannot be used for delivery. Check it and try again.';
    default:
      return 'Something went wrong. Please try again.';
  }
}

function mapRestaurant(
  value: RawOrder['restaurants'],
): { slug: string; name: string; region_code: RegionCode } | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function mapOrderItem(row: RawOrderItem): OrderItem {
  return {
    id: row.id,
    itemSlug: row.item_slug,
    itemName: row.item_name,
    quantity: row.quantity,
    unitPriceNgwee: row.unit_price_ngwee,
    lineTotalNgwee: row.line_total_ngwee,
    options: row.options_snapshot ?? [],
    note: row.note,
  };
}

export function mapOrderRow(row: RawOrder): Order {
  const restaurant = mapRestaurant(row.restaurants);

  return {
    id: row.id,
    shortCode: row.short_code,
    status: row.status,
    regionCode: restaurant?.region_code ?? 'ZM',
    restaurantId: row.restaurant_id,
    restaurantSlug: restaurant?.slug ?? '',
    restaurantName: restaurant?.name ?? 'Restaurant',
    subtotalNgwee: row.subtotal_ngwee,
    deliveryFeeNgwee: row.delivery_fee_ngwee,
    totalNgwee: row.total_ngwee,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    deliveryAddress: row.delivery_address,
    deliveryNotes: row.delivery_notes,
    placedAt: row.placed_at,
    estimatedReadyAt: row.estimated_ready_at,
    acceptedAt: row.accepted_at,
    readyAt: row.ready_at,
    completedAt: row.completed_at ?? null,
    rejectionReason: row.rejection_reason,
    trackingToken: row.tracking_token ?? null,
    items: (row.order_items ?? [])
      .slice()
      .sort((left, right) => left.sort_order - right.sort_order)
      .map(mapOrderItem),
  };
}

/** Maps the jsonb payload returned by place_order()/advance_order_status(). */
function mapOrderPayload(payload: unknown): Order {
  const data = (payload ?? {}) as Record<string, unknown>;
  const items = Array.isArray(data.items) ? (data.items as Record<string, unknown>[]) : [];

  return {
    id: String(data.id ?? ''),
    shortCode: String(data.short_code ?? ''),
    status: (data.status ?? 'placed') as OrderStatus,
    regionCode: (data.region_code ?? 'ZM') as RegionCode,
    restaurantId: String(data.restaurant_id ?? ''),
    restaurantSlug: String(data.restaurant_slug ?? ''),
    restaurantName: String(data.restaurant_name ?? 'Restaurant'),
    subtotalNgwee: Number(data.subtotal_ngwee ?? 0),
    deliveryFeeNgwee: Number(data.delivery_fee_ngwee ?? 0),
    totalNgwee: Number(data.total_ngwee ?? 0),
    paymentMethod: (data.payment_method ?? 'cash') as Order['paymentMethod'],
    paymentStatus: (data.payment_status ?? 'pending') as Order['paymentStatus'],
    customerName: (data.customer_name as string | null) ?? null,
    customerPhone: (data.customer_phone as string | null) ?? null,
    deliveryAddress: String(data.delivery_address ?? ''),
    deliveryNotes: (data.delivery_notes as string | null) ?? null,
    placedAt: String(data.placed_at ?? new Date().toISOString()),
    estimatedReadyAt: (data.estimated_ready_at as string | null) ?? null,
    acceptedAt: (data.accepted_at as string | null) ?? null,
    readyAt: (data.ready_at as string | null) ?? null,
    completedAt: (data.completed_at as string | null) ?? null,
    rejectionReason: (data.rejection_reason as string | null) ?? null,
    trackingToken: (data.tracking_token as string | null) ?? null,
    items: items.map((item) => ({
      id: String(item.id ?? ''),
      itemSlug: String(item.item_slug ?? ''),
      itemName: String(item.item_name ?? ''),
      quantity: Number(item.quantity ?? 0),
      unitPriceNgwee: Number(item.unit_price_ngwee ?? 0),
      lineTotalNgwee: Number(item.line_total_ngwee ?? 0),
      options: Array.isArray(item.options)
        ? (item.options as OrderOptionSnapshot[])
        : [],
      note: (item.note as string | null) ?? null,
    })),
  };
}

export async function placeOrder(input: PlaceOrderInput): Promise<Order> {
  const client = requireClient();

  const { data, error } = await client.rpc('place_order', {
    p_restaurant_slug: input.restaurantSlug,
    p_items: input.items.map((item) => ({
      itemSlug: item.itemSlug,
      quantity: item.quantity,
      optionKeys: item.optionKeys,
      note: item.note ?? '',
    })),
    p_delivery_address: input.deliveryAddress,
    p_customer_name: input.customerName ?? null,
    p_customer_phone: input.customerPhone ?? null,
    p_delivery_notes: input.deliveryNotes ?? null,
    p_payment_method: input.paymentMethod ?? 'cash',
    p_idempotency_key: input.idempotencyKey ?? null,
    p_region_code: input.regionCode,
  });

  if (error) throw toOrderError(error);
  return mapOrderPayload(data);
}

export async function fetchMerchantQueue(
  restaurantId: string,
  regionCode: RegionCode,
): Promise<Order[]> {
  const client = requireMerchantClient();

  const { data, error } = await client.rpc('get_merchant_queue', {
    p_restaurant_id: restaurantId,
    p_region_code: regionCode,
  });

  if (error) throw toOrderError(error);
  if (!Array.isArray(data)) {
    throw new OrderError('INVALID_QUEUE_RESPONSE', 'The restaurant queue response was invalid.');
  }
  return data.map(mapOrderPayload);
}

export async function fetchCustomerOrders(
  customerId: string,
  regionCode: RegionCode,
): Promise<Order[]> {
  const client = requireClient();

  const { data, error } = await client
    .from('orders')
    .select(
      `
        id,
        short_code,
        status,
        restaurant_id,
        subtotal_ngwee,
        delivery_fee_ngwee,
        total_ngwee,
        payment_method,
        payment_status,
        customer_name,
        customer_phone,
        delivery_address,
        delivery_notes,
        placed_at,
        estimated_ready_at,
        accepted_at,
        ready_at,
        completed_at,
        rejection_reason,
        tracking_token,
        restaurants!inner (slug, name, region_code),
        order_items (
          id,
          item_slug,
          item_name,
          quantity,
          unit_price_ngwee,
          line_total_ngwee,
          options_snapshot,
          note,
          sort_order
        )
      `,
    )
    .eq('customer_id', customerId)
    .eq('restaurants.region_code', regionCode)
    .order('placed_at', { ascending: false })
    .limit(50);

  if (error) throw toOrderError(error);

  return ((data ?? []) as unknown as RawOrder[])
    .filter((row) => {
      const restaurant = Array.isArray(row.restaurants)
        ? row.restaurants[0]
        : row.restaurants;
      return restaurant?.region_code === regionCode;
    })
    .map(mapOrderRow);
}

export async function fetchOrder(orderId: string, regionCode: RegionCode): Promise<Order> {
  const client = requireMerchantClient();

  const { data, error } = await client.rpc('get_merchant_order', {
    p_order_id: orderId,
    p_region_code: regionCode,
  });

  if (error) throw toOrderError(error);
  return mapOrderPayload(data);
}

/**
 * Reads one order with its private tracking token. This is the only way a guest
 * can follow an order; the orders table itself stays closed to anonymous clients.
 */
export async function trackOrder(token: string, regionCode: RegionCode): Promise<Order> {
  const client = requireClient();

  const { data, error } = await client.rpc('track_order', {
    p_token: token,
    p_region_code: regionCode,
  });

  if (error) throw toOrderError(error);
  return mapOrderPayload(data);
}

export async function advanceOrderStatus(
  orderId: string,
  next: OrderStatus,
  regionCode: RegionCode,
  note?: string,
): Promise<Order> {
  const client = requireMerchantClient();

  const { data, error } = await client.rpc('advance_order_status', {
    p_order_id: orderId,
    p_next: next,
    p_note: note ?? null,
    p_region_code: regionCode,
  });

  if (error) throw toOrderError(error);
  return mapOrderPayload(data);
}

/**
 * Cancels an order the signed-in customer owns. The server only allows this
 * while the order is placed or accepted; once cooking starts it is refused.
 */
export async function cancelOrder(
  orderId: string,
  regionCode: RegionCode,
  reason?: string,
): Promise<Order> {
  const client = requireClient();

  const { data, error } = await client.rpc('cancel_order', {
    p_order_id: orderId,
    p_region_code: regionCode,
    p_reason: reason ?? null,
  });

  if (error) throw toOrderError(error);
  return mapOrderPayload(data);
}

/** Cancels a guest order using the private tracking token saved at checkout. */
export async function cancelOrderByToken(
  token: string,
  regionCode: RegionCode,
  reason?: string,
): Promise<Order> {
  const client = requireClient();

  const { data, error } = await client.rpc('cancel_order_by_token', {
    p_token: token,
    p_region_code: regionCode,
    p_reason: reason ?? null,
  });

  if (error) throw toOrderError(error);
  return mapOrderPayload(data);
}

/**
 * Links a guest order to the signed-in account, so order history includes the
 * order that was placed before the account existed.
 */
export async function claimOrder(token: string, regionCode: RegionCode): Promise<Order> {
  const client = requireClient();

  const { data, error } = await client.rpc('claim_order', {
    p_token: token,
    p_region_code: regionCode,
  });

  if (error) throw toOrderError(error);
  return mapOrderPayload(data);
}

function mapSettings(row: Record<string, unknown> | null | undefined): RestaurantSettings | null {
  if (!row) return null;
  return {
    isAcceptingOrders: Boolean(row.is_accepting_orders),
    autoAccept: Boolean(row.auto_accept),
    acceptDeadlineSeconds: Number(row.accept_deadline_seconds ?? 180),
    prepTimeMinutes: Number(row.prep_time_minutes ?? 20),
    reAlertEverySeconds: Number(row.re_alert_every_seconds ?? 60),
    maxActiveOrders: Number(row.max_active_orders ?? 20),
    notificationSound: Boolean(row.notification_sound),
    deliveryFeeNgwee: Number(row.delivery_fee_ngwee ?? 1500),
  };
}

type RawMembership = {
  role: MerchantMembership['role'];
  restaurant_id: string;
  restaurants:
    | {
        slug: string;
        name: string;
        region_code: RegionCode;
        restaurant_settings:
          | Record<string, unknown>
          | Record<string, unknown>[]
          | null;
      }
    | {
        slug: string;
        name: string;
        region_code: RegionCode;
        restaurant_settings:
          | Record<string, unknown>
          | Record<string, unknown>[]
          | null;
      }[]
    | null;
};

export async function fetchMemberships(): Promise<MerchantMembership[]> {
  const client = requireMerchantClient();

  const { data, error } = await client
    .from('restaurant_members')
    .select(
      `
        role,
        restaurant_id,
        restaurants (
          slug,
          name,
          region_code,
          restaurant_settings (
            is_accepting_orders,
            auto_accept,
            accept_deadline_seconds,
            prep_time_minutes,
            re_alert_every_seconds,
            max_active_orders,
            notification_sound,
            delivery_fee_ngwee
          )
        )
      `,
    );

  if (error) throw toOrderError(error);

  return ((data ?? []) as unknown as RawMembership[]).flatMap((row) => {
    const restaurant = Array.isArray(row.restaurants) ? row.restaurants[0] : row.restaurants;
    if (!restaurant) return [];

    const settings = Array.isArray(restaurant.restaurant_settings)
      ? restaurant.restaurant_settings[0]
      : restaurant.restaurant_settings;

    return [
      {
        regionCode: restaurant.region_code,
        restaurantId: row.restaurant_id,
        restaurantSlug: restaurant.slug,
        restaurantName: restaurant.name,
        role: row.role,
        settings: mapSettings(settings ?? null),
      },
    ];
  });
}

export async function claimStaffInvite(code: string, regionCode: RegionCode) {
  const client = requireMerchantClient();

  const { data, error } = await client.rpc('claim_restaurant_staff', {
    p_code: code,
    p_region_code: regionCode,
  });

  if (error) throw toOrderError(error);
  return data as {
    restaurantId: string;
    restaurantSlug: string;
    restaurantName: string;
    role: MerchantMembership['role'];
  };
}

export async function updateRestaurantSettings(
  restaurantId: string,
  regionCode: RegionCode,
  patch: Partial<
    Pick<
      RestaurantSettings,
      | 'isAcceptingOrders'
      | 'autoAccept'
      | 'prepTimeMinutes'
      | 'acceptDeadlineSeconds'
      | 'reAlertEverySeconds'
      | 'maxActiveOrders'
      | 'notificationSound'
    >
  >,
) {
  const client = requireMerchantClient();

  const { error } = await client.rpc('update_restaurant_settings', {
    p_restaurant_id: restaurantId,
    p_region_code: regionCode,
    p_is_accepting_orders: patch.isAcceptingOrders ?? null,
    p_notification_sound: patch.notificationSound ?? null,
    p_auto_accept: patch.autoAccept ?? null,
    p_max_active_orders: patch.maxActiveOrders ?? null,
    p_prep_time_minutes: patch.prepTimeMinutes ?? null,
    p_accept_deadline_seconds: patch.acceptDeadlineSeconds ?? null,
    p_re_alert_every_seconds: patch.reAlertEverySeconds ?? null,
  });

  if (error) throw toOrderError(error);
}

export type OrderChangeHandler = (orderId: string | null) => void;

/** Subscribes to restaurant order changes. Returns an unsubscribe function. */
export function subscribeToRestaurantOrders(
  restaurantId: string,
  regionCode: RegionCode,
  onChange: OrderChangeHandler,
): () => void {
  const client = merchantSupabase;
  if (!client) return () => {};

  const channel = client
    .channel(`merchant-orders:${regionCode}:${restaurantId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'orders',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      (payload) => {
        const record = payload.new as { id?: string } | null;
        onChange(record?.id ?? null);
      },
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}
