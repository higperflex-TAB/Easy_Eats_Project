import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { formatCurrency } from '../../config/regions';
import type { Order, OrderStatus } from '../../data/orderTypes';
import { colors } from '../../theme';

export const merchantColors = colors;

export function formatKwacha(ngwee: number) {
  return formatCurrency(ngwee / 100);
}

export function formatElapsed(fromIso: string, now: number) {
  const started = new Date(fromIso).getTime();
  const totalSeconds = Math.max(0, Math.floor((now - started) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    return `${hours}h ${String(minutes % 60).padStart(2, '0')}m`;
  }

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatClock(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

const statusLabels: Record<OrderStatus, string> = {
  placed: 'New',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready',
  completed: 'Completed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

export function StatusPill({ status }: { status: OrderStatus }) {
  const emphasized = status === 'placed';
  const dark = status === 'ready';

  return (
    <View
      style={[
        styles.pill,
        emphasized && styles.pillNew,
        dark && styles.pillDark,
      ]}
    >
      <Text
        style={[
          styles.pillText,
          emphasized && styles.pillTextNew,
          dark && styles.pillTextDark,
        ]}
      >
        {statusLabels[status]}
      </Text>
    </View>
  );
}

export function nextActionFor(status: OrderStatus): { next: OrderStatus; label: string } | null {
  switch (status) {
    case 'placed':
      return { next: 'accepted', label: 'Accept order' };
    case 'accepted':
      return { next: 'preparing', label: 'Start preparing' };
    case 'preparing':
      return { next: 'ready', label: 'Mark ready' };
    case 'ready':
      return { next: 'completed', label: 'Handed over' };
    default:
      return null;
  }
}

const rejectReasons = [
  'Out of stock',
  'Too busy right now',
  'Closing soon',
  'Cannot deliver here',
];

export function OrderActions({
  order,
  pending,
  onAdvance,
  onError,
}: {
  order: Order;
  pending: boolean;
  onAdvance: (next: OrderStatus, note?: string) => void;
  onError: (message: string) => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const action = nextActionFor(order.status);
  const canReject = order.status === 'placed' || order.status === 'accepted';

  if (!action && !canReject) {
    return order.status === 'completed' ? (
      <Text style={styles.readyNote}>Handed over. This order is complete.</Text>
    ) : null;
  }

  return (
    <View style={styles.actions}>
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: pending }}
          disabled={pending}
          onPress={() => onAdvance(action.next)}
          style={({ pressed }) => [
            styles.primary,
            pending && styles.disabled,
            pressed && !pending && styles.pressed,
          ]}
        >
          <Text style={styles.primaryText}>{pending ? 'Updating…' : action.label}</Text>
        </Pressable>
      ) : null}

      {order.status === 'ready' ? (
        <Text style={styles.readyNote}>Only press this once the food has left the counter.</Text>
      ) : null}

      {canReject && !rejecting ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setRejecting(true)}
          style={({ pressed }) => [styles.rejectLink, pressed && styles.pressed]}
        >
          <Text style={styles.rejectLinkText}>Reject</Text>
        </Pressable>
      ) : null}

      {canReject && rejecting ? (
        <View style={styles.rejectPanel}>
          <Text style={styles.rejectTitle}>Why reject this order?</Text>
          <View style={styles.reasonChips}>
            {rejectReasons.map((option) => (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityState={{ selected: reason === option }}
                onPress={() => setReason(option)}
                style={[styles.reasonChip, reason === option && styles.reasonChipSelected]}
              >
                <Text
                  style={[
                    styles.reasonChipText,
                    reason === option && styles.reasonChipTextSelected,
                  ]}
                >
                  {option}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="Or type a reason for the customer"
            placeholderTextColor={merchantColors.muted}
            maxLength={160}
            style={styles.reasonInput}
            accessibilityLabel="Rejection reason"
          />
          <View style={styles.rejectButtons}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setRejecting(false);
                setReason('');
              }}
              style={styles.secondary}
            >
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={pending}
              onPress={() => {
                if (!reason.trim()) {
                  onError('Choose or type a reason before rejecting.');
                  return;
                }
                onAdvance('rejected', reason.trim());
              }}
              style={({ pressed }) => [
                styles.rejectButton,
                (pending || !reason.trim()) && styles.disabled,
                pressed && !pending && styles.pressed,
              ]}
            >
              <Text style={styles.rejectButtonText}>Reject order</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: merchantColors.line,
  },
  pillNew: { backgroundColor: merchantColors.paleRed },
  pillDark: { backgroundColor: merchantColors.ink },
  pillText: {
    color: merchantColors.ink,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  pillTextNew: { color: merchantColors.redDark },
  pillTextDark: { color: merchantColors.white },
  actions: { gap: 10, marginTop: 14 },
  primary: {
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: merchantColors.red,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  primaryText: { color: merchantColors.white, fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
  rejectLink: { alignSelf: 'flex-start', paddingVertical: 6 },
  rejectLinkText: { color: merchantColors.redDark, fontSize: 14, fontWeight: '600' },
  rejectPanel: {
    backgroundColor: merchantColors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: merchantColors.line,
    padding: 12,
    gap: 10,
  },
  rejectTitle: { color: merchantColors.ink, fontSize: 14, fontWeight: '700' },
  reasonChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  reasonChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: merchantColors.line,
    backgroundColor: merchantColors.canvas,
  },
  reasonChipSelected: {
    borderColor: merchantColors.redDark,
    backgroundColor: merchantColors.paleRed,
  },
  reasonChipText: { color: merchantColors.muted, fontSize: 13, fontWeight: '600' },
  reasonChipTextSelected: { color: merchantColors.redDark },
  reasonInput: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: merchantColors.line,
    backgroundColor: merchantColors.canvas,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: merchantColors.ink,
  },
  rejectButtons: { flexDirection: 'row', gap: 10 },
  secondary: {
    flex: 1,
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: merchantColors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: merchantColors.ink, fontSize: 14, fontWeight: '600' },
  rejectButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 999,
    backgroundColor: merchantColors.redDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectButtonText: { color: merchantColors.white, fontSize: 14, fontWeight: '700' },
  readyNote: {
    marginTop: 14,
    color: merchantColors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
});
