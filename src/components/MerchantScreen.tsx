import { useAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  Vibration,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMerchant, friendlyAuthMessage } from '../context/MerchantContext';
import {
  advanceOrderStatus,
  describeOrderError,
  fetchMerchantQueue,
  subscribeToRestaurantOrders,
  updateRestaurantSettings,
} from '../data/orderRepository';
import { ACTIVE_ORDER_STATUSES, type MerchantMembership, type Order, type OrderStatus, type RestaurantSettings } from '../data/orderTypes';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  clearNotificationBadge,
  registerMerchantPushToken,
} from '../lib/pushNotifications';
import {
  formatClock,
  formatElapsed,
  formatKwacha,
  merchantColors,
  OrderActions,
  StatusPill,
} from './merchant/shared';

function orderSummary(order: Order) {
  return order.items
    .map((item) => `${item.quantity}× ${item.itemName}`)
    .join(', ');
}

function isActive(status: OrderStatus) {
  return ACTIVE_ORDER_STATUSES.includes(status);
}

type TimingForm = {
  prepTimeMinutes: string;
  acceptDeadlineSeconds: string;
  reAlertEverySeconds: string;
  maxActiveOrders: string;
};

function parseWholeNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function NumberSetting({
  label,
  hint,
  value,
  unit,
  onChangeText,
  editable,
}: {
  label: string;
  hint: string;
  value: string;
  unit: string;
  onChangeText: (value: string) => void;
  editable: boolean;
}) {
  return (
    <View style={styles.settingRow}>
      <View style={styles.settingCopy}>
        <Text style={styles.settingLabel}>{label}</Text>
        <Text style={styles.settingHint}>{hint}</Text>
      </View>
      <View style={styles.numberField}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          keyboardType="number-pad"
          maxLength={4}
          editable={editable}
          accessibilityLabel={label}
          style={styles.numberInput}
        />
        <Text style={styles.numberUnit}>{unit}</Text>
      </View>
    </View>
  );
}

function AuthCard() {
  const { signIn, signUp } = useMerchant();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;

    if (!email.trim() || !password) {
      setError('Enter the staff email and password.');
      return;
    }

    setBusy(true);
    setError(null);
    setMessage(null);

    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else {
        const result = await signUp(email, password);
        if (result.needsConfirmation) {
          setMessage(
            'Account created. Confirm the email link, then switch to Sign in.',
          );
        }
      }
    } catch (submitError) {
      setError(friendlyAuthMessage(submitError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Restaurant sign in</Text>
      <Text style={styles.cardCopy}>
        Staff accounts are separate from the customer app. Use the email and
        password for your restaurant, then enter your kitchen invite code.
      </Text>

      <View style={styles.modeRow}>
        {(
          [
            { key: 'signin', label: 'Sign in' },
            { key: 'signup', label: 'Create account' },
          ] as const
        ).map((option) => (
          <Pressable
            key={option.key}
            accessibilityRole="button"
            accessibilityState={{ selected: mode === option.key }}
            onPress={() => {
              setMode(option.key);
              setError(null);
              setMessage(null);
            }}
            style={[styles.modeTab, mode === option.key && styles.modeTabActive]}
          >
            <Text
              style={[styles.modeTabText, mode === option.key && styles.modeTabTextActive]}
            >
              {option.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.fieldLabel}>Staff email</Text>
      <TextInput
        value={email}
        onChangeText={setEmail}
        placeholder="manager@restaurant.com"
        placeholderTextColor={merchantColors.muted}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        accessibilityLabel="Staff email"
        style={styles.input}
      />

      <Text style={styles.fieldLabel}>Password</Text>
      <TextInput
        value={password}
        onChangeText={setPassword}
        placeholder="Your password"
        placeholderTextColor={merchantColors.muted}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="password"
        accessibilityLabel="Password"
        onSubmitEditing={() => void submit()}
        style={styles.input}
      />

      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {message ? <Text style={styles.successText}>{message}</Text> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={() => void submit()}
        style={({ pressed }) => [
          styles.primaryWide,
          busy && styles.disabled,
          pressed && !busy && styles.pressed,
        ]}
      >
        <Text style={styles.primaryWideText}>
          {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create staff account'}
        </Text>
      </Pressable>
    </View>
  );
}

function ClaimCard() {
  const { claimInvite, signOut, session } = useMerchant();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);

    try {
      await claimInvite(code);
    } catch (claimError) {
      setError(describeOrderError(claimError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Link your restaurant</Text>
      <Text style={styles.cardCopy}>
        Signed in as {session?.user?.email ?? 'staff account'}. Enter the invite
        code for the restaurant you work with.
      </Text>

      <Text style={styles.fieldLabel}>Kitchen invite code</Text>
      <TextInput
        value={code}
        onChangeText={(value) => setCode(value.toUpperCase())}
        placeholder="KFC-DEV-01"
        placeholderTextColor={merchantColors.muted}
        autoCapitalize="characters"
        autoCorrect={false}
        accessibilityLabel="Kitchen invite code"
        onSubmitEditing={() => void submit()}
        style={styles.input}
      />

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={() => void submit()}
        style={({ pressed }) => [
          styles.primaryWide,
          busy && styles.disabled,
          pressed && !busy && styles.pressed,
        ]}
      >
        <Text style={styles.primaryWideText}>{busy ? 'Linking…' : 'Link restaurant'}</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        onPress={() => void signOut()}
        style={({ pressed }) => [styles.secondaryWide, pressed && styles.pressed]}
      >
        <Text style={styles.secondaryWideText}>Sign out</Text>
      </Pressable>
    </View>
  );
}

function MerchantQueue({ membership }: { membership: MerchantMembership }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, signOut, membershipError, patchMembershipSettings } = useMerchant();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pushHint, setPushHint] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [soundOverride, setSoundOverride] = useState<boolean | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const soundOn = soundOverride ?? membership.settings?.notificationSound ?? true;
  const soundOnRef = useRef(soundOn);
  const knownIds = useRef<Set<string>>(new Set());
  const hasLoaded = useRef(false);
  const alertPlayer = useAudioPlayer(require('../../assets/merchant-alert.wav'));

  const savedPrep = membership.settings?.prepTimeMinutes ?? 20;
  const savedDeadline = membership.settings?.acceptDeadlineSeconds ?? 180;
  const savedReAlert = membership.settings?.reAlertEverySeconds ?? 60;
  const savedCapacity = membership.settings?.maxActiveOrders ?? 20;
  const [timingForm, setTimingForm] = useState<TimingForm>(() => ({
    prepTimeMinutes: String(savedPrep),
    acceptDeadlineSeconds: String(savedDeadline),
    reAlertEverySeconds: String(savedReAlert),
    maxActiveOrders: String(savedCapacity),
  }));
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsSaved, setSettingsSaved] = useState(false);

  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  // The kitchen device is the one that needs order pushes; use the staff
  // session, not the customer client.
  useEffect(() => {
    clearNotificationBadge();
    void registerMerchantPushToken().then((result) => {
      if (result === 'denied') {
        setPushHint(
          'Notifications are blocked. Allow them in system settings to hear new orders while the app is closed.',
        );
      } else if (result === 'unavailable') {
        setPushHint(
          'Background push needs the installed development build. This device still alerts while the portal is open.',
        );
      } else {
        setPushHint(null);
      }
    });
  }, []);

  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  // Reflect saved values after a successful save or a membership refresh, but
  // keep any other draft edits when unrelated switches change.
  useEffect(() => {
    setTimingForm({
      prepTimeMinutes: String(savedPrep),
      acceptDeadlineSeconds: String(savedDeadline),
      reAlertEverySeconds: String(savedReAlert),
      maxActiveOrders: String(savedCapacity),
    });
  }, [
    membership.restaurantId,
    savedPrep,
    savedDeadline,
    savedReAlert,
    savedCapacity,
  ]);

  const parsedTiming = {
    prepTimeMinutes: parseWholeNumber(timingForm.prepTimeMinutes),
    acceptDeadlineSeconds: parseWholeNumber(timingForm.acceptDeadlineSeconds),
    reAlertEverySeconds: parseWholeNumber(timingForm.reAlertEverySeconds),
    maxActiveOrders: parseWholeNumber(timingForm.maxActiveOrders),
  };
  const timingDirty =
    parsedTiming.prepTimeMinutes !== savedPrep ||
    parsedTiming.acceptDeadlineSeconds !== savedDeadline ||
    parsedTiming.reAlertEverySeconds !== savedReAlert ||
    parsedTiming.maxActiveOrders !== savedCapacity;

  const updateTimingField = (field: keyof TimingForm, value: string) => {
    setSettingsSaved(false);
    setSettingsError(null);
    setTimingForm((current) => ({ ...current, [field]: value }));
  };

  const saveTiming = async () => {
    if (settingsSaving) return;
    setSettingsError(null);
    setSettingsSaved(false);

    const prep = parsedTiming.prepTimeMinutes;
    if (prep === null || prep < 1 || prep > 240) {
      setSettingsError('Prep time must be between 1 and 240 minutes.');
      return;
    }

    const deadline = parsedTiming.acceptDeadlineSeconds;
    if (deadline === null || deadline < 30 || deadline > 3600) {
      setSettingsError('Acceptance deadline must be between 30 and 3600 seconds.');
      return;
    }

    const reAlert = parsedTiming.reAlertEverySeconds;
    if (reAlert === null || reAlert < 15 || reAlert > 900) {
      setSettingsError('Re-alert interval must be between 15 and 900 seconds.');
      return;
    }

    if (reAlert >= deadline) {
      setSettingsError('Re-alert interval must be shorter than the acceptance deadline.');
      return;
    }

    const capacity = parsedTiming.maxActiveOrders;
    if (capacity === null || capacity < 1 || capacity > 500) {
      setSettingsError('Capacity must be between 1 and 500 orders.');
      return;
    }

    const patch: Partial<RestaurantSettings> = {};
    if (prep !== savedPrep) patch.prepTimeMinutes = prep;
    if (deadline !== savedDeadline) patch.acceptDeadlineSeconds = deadline;
    if (reAlert !== savedReAlert) patch.reAlertEverySeconds = reAlert;
    if (capacity !== savedCapacity) patch.maxActiveOrders = capacity;
    if (Object.keys(patch).length === 0) return;

    setSettingsSaving(true);
    try {
      await updateRestaurantSettings(membership.restaurantId, membership.regionCode, patch);
      patchMembershipSettings(membership.restaurantId, patch);
      setSettingsSaved(true);
    } catch (saveError) {
      setSettingsError(describeOrderError(saveError));
    } finally {
      setSettingsSaving(false);
    }
  };

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const triggerAlert = useCallback(() => {
    Vibration.vibrate([0, 220, 120, 220]);

    if (!soundOnRef.current) return;

    try {
      void alertPlayer
        .seekTo(0)
        .then(() => alertPlayer.play())
        .catch(() => {});
    } catch {
      // Sound is best-effort: the vibration and badge still notify staff.
    }
  }, [alertPlayer]);

  const load = useCallback(
    (silent = false) =>
      fetchMerchantQueue(membership.restaurantId, membership.regionCode)
        .then((next) => {
          const appeared = next.filter((order) => !knownIds.current.has(order.id));

          next.forEach((order) => knownIds.current.add(order.id));

          if (hasLoaded.current && appeared.length > 0) {
            triggerAlert();
          }

          hasLoaded.current = true;
          setOrders(next);
          setError(null);
        })
        .catch((loadError: unknown) => {
          if (!silent) setError(describeOrderError(loadError));
        })
        .finally(() => {
          setLoading(false);
        }),
    [membership.regionCode, membership.restaurantId, triggerAlert],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const unsubscribe = subscribeToRestaurantOrders(
      membership.restaurantId,
      membership.regionCode,
      () => {
      void load(true);
      },
    );
    const poll = setInterval(() => {
      void load(true);
    }, 20000);

    return () => {
      unsubscribe();
      clearInterval(poll);
    };
  }, [load, membership.regionCode, membership.restaurantId]);

  const refresh = async () => {
    setRefreshing(true);
    setNotice(null);
    await load(true);
    setRefreshing(false);
  };

  const applyOrder = (updated: Order) => {
    setOrders((current) => {
      const next = current.filter((order) => order.id !== updated.id);
      if (!isActive(updated.status)) return next;
      return [...next, updated].sort(
        (left, right) => new Date(left.placedAt).getTime() - new Date(right.placedAt).getTime(),
      );
    });
  };

  const advance = async (order: Order, next: OrderStatus, note?: string) => {
    setPendingId(order.id);
    setNotice(null);

    try {
      const updated = await advanceOrderStatus(
        order.id,
        next,
        membership.regionCode,
        note,
      );
      applyOrder(updated);
    } catch (advanceError) {
      setNotice(describeOrderError(advanceError));
      void load(true);
    } finally {
      setPendingId(null);
    }
  };

  const toggleAccepting = async (value: boolean) => {
    setSettingsBusy(true);
    setNotice(null);
    patchMembershipSettings(membership.restaurantId, { isAcceptingOrders: value });

    try {
      await updateRestaurantSettings(
        membership.restaurantId,
        membership.regionCode,
        { isAcceptingOrders: value },
      );
    } catch (toggleError) {
      patchMembershipSettings(membership.restaurantId, { isAcceptingOrders: !value });
      setNotice(describeOrderError(toggleError));
    } finally {
      setSettingsBusy(false);
    }
  };

  const toggleSound = async (value: boolean) => {
    setSoundOverride(value);
    try {
      await updateRestaurantSettings(
        membership.restaurantId,
        membership.regionCode,
        { notificationSound: value },
      );
    } catch (toggleError) {
      setSoundOverride(!value);
      setNotice(describeOrderError(toggleError));
    }
  };

  const accepting = membership.settings?.isAcceptingOrders ?? true;
  const newCount = orders.filter((order) => order.status === 'placed').length;
  const prepMinutes = membership.settings?.prepTimeMinutes ?? 20;

  return (
    <ScrollView
      contentContainerStyle={[styles.queueContent, { paddingBottom: 32 + insets.bottom }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.queueHeading}>
        <View style={styles.queueHeadingCopy}>
          <Text style={styles.queueRestaurant}>{membership.restaurantName}</Text>
          <Text style={styles.queueSubtitle}>
            {membership.role} · target prep {prepMinutes} min
          </Text>
        </View>
        {newCount > 0 ? (
          <View style={styles.newBadge}>
            <Text style={styles.newBadgeText}>{newCount} new</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.settingsCard}>
        <View style={styles.settingRow}>
          <View style={styles.settingCopy}>
            <Text style={styles.settingLabel}>Accepting new orders</Text>
            <Text style={styles.settingHint}>
              {accepting
                ? 'Customers can place orders with you.'
                : 'Your kitchen is paused. Orders are blocked.'}
            </Text>
          </View>
          <Switch
            value={accepting}
            onValueChange={(value) => void toggleAccepting(value)}
            disabled={settingsBusy}
            trackColor={{ false: merchantColors.line, true: merchantColors.red }}
            thumbColor={merchantColors.white}
            accessibilityLabel="Accepting new orders"
          />
        </View>
        <View style={styles.settingDivider} />
        <View style={styles.settingRow}>
          <View style={styles.settingCopy}>
            <Text style={styles.settingLabel}>New-order sound</Text>
            <Text style={styles.settingHint}>Vibration always fires for new orders.</Text>
          </View>
          <Switch
            value={soundOn}
            onValueChange={(value) => void toggleSound(value)}
            trackColor={{ false: merchantColors.line, true: merchantColors.red }}
            thumbColor={merchantColors.white}
            accessibilityLabel="New-order sound"
          />
        </View>
      </View>

      <View style={styles.settingsCard}>
        <Text style={styles.settingsTitle}>Service settings</Text>
        <Text style={styles.settingsSubtitle}>
          Applies to new orders as soon as it is saved.
        </Text>
        <NumberSetting
          label="Prep time"
          hint="Customers see prep time + 15 min as the ready estimate."
          value={timingForm.prepTimeMinutes}
          unit="min"
          editable={!settingsSaving}
          onChangeText={(value) => updateTimingField('prepTimeMinutes', value)}
        />
        <View style={styles.settingDivider} />
        <NumberSetting
          label="Accept deadline"
          hint="Unaccepted orders expire after this long."
          value={timingForm.acceptDeadlineSeconds}
          unit="sec"
          editable={!settingsSaving}
          onChangeText={(value) => updateTimingField('acceptDeadlineSeconds', value)}
        />
        <View style={styles.settingDivider} />
        <NumberSetting
          label="Re-alert every"
          hint="Reminder push and chime until the order is accepted."
          value={timingForm.reAlertEverySeconds}
          unit="sec"
          editable={!settingsSaving}
          onChangeText={(value) => updateTimingField('reAlertEverySeconds', value)}
        />
        <View style={styles.settingDivider} />
        <NumberSetting
          label="Max active orders"
          hint="Checkout refuses new orders at this ceiling."
          value={timingForm.maxActiveOrders}
          unit="orders"
          editable={!settingsSaving}
          onChangeText={(value) => updateTimingField('maxActiveOrders', value)}
        />
        {settingsError ? <Text style={styles.errorText}>{settingsError}</Text> : null}
        {settingsSaved && !timingDirty ? (
          <Text style={styles.successText}>Service settings saved.</Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: settingsSaving || !timingDirty }}
          disabled={settingsSaving || !timingDirty}
          onPress={() => void saveTiming()}
          style={({ pressed }) => [
            styles.saveButton,
            (settingsSaving || !timingDirty) && styles.disabled,
            pressed && timingDirty && !settingsSaving && styles.pressed,
          ]}
        >
          <Text style={styles.saveButtonText}>
            {settingsSaving ? 'Saving…' : 'Save service settings'}
          </Text>
        </Pressable>
      </View>

      {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}
      {pushHint ? <Text style={styles.settingHint}>{pushHint}</Text> : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      {membershipError ? <Text style={styles.errorText}>{membershipError}</Text> : null}

      <View style={styles.queueHeaderRow}>
        <Text style={styles.sectionTitle}>Live queue</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => void refresh()}
          style={({ pressed }) => [styles.refreshButton, pressed && styles.pressed]}
        >
          <Text style={styles.refreshText}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator color={merchantColors.red} style={styles.loader} />
      ) : orders.length === 0 ? (
        <View style={styles.emptyQueue}>
          <Text style={styles.emptyQueueTitle}>No active orders</Text>
          <Text style={styles.emptyQueueCopy}>
            New customer orders appear here automatically, oldest first.
          </Text>
        </View>
      ) : (
        orders.map((order) => (
          <View key={order.id} style={styles.orderCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Open order ${order.shortCode}`}
              onPress={() => router.push(`/merchant/order/${order.id}`)}
            >
              <View style={styles.orderTopRow}>
                <Text style={styles.orderCode}>#{order.shortCode}</Text>
                <StatusPill status={order.status} />
                <Text style={styles.orderElapsed}>{formatElapsed(order.placedAt, now)}</Text>
              </View>
              <Text style={styles.orderItems} numberOfLines={2}>
                {orderSummary(order)}
              </Text>
              <View style={styles.orderMetaRow}>
                <Text style={styles.orderTotal}>{formatKwacha(order.totalNgwee)}</Text>
                <Text style={styles.orderMetaText} numberOfLines={1}>
                  Placed {formatClock(order.placedAt)} · {order.deliveryAddress}
                </Text>
              </View>
              {order.deliveryNotes ? (
                <Text style={styles.orderNote}>Note: {order.deliveryNotes}</Text>
              ) : null}
              <Text style={styles.detailsLink}>Order details ›</Text>
            </Pressable>
            <OrderActions
              order={order}
              pending={pendingId === order.id}
              onAdvance={(next, note) => void advance(order, next, note)}
              onError={setNotice}
            />
          </View>
        ))
      )}

      <Pressable
        accessibilityRole="button"
        onPress={() => void signOut()}
        style={({ pressed }) => [styles.signOutButton, pressed && styles.pressed]}
      >
        <Text style={styles.signOutText}>
          Sign out {session?.user?.email ? `(${session.user.email})` : ''}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

export default function MerchantScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { sessionLoading, session, membership, membershipLoading } = useMerchant();

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/profile');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Pressable
          accessibilityLabel="Back"
          onPress={goBack}
          style={styles.backButton}
        >
          <Text style={styles.backGlyph}>‹</Text>
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>Restaurant portal</Text>
          <Text style={styles.headerSubtitle}>Prototype kitchen surface</Text>
        </View>
      </View>

      {!isSupabaseConfigured ? (
        <View style={styles.centered}>
          <Text style={styles.emptyQueueTitle}>Backend not configured</Text>
          <Text style={styles.emptyQueueCopy}>
            Add the Supabase URL and publishable key to use the restaurant
            portal.
          </Text>
        </View>
      ) : sessionLoading || membershipLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={merchantColors.red} />
        </View>
      ) : !session ? (
        <ScrollView contentContainerStyle={[styles.pageContent, { paddingBottom: 32 + insets.bottom }]}>
          <AuthCard />
          <Text style={styles.prototypeNote}>
            Development accounts only. Order alerts reach the device once the app
            is installed as a development build; Expo Go cannot receive remote
            push notifications.
          </Text>
        </ScrollView>
      ) : !membership ? (
        <ScrollView contentContainerStyle={[styles.pageContent, { paddingBottom: 32 + insets.bottom }]}>
          <ClaimCard />
        </ScrollView>
      ) : (
        <MerchantQueue membership={membership} />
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
  headerCopy: { flex: 1 },
  headerTitle: { fontSize: 20, fontWeight: '800', color: merchantColors.ink },
  headerSubtitle: { fontSize: 12, color: merchantColors.muted, marginTop: 2 },
  pageContent: { paddingHorizontal: 16, paddingTop: 8, gap: 14 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  queueContent: { paddingHorizontal: 16, paddingTop: 4, gap: 14 },
  queueHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  queueHeadingCopy: { flex: 1 },
  queueRestaurant: { fontSize: 24, fontWeight: '800', color: merchantColors.ink },
  queueSubtitle: { fontSize: 13, color: merchantColors.muted, marginTop: 2, textTransform: 'capitalize' },
  newBadge: {
    backgroundColor: merchantColors.red,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  newBadgeText: { color: merchantColors.white, fontSize: 12, fontWeight: '800' },
  settingsCard: {
    backgroundColor: merchantColors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: merchantColors.line,
    padding: 14,
  },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  settingCopy: { flex: 1 },
  settingLabel: { fontSize: 14, fontWeight: '700', color: merchantColors.ink },
  settingHint: { fontSize: 12, color: merchantColors.muted, marginTop: 3 },
  settingDivider: { height: 1, backgroundColor: merchantColors.line, marginVertical: 12 },
  settingsTitle: { fontSize: 16, fontWeight: '800', color: merchantColors.ink },
  settingsSubtitle: { fontSize: 12, color: merchantColors.muted, marginTop: 2, marginBottom: 12 },
  numberField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: merchantColors.line,
    backgroundColor: merchantColors.canvas,
    paddingHorizontal: 10,
    minHeight: 44,
  },
  numberInput: {
    width: 56,
    paddingVertical: 8,
    paddingHorizontal: 0,
    textAlign: 'right',
    fontSize: 15,
    fontWeight: '700',
    color: merchantColors.ink,
    fontVariant: ['tabular-nums'],
  },
  numberUnit: { fontSize: 12, color: merchantColors.muted },
  saveButton: {
    minHeight: 46,
    borderRadius: 999,
    backgroundColor: merchantColors.red,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  saveButtonText: { color: merchantColors.white, fontSize: 14, fontWeight: '700' },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: merchantColors.ink },
  queueHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  refreshButton: { paddingHorizontal: 12, paddingVertical: 6 },
  refreshText: { color: merchantColors.redDark, fontSize: 13, fontWeight: '700' },
  loader: { marginVertical: 24 },
  emptyQueue: {
    backgroundColor: merchantColors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: merchantColors.line,
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  emptyQueueTitle: { fontSize: 16, fontWeight: '700', color: merchantColors.ink },
  emptyQueueCopy: { fontSize: 13, color: merchantColors.muted, textAlign: 'center' },
  orderCard: {
    backgroundColor: merchantColors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: merchantColors.line,
    padding: 16,
  },
  orderTopRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  orderCode: {
    fontSize: 15,
    fontWeight: '800',
    color: merchantColors.ink,
    letterSpacing: 0.5,
  },
  orderElapsed: {
    marginLeft: 'auto',
    fontSize: 13,
    fontWeight: '700',
    color: merchantColors.muted,
    fontVariant: ['tabular-nums'],
  },
  orderItems: { marginTop: 10, fontSize: 15, fontWeight: '600', color: merchantColors.ink },
  orderMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  orderTotal: { fontSize: 15, fontWeight: '800', color: merchantColors.ink },
  orderMetaText: { flex: 1, fontSize: 12, color: merchantColors.muted },
  orderNote: { marginTop: 6, fontSize: 12, color: merchantColors.redDark },
  detailsLink: { marginTop: 10, fontSize: 13, fontWeight: '700', color: merchantColors.redDark },
  signOutButton: { alignItems: 'center', paddingVertical: 12 },
  signOutText: { fontSize: 13, fontWeight: '600', color: merchantColors.muted },
  card: {
    backgroundColor: merchantColors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: merchantColors.line,
    padding: 18,
    gap: 10,
  },
  cardTitle: { fontSize: 20, fontWeight: '800', color: merchantColors.ink },
  cardCopy: { fontSize: 13, color: merchantColors.muted, lineHeight: 19 },
  modeRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  modeTab: {
    flex: 1,
    minHeight: 42,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: merchantColors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeTabActive: { backgroundColor: merchantColors.paleRed, borderColor: merchantColors.redDark },
  modeTabText: { fontSize: 14, fontWeight: '600', color: merchantColors.muted },
  modeTabTextActive: { color: merchantColors.redDark },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: merchantColors.ink, marginTop: 4 },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: merchantColors.line,
    backgroundColor: merchantColors.canvas,
    paddingHorizontal: 14,
    fontSize: 15,
    color: merchantColors.ink,
  },
  primaryWide: {
    minHeight: 50,
    borderRadius: 999,
    backgroundColor: merchantColors.red,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  primaryWideText: { color: merchantColors.white, fontSize: 15, fontWeight: '700' },
  secondaryWide: {
    minHeight: 46,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: merchantColors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryWideText: { color: merchantColors.ink, fontSize: 14, fontWeight: '600' },
  errorText: { color: merchantColors.error, fontSize: 13, lineHeight: 18 },
  successText: { color: merchantColors.success, fontSize: 13, lineHeight: 18 },
  noticeText: { color: merchantColors.redDark, fontSize: 13, lineHeight: 18 },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
  prototypeNote: {
    fontSize: 12,
    color: merchantColors.muted,
    lineHeight: 18,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
});
