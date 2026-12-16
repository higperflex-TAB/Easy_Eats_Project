import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { activeRegionCode } from '../config/regions';
import {
  advanceOrderStatus,
  describeOrderError,
  fetchOrder,
} from '../data/orderRepository';
import type { Order, OrderStatus } from '../data/orderTypes';
import { formatPhoneDisplay } from '../lib/phone';
import {
  formatClock,
  formatElapsed,
  formatKwacha,
  merchantColors,
  OrderActions,
  StatusPill,
} from './merchant/shared';

function Step({
  label,
  at,
  done,
}: {
  label: string;
  at: string | null;
  done: boolean;
}) {
  return (
    <View style={styles.stepRow}>
      <View style={[styles.stepDot, done && styles.stepDotDone]}>
        {done ? <Text style={styles.stepCheck}>✓</Text> : null}
      </View>
      <View style={styles.stepCopy}>
        <Text style={[styles.stepLabel, !done && styles.stepLabelMuted]}>{label}</Text>
        <Text style={styles.stepTime}>{at ? formatClock(at) : 'Pending'}</Text>
      </View>
    </View>
  );
}

export default function MerchantOrderDetailScreen({ orderId }: { orderId: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const load = useCallback(
    () =>
      fetchOrder(orderId, activeRegionCode)
        .then((next) => {
          setOrder(next);
          setError(null);
        })
        .catch((loadError: unknown) => {
          setError(describeOrderError(loadError));
        })
        .finally(() => {
          setLoading(false);
        }),
    [orderId],
  );

  useEffect(() => {
    void load();
    const poll = setInterval(() => {
      void load();
    }, 15000);
    return () => clearInterval(poll);
  }, [load]);

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/merchant');
    }
  };

  const advance = async (next: OrderStatus, note?: string) => {
    if (!order) return;
    setPending(true);
    setNotice(null);

    try {
      setOrder(await advanceOrderStatus(order.id, next, activeRegionCode, note));
    } catch (advanceError) {
      setNotice(describeOrderError(advanceError));
      void load();
    } finally {
      setPending(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Pressable accessibilityLabel="Back to queue" onPress={goBack} style={styles.backButton}>
          <Text style={styles.backGlyph}>‹</Text>
        </Pressable>
        <Text style={styles.headerTitle}>Order details</Text>
        {order ? (
          <Text style={styles.headerCode}>#{order.shortCode}</Text>
        ) : (
          <View style={styles.headerCodePlaceholder} />
        )}
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={merchantColors.red} />
        </View>
      ) : error || !order ? (
        <View style={styles.centered}>
          <Text style={styles.emptyTitle}>Order unavailable</Text>
          <Text style={styles.emptyCopy}>{error ?? 'This order could not be loaded.'}</Text>
          <Pressable accessibilityRole="button" onPress={goBack} style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Back to queue</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: 32 + insets.bottom }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.summaryCard}>
            <View style={styles.summaryTopRow}>
              <StatusPill status={order.status} />
              <Text style={styles.elapsed}>{formatElapsed(order.placedAt, now)}</Text>
            </View>
            <Text style={styles.summaryTotal}>{formatKwacha(order.totalNgwee)}</Text>
            <Text style={styles.summaryMeta}>
              Placed {formatClock(order.placedAt)}
              {order.estimatedReadyAt ? ` · target ready ${formatClock(order.estimatedReadyAt)}` : ''}
            </Text>
            {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}
            <OrderActions
              order={order}
              pending={pending}
              onAdvance={(next, note) => void advance(next, note)}
              onError={setNotice}
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Items</Text>
            {order.items.map((item) => (
              <View key={item.id} style={styles.itemRow}>
                <Text style={styles.itemQuantity}>{item.quantity}×</Text>
                <View style={styles.itemCopy}>
                  <Text style={styles.itemName}>{item.itemName}</Text>
                  {item.options.map((option) => (
                    <Text key={`${option.groupKey}:${option.optionKey}`} style={styles.itemOption}>
                      {option.groupTitle}: {option.label}
                      {option.priceDeltaNgwee > 0
                        ? ` (+${formatKwacha(option.priceDeltaNgwee)})`
                        : option.priceDeltaNgwee < 0
                          ? ` (−${formatKwacha(Math.abs(option.priceDeltaNgwee))})`
                          : ''}
                    </Text>
                  ))}
                  {item.note ? <Text style={styles.itemNote}>Note: {item.note}</Text> : null}
                </View>
                <Text style={styles.itemPrice}>{formatKwacha(item.lineTotalNgwee)}</Text>
              </View>
            ))}

            <View style={styles.divider} />
            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>Subtotal</Text>
              <Text style={styles.priceValue}>{formatKwacha(order.subtotalNgwee)}</Text>
            </View>
            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>Delivery</Text>
              <Text style={styles.priceValue}>{formatKwacha(order.deliveryFeeNgwee)}</Text>
            </View>
            <View style={styles.priceRow}>
              <Text style={styles.totalLabel}>Total</Text>
              <Text style={styles.totalLabel}>{formatKwacha(order.totalNgwee)}</Text>
            </View>
            <Text style={styles.paymentNote}>
              {order.paymentMethod === 'cash' ? 'Cash on delivery' : order.paymentMethod} ·{' '}
              {order.paymentStatus === 'paid' ? 'paid' : 'payment pending'}
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Drop-off</Text>
            <Text style={styles.customerName}>
              {order.customerName ?? 'Guest checkout'}
            </Text>
            {order.customerPhone ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Call ${formatPhoneDisplay(order.customerPhone) ?? order.customerPhone}`}
                onPress={() => {
                  void Linking.openURL(`tel:${order.customerPhone}`).catch(() => {
                    setNotice('This device cannot place the call. Dial the number manually.');
                  });
                }}
                style={({ pressed }) => [styles.callRow, pressed && styles.callRowPressed]}
                hitSlop={6}
              >
                <Text style={styles.callGlyph}>✆</Text>
                <Text style={styles.callText}>
                  {formatPhoneDisplay(order.customerPhone) ?? order.customerPhone}
                </Text>
              </Pressable>
            ) : (
              <Text style={styles.customerMeta}>No phone shared yet</Text>
            )}
            <Text style={styles.address}>{order.deliveryAddress}</Text>
            {order.deliveryNotes ? (
              <Text style={styles.addressNote}>Note: {order.deliveryNotes}</Text>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Progress</Text>
            <Step label="Order placed" at={order.placedAt} done />
            <Step label="Accepted" at={order.acceptedAt} done={Boolean(order.acceptedAt)} />
            <Step
              label="Ready for courier"
              at={order.readyAt}
              done={Boolean(order.readyAt)}
            />
            <Step
              label="Handed over"
              at={order.completedAt}
              done={Boolean(order.completedAt)}
            />
            {order.status === 'rejected' ? (
              <Text style={styles.rejectedText}>
                Rejected{order.rejectionReason ? `: ${order.rejectionReason}` : ''}
              </Text>
            ) : null}
            {order.status === 'expired' ? (
              <Text style={styles.rejectedText}>Expired before the kitchen responded.</Text>
            ) : null}
          </View>

          <Text style={styles.prototypeNote}>
            Courier assignment, customer live tracking, and payment capture are
            not connected in this milestone.
          </Text>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: merchantColors.canvas },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: merchantColors.white,
    borderWidth: 1,
    borderColor: merchantColors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backGlyph: { fontSize: 26, color: merchantColors.ink, marginTop: -3 },
  headerTitle: { flex: 1, fontSize: 20, fontWeight: '800', color: merchantColors.ink },
  headerCode: { fontSize: 14, fontWeight: '800', color: merchantColors.muted, letterSpacing: 0.5 },
  headerCodePlaceholder: { width: 46 },
  content: { paddingHorizontal: 16, paddingTop: 4, gap: 14 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: merchantColors.ink },
  emptyCopy: { fontSize: 13, color: merchantColors.muted, textAlign: 'center' },
  secondaryButton: {
    minHeight: 46,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: merchantColors.line,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: { fontSize: 14, fontWeight: '600', color: merchantColors.ink },
  summaryCard: {
    backgroundColor: merchantColors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: merchantColors.line,
    padding: 16,
  },
  summaryTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  elapsed: {
    fontSize: 14,
    fontWeight: '700',
    color: merchantColors.muted,
    fontVariant: ['tabular-nums'],
  },
  summaryTotal: { marginTop: 10, fontSize: 26, fontWeight: '800', color: merchantColors.ink },
  summaryMeta: { marginTop: 4, fontSize: 12, color: merchantColors.muted },
  noticeText: { marginTop: 10, fontSize: 13, color: merchantColors.redDark, lineHeight: 18 },
  card: {
    backgroundColor: merchantColors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: merchantColors.line,
    padding: 16,
    gap: 8,
  },
  cardTitle: { fontSize: 16, fontWeight: '800', color: merchantColors.ink, marginBottom: 2 },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 6 },
  itemQuantity: { fontSize: 14, fontWeight: '800', color: merchantColors.ink, width: 26 },
  itemCopy: { flex: 1, gap: 2 },
  itemName: { fontSize: 14, fontWeight: '700', color: merchantColors.ink },
  itemOption: { fontSize: 12, color: merchantColors.muted },
  itemNote: { fontSize: 12, color: merchantColors.redDark },
  itemPrice: { fontSize: 14, fontWeight: '700', color: merchantColors.ink },
  divider: { height: 1, backgroundColor: merchantColors.line, marginVertical: 8 },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between' },
  priceLabel: { fontSize: 13, color: merchantColors.muted },
  priceValue: { fontSize: 13, color: merchantColors.ink, fontWeight: '600' },
  totalLabel: { fontSize: 16, fontWeight: '800', color: merchantColors.ink },
  paymentNote: { marginTop: 6, fontSize: 12, color: merchantColors.muted },
  customerName: { fontSize: 15, fontWeight: '700', color: merchantColors.ink },
  customerMeta: { fontSize: 13, color: merchantColors.muted },
  callRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 7,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: merchantColors.line,
    backgroundColor: merchantColors.canvas,
  },
  callRowPressed: { opacity: 0.7 },
  callGlyph: { fontSize: 17, color: merchantColors.redDark },
  callText: {
    fontSize: 14,
    fontWeight: '700',
    color: merchantColors.ink,
    fontVariant: ['tabular-nums'],
  },
  address: { fontSize: 14, color: merchantColors.ink },
  addressNote: { fontSize: 13, color: merchantColors.redDark },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 5 },
  stepDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: merchantColors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotDone: { backgroundColor: merchantColors.success, borderColor: merchantColors.success },
  stepCheck: { color: merchantColors.white, fontSize: 12, fontWeight: '800' },
  stepCopy: { flex: 1 },
  stepLabel: { fontSize: 14, fontWeight: '600', color: merchantColors.ink },
  stepLabelMuted: { color: merchantColors.muted },
  stepTime: { fontSize: 12, color: merchantColors.muted },
  rejectedText: { marginTop: 8, fontSize: 13, color: merchantColors.error, fontWeight: '600' },
  prototypeNote: {
    fontSize: 12,
    color: merchantColors.muted,
    lineHeight: 18,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
});
