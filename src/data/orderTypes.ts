import type { RegionCode } from '../config/regions';

export type OrderStatus =
  | 'placed'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'rejected'
  | 'cancelled'
  | 'expired';

export const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  'placed',
  'accepted',
  'preparing',
  'ready',
];

export type OrderOptionSnapshot = {
  groupKey: string;
  groupTitle: string;
  optionKey: string;
  label: string;
  priceDeltaNgwee: number;
};

export type OrderItem = {
  id: string;
  itemSlug: string;
  itemName: string;
  quantity: number;
  unitPriceNgwee: number;
  lineTotalNgwee: number;
  options: OrderOptionSnapshot[];
  note: string | null;
};

export type Order = {
  id: string;
  shortCode: string;
  status: OrderStatus;
  regionCode: RegionCode;
  restaurantId: string;
  restaurantSlug: string;
  restaurantName: string;
  subtotalNgwee: number;
  deliveryFeeNgwee: number;
  totalNgwee: number;
  paymentMethod: 'cash' | 'card' | 'mobile_money';
  paymentStatus: 'pending' | 'paid' | 'refunded';
  customerName: string | null;
  customerPhone: string | null;
  deliveryAddress: string;
  deliveryNotes: string | null;
  placedAt: string;
  estimatedReadyAt: string | null;
  acceptedAt: string | null;
  readyAt: string | null;
  completedAt: string | null;
  rejectionReason: string | null;
  trackingToken: string | null;
  items: OrderItem[];
};

export type RestaurantSettings = {
  isAcceptingOrders: boolean;
  autoAccept: boolean;
  acceptDeadlineSeconds: number;
  prepTimeMinutes: number;
  reAlertEverySeconds: number;
  maxActiveOrders: number;
  notificationSound: boolean;
  deliveryFeeNgwee: number;
};

export type MerchantMembership = {
  regionCode: RegionCode;
  restaurantId: string;
  restaurantSlug: string;
  restaurantName: string;
  role: 'owner' | 'manager' | 'staff';
  settings: RestaurantSettings | null;
};

export type PlaceOrderInput = {
  regionCode: RegionCode;
  restaurantSlug: string;
  items: {
    itemSlug: string;
    quantity: number;
    optionKeys: string[];
    note?: string;
  }[];
  deliveryAddress: string;
  customerName?: string;
  customerPhone?: string;
  deliveryNotes?: string;
  paymentMethod?: 'cash' | 'card' | 'mobile_money';
  idempotencyKey?: string;
};

