import { StatusBar } from 'expo-status-bar';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import type { ComponentProps, ComponentRef } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  activeRegion,
  activeRegionCode,
  formatCurrency,
} from './src/config/regions';
import { useMenu } from './src/context/MenuContext';
import { useCustomer } from './src/context/CustomerContext';
import { useAddresses } from './src/context/AddressContext';
import { useQuickEats } from './src/context/QuickEatsContext';
import { readActiveOrderToken, saveActiveOrderToken } from './src/data/activeOrderToken';
import { hasCompletedWelcome, markWelcomeCompleted } from './src/data/welcomeState';
import { normalizePhone, phonePlaceholder } from './src/lib/phone';
import {
  registerGuestOrderPushToken,
  registerPushForCheckout,
  clearNotificationBadge,
} from './src/lib/pushNotifications';
import { colors, radii } from './src/theme';
import RatingBadge from './src/components/RatingBadge';
import FeaturedMeals, { type FeaturedMeal } from './src/components/FeaturedMeals';
import type { MenuFoodItem } from './src/data/menuTypes';
import {
  OrderError,
  cancelOrder,
  cancelOrderByToken,
  claimOrder,
  describeOrderError,
  placeOrder,
  trackOrder,
} from './src/data/orderRepository';
import type { Order } from './src/data/orderTypes';

type Screen = 'welcome' | 'home' | 'restaurant' | 'cart' | 'orders' | 'profile';

/**
 * Profile rows without an `onPress` are honest placeholders: they are rendered
 * as plain rows marked "Coming soon" instead of buttons that do nothing.
 */
type ProfileMenuOption = { icon: string; label: string; onPress?: () => void };

type RestaurantView = 'rating' | 'fastest' | 'offers';

/**
 * How the Restaurants feed is narrowed. Rating and Offers are filters;
 * Fastest is a sort. Only one is active at a time so the segmented control
 * never leaves a hidden filter behind.
 */
const RATING_STARS = [1, 2, 3, 4, 5] as const;

/** The lower bound of an ETA such as "25–40 min", used for the Fastest sort. */
function deliveryMinutes(eta: string) {
  const match = eta.match(/\d+/);
  return match ? Number(match[0]) : Number.MAX_SAFE_INTEGER;
}

function ratingValue(rating: string) {
  const value = Number.parseFloat(rating);
  return Number.isFinite(value) ? value : 0;
}

/**
 * A compact meal tile shows a portion only when the default choice adds real
 * detail. “Regular” on every card is noise, so it is omitted.
 */
function defaultPortionLabel(item: MenuFoodItem) {
  const group = item.customizationGroups.find((candidate) => {
    const key = `${candidate.id} ${candidate.title}`.toLowerCase();
    return key.includes('portion') || key.includes('size');
  });
  if (!group) return undefined;

  const option =
    group.options.find((candidate) => group.defaultOptionIds?.includes(candidate.id)) ??
    group.options[0];
  const label = option?.label.trim();
  if (!label) return undefined;

  return /\d/.test(label) || !/^regular$/i.test(label) ? label : undefined;
}

const photos = {
  hero: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=1200&q=85',
  welcome: 'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=1200&q=85',
};


function ActionButton({
  label,
  onPress,
  secondary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionButton,
        secondary && styles.actionButtonSecondary,
        disabled && styles.actionButtonDisabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text style={[styles.actionButtonText, secondary && styles.actionButtonSecondaryText]}>
        {label}
      </Text>
    </Pressable>
  );
}

function SectionHeading({
  title,
  action,
  onAction,
  actionVariant = 'text',
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  actionVariant?: 'text' | 'pill';
}) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`See all ${title.toLowerCase()}`}
          onPress={onAction}
          hitSlop={8}
          style={({ pressed }) => [
            actionVariant === 'pill' && styles.sectionActionPill,
            actionVariant === 'pill' && pressed && styles.sectionActionPillPressed,
          ]}
        >
          <Text
            style={
              actionVariant === 'pill'
                ? styles.sectionActionPillText
                : styles.sectionAction
            }
          >
            {action}
          </Text>
          {actionVariant === 'pill' ? (
            <Text accessible={false} style={styles.sectionActionPillChevron}>
              ›
            </Text>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

function HomeBrand() {
  return (
    <View style={styles.homeBrand}>
      <View style={styles.homeBrandLogo}>
        <Text style={styles.homeBrandLogoGlyph}>✦</Text>
      </View>
      <View style={styles.homeBrandWordmark}>
        <Text style={styles.homeBrandWordmarkQuick}>Quick</Text>
        <Text style={styles.homeBrandWordmarkEats}>Eats</Text>
      </View>
    </View>
  );
}

function formatClockTime(date: Date) {
  const hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, '0');
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHours}:${minutes} ${suffix}`;
}

const orderStatusCopy: Record<Order['status'], string> = {
  placed: 'AWAITING KITCHEN',
  accepted: 'ACCEPTED',
  preparing: 'PREPARING',
  ready: 'READY FOR COURIER',
  completed: 'COMPLETED',
  rejected: 'REJECTED',
  cancelled: 'CANCELLED',
  expired: 'EXPIRED',
};

function orderHeadline(order: Order) {
  switch (order.status) {
    case 'placed':
      return 'Order received!';
    case 'accepted':
      return 'The kitchen accepted your order';
    case 'preparing':
      return 'Your food is being prepared';
    case 'ready':
      return 'Ready for courier pickup';
    case 'completed':
      return 'Picked up from the restaurant';
    case 'rejected':
      return 'The restaurant could not accept this order';
    case 'expired':
      return 'The kitchen did not respond in time';
    default:
      return 'Order cancelled';
  }
}

function orderSubtitle(order: Order) {
  switch (order.status) {
    case 'placed':
      return `We sent order #${order.shortCode} to ${order.restaurantName}.`;
    case 'accepted':
      return 'The kitchen is about to start cooking.';
    case 'preparing':
      return `Target ready time ${formatClockTime(
        new Date(order.estimatedReadyAt ?? order.placedAt),
      )}.`;
    case 'ready':
      return 'The kitchen has finished it. Courier pickup arrives in the next milestone.';
    case 'completed':
      return 'The kitchen handed this order over. It is complete.';
    case 'rejected':
      return order.rejectionReason ?? 'No reason was shared.';
    case 'expired':
      return 'Orders expire when the kitchen does not respond before its deadline.';
    default:
      return 'This order is no longer active.';
  }
}

function isTerminalOrder(order: Order) {
  return (
    order.status === 'completed' ||
    order.status === 'rejected' ||
    order.status === 'expired' ||
    order.status === 'cancelled'
  );
}

export default function App({ screen, restaurantSlug }: { screen: Screen; restaurantSlug?: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [restaurantView, setRestaurantView] = useState<RestaurantView>('rating');
  const [minRating, setMinRating] = useState<number | null>(null);
  const [ratingMenuOpen, setRatingMenuOpen] = useState(false);
  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const [trackingToken, setTrackingToken] = useState<string | null>(null);
  const [restoringOrder, setRestoringOrder] = useState(true);
  const [welcomeChoiceReady, setWelcomeChoiceReady] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [cancelPanelOpen, setCancelPanelOpen] = useState(false);
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [homeHeaderScrolled, setHomeHeaderScrolled] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [customerMode, setCustomerMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPassword, setCustomerPassword] = useState('');
  const [customerConfirmPassword, setCustomerConfirmPassword] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerShowPassword, setCustomerShowPassword] = useState(false);
  const [customerNeedsConfirmation, setCustomerNeedsConfirmation] = useState(false);
  const [checkoutPhone, setCheckoutPhone] = useState('');
  const [checkoutPhoneError, setCheckoutPhoneError] = useState<string | null>(null);
  const [customerBusy, setCustomerBusy] = useState(false);
  const [customerError, setCustomerError] = useState<string | null>(null);
  const [customerNotice, setCustomerNotice] = useState<string | null>(null);
  const [addressManagerOpen, setAddressManagerOpen] = useState(false);
  const [addressLabel, setAddressLabel] = useState('');
  const [addressValue, setAddressValue] = useState('');
  const [addressEditingId, setAddressEditingId] = useState<string | null>(null);
  const [addressBusy, setAddressBusy] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);
  const homeScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const homeScrollOffsetRef = useRef(0);
  const discoveryRef = useRef<ComponentRef<typeof View>>(null);
  const checkoutKeyRef = useRef<string | null>(null);
  const {
    cartLines,
    changeCartQuantity,
    clearCart,
    deliveryLocation,
    isFavoriteRestaurant,
    toggleFavoriteRestaurant,
  } = useQuickEats();
  const {
    items: menuItems,
    restaurants,
    categories,
    status: menuStatus,
    refresh: refreshMenu,
  } = useMenu();
  const {
    session: customerSession,
    sessionLoading: customerSessionLoading,
    orders: customerOrders,
    ordersLoading: customerOrdersLoading,
    ordersError: customerOrdersError,
    signIn: signInCustomer,
    signUp: signUpCustomer,
    signOut: signOutCustomer,
    refreshOrders: refreshCustomerOrders,
    requestPasswordReset,
    resendConfirmation,
  } = useCustomer();
  const {
    addresses,
    loading: addressesLoading,
    error: addressesError,
    save: saveAddress,
    remove: removeAddress,
  } = useAddresses();

  const itemCount = cartLines.reduce((sum, line) => sum + line.quantity, 0);
  const subtotal = cartLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const deliveryFee = itemCount > 0 ? activeRegion.deliveryFee : 0;
  const signedInCustomerName =
    (customerSession?.user.user_metadata?.full_name as string | undefined)?.trim() || undefined;
  const filteredRestaurants = restaurants.filter((restaurant) => {
    const matchesSearch = `${restaurant.name} ${restaurant.detail}`
      .toLowerCase()
      .includes(search.toLowerCase());
    const matchesCategory =
      !category ||
      menuItems.some(
        (item) =>
          item.restaurantSlug === restaurant.slug && item.category === category,
      );
    return matchesSearch && matchesCategory;
  });
  const popularRestaurants = filteredRestaurants.slice(0, 4);
  const filteredFood = menuItems.filter((item) => {
    const matchesCategory = !category || item.category === category;
    const matchesSearch = `${item.name} ${item.description} ${item.category} ${item.restaurant}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return matchesCategory && matchesSearch;
  });
  const featuredMeals: FeaturedMeal[] = filteredFood.map((item) => ({
    id: item.id,
    priceLabel: formatCurrency(item.price),
    name: item.name,
    weightLabel: defaultPortionLabel(item),
    merchantName: item.restaurant,
    imageUrl: item.image,
  }));
  const discoveryRestaurants = filteredRestaurants
    .filter((restaurant) => {
      if (restaurantView === 'offers') return Boolean(restaurant.offerLabel);
      if (restaurantView === 'rating' && minRating !== null) {
        return ratingValue(restaurant.rating) >= minRating;
      }
      return true;
    })
    .sort(
      restaurantView === 'fastest'
        ? (left, right) => deliveryMinutes(left.time) - deliveryMinutes(right.time)
        : (left, right) => ratingValue(right.rating) - ratingValue(left.rating),
    );
  const filtersActive =
    Boolean(category) ||
    Boolean(search) ||
    (restaurantView === 'rating' && minRating !== null) ||
    restaurantView === 'offers';
  const discoveryEmpty =
    restaurantView === 'offers'
      ? {
          title: 'No live offers right now',
          text: 'There are no active restaurant offers in your area yet. Every restaurant is still available to order from.',
          actionLabel: 'Show all restaurants',
        }
      : restaurantView === 'rating' && minRating !== null
        ? {
            title: `No restaurants rated ${minRating}+`,
            text: 'Try a lower minimum rating, or clear the rating to see every restaurant.',
            actionLabel: 'Clear rating filter',
          }
        : {
            title: 'No restaurants match this filter',
            text: 'Try another category or search, or clear the filter to see every restaurant.',
            actionLabel: 'Show all restaurants',
          };

  const openFood = (itemId: string) => router.push(`/food/${itemId}`);
  const openRestaurant = (slug: string) => router.navigate(`/restaurant/${slug}`);
  const scrollToAllRestaurants = () => {
    // Measure at press time: the loading banner and catalogue changes move the
    // section, so a cached layout offset can land under the sticky header.
    discoveryRef.current?.measure((_x, _y, _width, _height, _pageX, pageY) => {
      const target = homeScrollOffsetRef.current + pageY - 72;
      homeScrollRef.current?.scrollTo({ y: Math.max(target, 0), animated: true });
    });
  };
  const chooseRestaurantView = (view: RestaurantView) => {
    if (view === 'rating') {
      if (restaurantView === 'rating') {
        setRatingMenuOpen((open) => !open);
        return;
      }
      // Rating resets any previous threshold; the menu opens straight away so
      // the tab always explains what can be picked.
      setRestaurantView('rating');
      setMinRating(null);
      setRatingMenuOpen(true);
      return;
    }
    setRestaurantView(view);
    setMinRating(null);
    setRatingMenuOpen(false);
  };
  const selectMinRating = (value: number | null) => {
    setRestaurantView('rating');
    setMinRating(value);
    setRatingMenuOpen(false);
  };
  const resetDiscoveryFilters = () => {
    setCategory('');
    setSearch('');
    setMinRating(null);
    setRestaurantView('rating');
    setRatingMenuOpen(false);
  };
  const openFirstRestaurant = () => {
    const firstRestaurant = restaurants[0];
    if (firstRestaurant) {
      openRestaurant(firstRestaurant.slug);
    } else {
      router.navigate('/home');
    }
  };
  // Leaving for the location screen means any address complaint on the cart is
  // about to be fixed; clear it instead of showing it again on return.
  const openLocation = () => {
    setCheckoutError(null);
    router.push('/location');
  };

  // Validate in the app so a typo never costs a round trip, and so the message
  // names the field instead of "invalid credentials".
  const validateCustomerForm = () => {
    const email = customerEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return 'Enter a valid email address, like name@example.com.';
    }
    if (customerMode === 'reset') return null;
    if (customerMode === 'signup' && !customerName.trim()) {
      return 'Add the name the kitchen should use.';
    }
    if (!customerPassword) return 'Enter your password.';
    if (customerMode === 'signup') {
      if (customerPassword.length < 6) {
        return 'Use at least 6 characters for your password.';
      }
      if (customerPassword !== customerConfirmPassword) {
        return 'The two passwords do not match.';
      }
    }
    return null;
  };

  const submitCustomerAuth = async () => {
    if (customerBusy) return;

    const problem = validateCustomerForm();
    setCustomerError(problem);
    setCustomerNotice(null);
    if (problem) return;

    setCustomerBusy(true);
    setCustomerNeedsConfirmation(false);

    try {
      if (customerMode === 'reset') {
        await requestPasswordReset(customerEmail);
        setCustomerNotice(
          'If that email has an account, a reset link is on its way. Check your inbox and spam folder.',
        );
        return;
      }

      if (customerMode === 'signup') {
        const result = await signUpCustomer(
          customerEmail,
          customerPassword,
          customerName,
        );

        if (result.needsConfirmation) {
          setCustomerNeedsConfirmation(true);
          setCustomerNotice('Check your email to confirm your account, then sign in.');
          return;
        }
      } else {
        await signInCustomer(customerEmail, customerPassword);
      }

      setCustomerPassword('');
      setCustomerConfirmPassword('');
      const claimed = await claimCurrentGuestOrder();
      setCustomerNotice(
        claimed
          ? 'Signed in. Your recent order is now in your order history.'
          : 'You are signed in.',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not sign in.';
      setCustomerError(message);
      if (message.toLowerCase().includes('confirm your email')) {
        setCustomerNeedsConfirmation(true);
      }
    } finally {
      setCustomerBusy(false);
    }
  };

  const resendCustomerConfirmation = async () => {
    if (customerBusy) return;
    setCustomerBusy(true);
    setCustomerError(null);

    try {
      await resendConfirmation(customerEmail);
      setCustomerNotice('Confirmation email sent. Check your inbox and spam folder.');
    } catch (error) {
      setCustomerError(
        error instanceof Error ? error.message : 'Could not send the confirmation email.',
      );
    } finally {
      setCustomerBusy(false);
    }
  };

  const signOutCustomerAccount = async () => {
    setCustomerError(null);
    setCustomerNotice(null);
    setAddressManagerOpen(false);
    resetAddressForm();
    try {
      await signOutCustomer();
    } catch (error) {
      setCustomerError(error instanceof Error ? error.message : 'Could not sign out.');
    }
  };

  const resetAddressForm = () => {
    setAddressEditingId(null);
    setAddressLabel('');
    setAddressValue('');
    setAddressError(null);
  };

  const submitAddress = async () => {
    if (addressBusy || !addressLabel.trim() || !addressValue.trim()) return;
    setAddressBusy(true);
    setAddressError(null);

    try {
      const editingAddress = addresses.find(
        (address) => address.id === addressEditingId,
      );
      await saveAddress({
        id: addressEditingId ?? undefined,
        label: addressLabel,
        address: addressValue,
        isDefault: editingAddress?.isDefault ?? addresses.length === 0,
      });
      resetAddressForm();
    } catch (error) {
      setAddressError(error instanceof Error ? error.message : 'Could not save this address.');
    } finally {
      setAddressBusy(false);
    }
  };
  // Restores the order a guest placed on this device, using the private
  // tracking token saved at checkout.
  useEffect(() => {
    let cancelled = false;

    const restore = async () => {
      const token = await readActiveOrderToken(activeRegionCode);
      if (cancelled) return;

      if (!token) {
        setRestoringOrder(false);
        return;
      }

      try {
        const order = await trackOrder(token, activeRegionCode);
        if (!cancelled) {
          setTrackingToken(token);
          setLastOrder(order);
          if (!isTerminalOrder(order)) {
            // A returning guest keeps receiving status pushes on this device.
            void registerGuestOrderPushToken(token);
          }
        }
      } catch (error) {
        if (error instanceof OrderError && error.code === 'ORDER_NOT_FOUND') {
          await saveActiveOrderToken(null, activeRegionCode);
        }
      } finally {
        if (!cancelled) setRestoringOrder(false);
      }
    };

    void restore();

    return () => {
      cancelled = true;
    };
  }, []);

  const orderIsTerminal = lastOrder ? isTerminalOrder(lastOrder) : false;

  // Opening the tracked order acknowledges the status pushes that set the
  // app-icon badge.
  useEffect(() => {
    if (screen === 'orders') clearNotificationBadge();
  }, [screen]);

  // Refreshes the open order while the customer is looking at it. Polling keeps
  // guest tracking simple: no account, no realtime channel, no order table read.
  useEffect(() => {
    if (screen !== 'orders' || !trackingToken || orderIsTerminal) return;

    let cancelled = false;

    const refresh = async () => {
      try {
        const order = await trackOrder(trackingToken, activeRegionCode);
        if (!cancelled) setLastOrder(order);
      } catch (error) {
        if (!cancelled && error instanceof OrderError && error.code === 'ORDER_NOT_FOUND') {
          setTrackingToken(null);
          setLastOrder(null);
          await saveActiveOrderToken(null, activeRegionCode);
        }
      }
    };

    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 10000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [screen, trackingToken, orderIsTerminal]);

  // The welcome route doubles as the splash. The Get Started / Login choice is
  // shown once per device; later launches reveal the brand briefly and go in.
  useEffect(() => {
    if (screen !== 'welcome') return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const prepareWelcome = async () => {
      const returningUser = await hasCompletedWelcome();
      if (cancelled) return;

      if (returningUser) {
        timer = setTimeout(() => {
          if (!cancelled) router.replace('/home');
        }, 1200);
        return;
      }

      // The choice has now been seen on this device, even if the person closes
      // the app before picking one.
      void markWelcomeCompleted();

      timer = setTimeout(() => {
        if (!cancelled) setWelcomeChoiceReady(true);
      }, 900);
    };

    void prepareWelcome();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [screen, router]);

  // Cancelling is only offered before cooking starts, matching the server rule.
  const canCancelOrder =
    Boolean(lastOrder) &&
    (lastOrder?.status === 'placed' || lastOrder?.status === 'accepted');

  const handleCancelOrder = async () => {
    if (!lastOrder || cancellingOrder || !canCancelOrder) return;

    setCancellingOrder(true);
    setCancelError(null);

    try {
      const cancelled = customerSession
        ? await cancelOrder(lastOrder.id, activeRegionCode)
        : trackingToken
          ? await cancelOrderByToken(trackingToken, activeRegionCode)
          : await cancelOrder(lastOrder.id, activeRegionCode);

      setLastOrder(cancelled);
      setCancelPanelOpen(false);
      if (customerSession) void refreshCustomerOrders();
    } catch (error) {
      setCancelError(describeOrderError(error));
    } finally {
      setCancellingOrder(false);
    }
  };

  // Signing in after a guest checkout adopts that order, so the order that
  // prompted the account does not vanish from history.
  const claimCurrentGuestOrder = async () => {
    const token = trackingToken ?? (await readActiveOrderToken(activeRegionCode));
    if (!token) return false;

    try {
      await claimOrder(token, activeRegionCode);
      await refreshCustomerOrders();
      return true;
    } catch {
      // The order may already belong to another account. Tracking by token still
      // works, so this must never block sign-in.
      return false;
    }
  };

  const goBackOrHome = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace('/home');
  };

  const setScreen = (next: Screen) => {
    switch (next) {
      case 'welcome':
        router.replace('/');
        break;
      case 'home':
        router.navigate('/home');
        break;
      case 'restaurant':
        openFirstRestaurant();
        break;
      case 'cart':
        router.navigate('/cart');
        break;
      case 'orders':
        router.navigate('/orders');
        break;
      case 'profile':
        router.navigate('/profile');
        break;
    }
  };
  const handleCheckout = async () => {
    if (placingOrder || cartLines.length === 0) return;

    setCheckoutError(null);

    const restaurantSlugs = new Set(cartLines.map((line) => line.restaurantSlug));
    if (restaurantSlugs.size > 1) {
      setCheckoutError(
        'Your cart has items from more than one restaurant. Place a separate order for each.',
      );
      return;
    }

    const restaurantSlug = cartLines[0]?.restaurantSlug;
    if (!restaurantSlug) {
      setCheckoutError('This cart is missing live restaurant data. Refresh the menu and try again.');
      return;
    }

    if (!deliveryLocation) {
      setCheckoutError('Add a delivery location before checking out.');
      return;
    }

    const phone = normalizePhone(checkoutPhone, activeRegion);
    if (!phone) {
      setCheckoutPhoneError(
        `Add a phone number the kitchen can call, like ${phonePlaceholder(activeRegion)}.`,
      );
      setCheckoutError(null);
      return;
    }

    setCheckoutPhoneError(null);

    if (!checkoutKeyRef.current) {
      checkoutKeyRef.current = `qe-${Date.now().toString(36)}-${Math.random()
        .toString(36)
        .slice(2, 10)}`;
    }

    setPlacingOrder(true);

    try {
      const order = await placeOrder({
        regionCode: activeRegionCode,
        restaurantSlug,
        items: cartLines.map((line) => ({
          itemSlug: line.item.id,
          quantity: line.quantity,
          optionKeys: line.selectedOptionIds,
          note: line.specialInstructions,
        })),
        deliveryAddress: deliveryLocation.address || deliveryLocation.label,
        customerName: signedInCustomerName,
        customerPhone: phone,
        paymentMethod: 'cash',
        idempotencyKey: checkoutKeyRef.current,
      });

      checkoutKeyRef.current = null;
      setCancelPanelOpen(false);
      setCancelError(null);
      setLastOrder(order);
      setTrackingToken(order.trackingToken ?? null);
      void saveActiveOrderToken(order.trackingToken ?? null, activeRegionCode);
      void registerPushForCheckout({
        trackingToken: order.trackingToken,
        signedIn: Boolean(customerSession),
      });
      clearCart();
      setScreen('orders');
    } catch (error) {
      setCheckoutError(describeOrderError(error));
    } finally {
      setPlacingOrder(false);
    }
  };

  const finishWelcome = (destination: '/home' | '/profile') => {
    setWelcomeChoiceReady(false);
    void markWelcomeCompleted();
    // Login must always land on the sign-in form, not on whichever tab the
    // account card was left on earlier in the session.
    if (destination === '/profile') setCustomerMode('signin');
    router.replace(destination);
  };

  const renderWelcome = () => (
    <ImageBackground
      source={{ uri: photos.welcome }}
      resizeMode="cover"
      style={[styles.welcome, { paddingBottom: 26 + insets.bottom }]}
    >
      <View style={styles.welcomeScrim} />
      <View style={styles.welcomeBrand}>
        <View style={styles.brandMark}>
          <Text style={styles.brandMarkText}>✦</Text>
        </View>
        <Text style={styles.welcomeTitle}>
          Quick<Text style={styles.redText}>Eats</Text>
        </Text>
        <Text style={styles.welcomeSubtitle}>Order from your favorite restaurants!</Text>
      </View>
      <View style={styles.welcomeActions}>
        {welcomeChoiceReady ? (
          <>
            <ActionButton label="Get Started  →" onPress={() => finishWelcome('/home')} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Login"
              onPress={() => finishWelcome('/profile')}
              style={styles.loginButton}
            >
              <Text style={styles.loginText}>Login</Text>
            </Pressable>
          </>
        ) : null}
      </View>
    </ImageBackground>
  );

  const renderHome = () => (
    <>
      <ScrollView
        ref={homeScrollRef}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 112 + insets.bottom }]}
        stickyHeaderIndices={[0]}
        scrollEventThrottle={16}
        onScroll={(event) => {
          homeScrollOffsetRef.current = event.nativeEvent.contentOffset.y;
          const scrolled = event.nativeEvent.contentOffset.y > 10;
          setHomeHeaderScrolled((current) => (current === scrolled ? current : scrolled));
        }}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.homeStickyHeader,
            homeHeaderScrolled && styles.homeStickyHeaderScrolled,
          ]}
        >
          <View style={styles.homeTopBar}>
            <View style={styles.homeLeftColumn}>
              <HomeBrand />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change delivery location"
              onPress={openLocation}
              style={({ pressed }) => [styles.menuButton, pressed && styles.pressed]}
            >
              <MaterialCommunityIcons name="map-marker" size={24} color={colors.red} />
            </Pressable>
          </View>
        </View>

        <View style={styles.expandedHeader}>
          <View style={styles.searchBox}>
            <Text style={styles.searchIcon}>⌕</Text>
            <TextInput
              accessibilityLabel="Search restaurants or food"
              placeholder="Search restaurants or food"
              placeholderTextColor={colors.muted}
              value={search}
              onChangeText={setSearch}
              style={styles.searchInput}
              returnKeyType="search"
            />
            {search.length > 0 ? (
              <Pressable onPress={() => setSearch('')} accessibilityLabel="Clear search">
                <Text style={styles.clearSearch}>×</Text>
              </Pressable>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryListSticky}
            style={styles.categoryScrollSticky}
          >
            {categories.map((item) => {
              const selected = category === item.name;
              return (
                <Pressable
                  key={item.slug}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setCategory(selected ? '' : item.name)}
                  style={[styles.categoryChip, selected && styles.categoryChipSelected]}
                >
                  <Text style={styles.categoryEmoji}>{item.emoji}</Text>
                  <Text
                    style={[styles.categoryLabel, selected && styles.categoryLabelSelected]}
                  >
                    {item.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {menuStatus === 'loading' || menuStatus === 'error' ? (
          <View style={styles.menuStatus}>
            <Text style={styles.menuStatusText}>
              {menuStatus === 'loading'
                ? 'Loading live menu…'
                : 'Live menu unavailable. Showing sample menu.'}
            </Text>
            {menuStatus === 'error' ? (
              <Pressable accessibilityRole="button" onPress={refreshMenu} hitSlop={8}>
                <Text style={styles.menuStatusAction}>Retry</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <ImageBackground
          source={{ uri: photos.hero }}
          imageStyle={styles.promoImage}
          style={styles.promo}
        >
          <View style={styles.promoScrim} />
          <View style={styles.promoContent}>
            <Text style={styles.promoTag}>TODAY&apos;S SPECIAL</Text>
            <Text style={styles.promoTitle}>Delicious Food{'\n'}Delivered Fast!</Text>
            <Pressable style={styles.promoButton} onPress={openFirstRestaurant}>
              <Text style={styles.promoButtonText}>Order now  →</Text>
            </Pressable>
          </View>
        </ImageBackground>

        <SectionHeading
          title="Popular Restaurants"
          action="All"
          actionVariant="pill"
          onAction={scrollToAllRestaurants}
        />
        {popularRestaurants.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.popularRestaurantCarousel}
          >
            {popularRestaurants.map((restaurant) => (
              <View key={restaurant.slug} style={styles.popularRestaurantCard}>
                <View style={styles.popularRestaurantPhoto}>
                  <Image
                    source={{ uri: restaurant.image }}
                    style={styles.popularRestaurantImage}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${restaurant.name}`}
                    onPress={() => openRestaurant(restaurant.slug)}
                    style={({ pressed }) => [
                      styles.popularRestaurantImagePress,
                      pressed && styles.imagePressPressed,
                    ]}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      isFavoriteRestaurant(restaurant.slug)
                        ? `Remove ${restaurant.name} from favorites`
                        : `Add ${restaurant.name} to favorites`
                    }
                    accessibilityState={{ selected: isFavoriteRestaurant(restaurant.slug) }}
                    onPress={() => toggleFavoriteRestaurant(restaurant.slug)}
                    style={({ pressed }) => [
                      styles.popularFavoriteButton,
                      pressed && styles.favoritePressed,
                    ]}
                  >
                    <MaterialCommunityIcons
                      name={
                        isFavoriteRestaurant(restaurant.slug) ? 'heart' : 'heart-outline'
                      }
                      size={23}
                      color={
                        isFavoriteRestaurant(restaurant.slug) ? colors.red : colors.ink
                      }
                    />
                  </Pressable>
                  {restaurant.offerLabel ? (
                    <View style={styles.restaurantOfferBadge}>
                      <Text numberOfLines={1} style={styles.restaurantOfferText}>
                        {restaurant.offerLabel}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${restaurant.name}`}
                  onPress={() => openRestaurant(restaurant.slug)}
                  style={({ pressed }) => [
                    styles.popularRestaurantInfo,
                    pressed && styles.cardPressed,
                  ]}
                >
                  <View style={styles.popularRestaurantNameRow}>
                    <Text style={styles.popularRestaurantName} numberOfLines={1}>
                      {restaurant.name}
                    </Text>
                    <RatingBadge value={restaurant.rating} />
                  </View>
                  <View style={styles.popularRestaurantMeta}>
                    <Text style={styles.popularRestaurantTime}>◷  {restaurant.time}</Text>
                    <Text style={styles.popularRestaurantDetail} numberOfLines={1}>
                      {restaurant.detail}
                    </Text>
                  </View>
                </Pressable>
              </View>
            ))}
          </ScrollView>
        ) : (
          <Text style={styles.emptySearch}>
            No restaurants match “{search}”. Try another search.
          </Text>
        )}

        <FeaturedMeals
          title={category || (search ? 'Food results' : 'Featured meals')}
          items={featuredMeals}
          onPressItem={(meal) => openFood(meal.id)}
          emptyLabel="No food matches these filters. Try another search."
        />

        <View
          ref={discoveryRef}
          style={styles.discoverySection}
        >
          <View style={styles.discoveryHeaderRow}>
            <Text accessibilityRole="header" style={styles.discoveryTitle}>
              Restaurants
            </Text>
            <View style={styles.discoveryCountBadge}>
              <Text
                accessibilityLabel={`${discoveryRestaurants.length} restaurants`}
                style={styles.discoveryCountText}
              >
                {discoveryRestaurants.length}{' '}
                {discoveryRestaurants.length === 1 ? 'restaurant' : 'restaurants'}
              </Text>
            </View>
          </View>

          <View style={styles.discoverySort}>
            {(
              [
                ['rating', 'Rating'],
                ['fastest', 'Fastest'],
                ['offers', 'Offers'],
              ] as const
            ).map(([value, label]) => {
              const selected = restaurantView === value;
              const ratingLabel =
                minRating === null
                  ? 'Rating, any rating'
                  : `Rating, ${minRating} stars and up`;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityLabel={
                    value === 'rating'
                      ? ratingLabel
                      : value === 'offers'
                        ? 'Show restaurants with offers'
                        : 'Sort by fastest delivery'
                  }
                  accessibilityHint={
                    value === 'rating' ? 'Opens the minimum rating options' : undefined
                  }
                  accessibilityState={{ selected }}
                  onPress={() => chooseRestaurantView(value)}
                  style={[
                    styles.discoverySortButton,
                    selected && styles.discoverySortButtonSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.discoverySortText,
                      selected && styles.discoverySortTextSelected,
                    ]}
                  >
                    {label}
                  </Text>
                  {value === 'rating' ? (
                    <Text
                      accessible={false}
                      style={[
                        styles.discoverySortCaret,
                        selected && styles.discoverySortTextSelected,
                      ]}
                    >
                      {ratingMenuOpen ? '▴' : '▾'}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          {ratingMenuOpen ? (
            <View style={styles.ratingMenu}>
              <View style={styles.ratingMenuHeader}>
                <Text style={styles.ratingMenuTitle}>Minimum rating</Text>
                {minRating !== null ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Clear minimum rating"
                    hitSlop={8}
                    onPress={() => selectMinRating(null)}
                    style={({ pressed }) => pressed && styles.ratingMenuRowPressed}
                  >
                    <Text style={styles.ratingMenuClear}>Clear</Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.ratingStars}>
                {RATING_STARS.map((value) => {
                  const filled = minRating !== null && value <= minRating;
                  return (
                    <Pressable
                      key={value}
                      accessibilityRole="button"
                      accessibilityLabel={`${value} star${value === 1 ? '' : 's'} and up`}
                      accessibilityState={{ selected: minRating === value }}
                      onPress={() => selectMinRating(value)}
                      style={({ pressed }) => [
                        styles.ratingStarButton,
                        pressed && styles.ratingStarButtonPressed,
                      ]}
                    >
                      <Text style={[styles.ratingStar, filled && styles.ratingStarOn]}>
                        {filled ? '★' : '☆'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.ratingMenuHint}>
                {minRating === null
                  ? 'Tap a star to show that rating and up'
                  : `Showing ${minRating} star${minRating === 1 ? '' : 's'} and up`}
              </Text>
            </View>
          ) : null}

          {category || search || (restaurantView === 'rating' && minRating !== null) ? (
            <View style={styles.discoveryFilterRow}>
              <Text style={styles.discoveryFilterLabel}>Filtered by</Text>
              {category ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Clear ${category} filter`}
                  onPress={() => setCategory('')}
                  style={styles.discoveryFilterChip}
                >
                  <Text style={styles.discoveryFilterChipText}>{category}</Text>
                  <Text style={styles.discoveryFilterChipX}>×</Text>
                </Pressable>
              ) : null}
              {search ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Clear search for ${search}`}
                  onPress={() => setSearch('')}
                  style={styles.discoveryFilterChip}
                >
                  <Text numberOfLines={1} style={styles.discoveryFilterChipSearchText}>
                    Search “{search}”
                  </Text>
                  <Text style={styles.discoveryFilterChipX}>×</Text>
                </Pressable>
              ) : null}
              {restaurantView === 'rating' && minRating !== null ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Clear minimum rating of ${minRating} stars`}
                  onPress={() => setMinRating(null)}
                  style={styles.discoveryFilterChip}
                >
                  <Text style={styles.discoveryFilterChipText}>Rating {minRating}+</Text>
                  <Text style={styles.discoveryFilterChipX}>×</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {discoveryRestaurants.length > 0 ? (
            <>
              <View style={styles.discoveryList}>
                {discoveryRestaurants.map((restaurant) => {
                  const favorite = isFavoriteRestaurant(restaurant.slug);

                  return (
                    <View key={restaurant.slug} style={styles.discoveryCard}>
                      <View style={styles.discoveryPhoto}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Open ${restaurant.name}`}
                          onPress={() => openRestaurant(restaurant.slug)}
                          style={({ pressed }) => [
                            styles.discoveryImagePress,
                            pressed && styles.imagePressPressed,
                          ]}
                        >
                          <Image
                            source={{ uri: restaurant.image }}
                            style={styles.discoveryImage}
                          />
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={
                            favorite
                              ? `Remove ${restaurant.name} from favorites`
                              : `Add ${restaurant.name} to favorites`
                          }
                          accessibilityState={{ selected: favorite }}
                          onPress={() => toggleFavoriteRestaurant(restaurant.slug)}
                          style={({ pressed }) => [
                            styles.popularFavoriteButton,
                            pressed && styles.favoritePressed,
                          ]}
                        >
                          <MaterialCommunityIcons
                            name={favorite ? 'heart' : 'heart-outline'}
                            size={23}
                            color={favorite ? colors.red : colors.ink}
                          />
                        </Pressable>
                        {restaurant.offerLabel ? (
                          <View style={styles.restaurantOfferBadge}>
                            <Text numberOfLines={1} style={styles.restaurantOfferText}>
                              {restaurant.offerLabel}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${restaurant.name}`}
                        onPress={() => openRestaurant(restaurant.slug)}
                        style={({ pressed }) => [
                          styles.discoveryCardCopy,
                          pressed && styles.cardPressed,
                        ]}
                      >
                        <View style={styles.discoveryNameRow}>
                          <Text style={styles.discoveryName} numberOfLines={1}>
                            {restaurant.name}
                          </Text>
                          <RatingBadge value={restaurant.rating} />
                        </View>
                        <View style={styles.discoveryMetaRow}>
                          <Text style={styles.discoveryMetaLeft} numberOfLines={1}>
                            ◷ {restaurant.time}
                          </Text>
                          <Text style={styles.discoveryCuisine} numberOfLines={1}>
                            {restaurant.detail}
                          </Text>
                        </View>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
              <Text style={styles.discoveryEndNote}>
                {filtersActive
                  ? "You've seen every restaurant that matches"
                  : "You've seen all restaurants in your area"}
              </Text>
            </>
          ) : (
            <View style={styles.discoveryEmpty}>
              <Text style={styles.discoveryEmptyTitle}>{discoveryEmpty.title}</Text>
              <Text style={styles.discoveryEmptyText}>{discoveryEmpty.text}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (restaurantView === 'rating' && minRating !== null) {
                    setMinRating(null);
                    return;
                  }
                  resetDiscoveryFilters();
                }}
                style={styles.discoveryResetButton}
              >
                <Text style={styles.discoveryResetText}>{discoveryEmpty.actionLabel}</Text>
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>
      {renderBottomNav()}
    </>
  );

  const renderRestaurant = () => {
    const activeRestaurant = restaurants.find(
      (restaurant) => restaurant.slug === (restaurantSlug ?? restaurants[0]?.slug),
    );
    const restaurantMenu = activeRestaurant
      ? menuItems.filter((item) => item.restaurantSlug === activeRestaurant.slug)
      : [];

    if (!activeRestaurant) {
      return (
        <View style={styles.emptyCart}>
          <Text style={styles.emptyCartTitle}>Restaurant not found</Text>
          <Text style={styles.emptyCartText}>This restaurant may no longer be available.</Text>
          <ActionButton label="Back to home" onPress={() => setScreen('home')} />
        </View>
      );
    }

    return (
      <>
        <ScrollView
          contentContainerStyle={[styles.detailScroll, { paddingBottom: 96 + insets.bottom }]}
          showsVerticalScrollIndicator={false}
        >
          <ImageBackground
            source={{ uri: activeRestaurant.image }}
            style={styles.restaurantHero}
            imageStyle={styles.restaurantHeroImage}
          >
            <View style={styles.heroControls}>
              <Pressable
                style={({ pressed }) => [styles.roundButton, pressed && styles.favoritePressed]}
                onPress={goBackOrHome}
                accessibilityLabel="Back to home"
              >
                <Text style={styles.controlGlyph}>‹</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.roundButton, pressed && styles.favoritePressed]}
                onPress={() => toggleFavoriteRestaurant(activeRestaurant.slug)}
                accessibilityLabel={
                  isFavoriteRestaurant(activeRestaurant.slug)
                    ? `Remove ${activeRestaurant.name} from favorites`
                    : `Add ${activeRestaurant.name} to favorites`
                }
                accessibilityState={{ selected: isFavoriteRestaurant(activeRestaurant.slug) }}
              >
                <MaterialCommunityIcons
                  name={
                    isFavoriteRestaurant(activeRestaurant.slug)
                      ? 'heart'
                      : 'heart-outline'
                  }
                  size={26}
                  color={
                    isFavoriteRestaurant(activeRestaurant.slug) ? colors.red : colors.ink
                  }
                />
              </Pressable>
            </View>
          </ImageBackground>
          <View style={styles.restaurantSummary}>
            <View style={styles.logoTile}>
              <Text style={styles.logoTileText}>{activeRestaurant.name.slice(0, 3).toUpperCase()}</Text>
            </View>
            <View style={styles.summaryCopy}>
              <Text style={styles.pageTitle}>{activeRestaurant.name}</Text>
              <View style={styles.summaryMetaRow}>
                <RatingBadge value={activeRestaurant.rating} size="md" />
                <Text style={styles.summaryMeta}>◷  {activeRestaurant.time}</Text>
              </View>
            </View>
          </View>
          <Text style={styles.restaurantDescription}>{activeRestaurant.description}</Text>
          <View style={styles.menuHeading}>
            <Text style={styles.menuHeadingTitle}>Menu</Text>
            <Text style={styles.menuHeadingHint}>Popular picks</Text>
          </View>
          {restaurantMenu.length > 0 ? (
            restaurantMenu.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                onPress={() => openFood(item.id)}
                style={styles.menuCard}
              >
                <Image source={{ uri: item.image }} style={styles.menuImage} />
                <View style={styles.menuCopy}>
                  <Text style={styles.menuItemName}>{item.name}</Text>
                  <Text style={styles.restaurantDetail}>{item.description}</Text>
                  <View style={styles.menuFooter}>
                    <Text style={styles.menuPrice}>{formatCurrency(item.price)}</Text>
                    <Text style={styles.customizeAction}>Customize ›</Text>
                  </View>
                </View>
              </Pressable>
            ))
          ) : (
            <Text style={styles.emptySearch}>No items are available right now.</Text>
          )}
          <View style={styles.bottomSpacer} />
        </ScrollView>
        {itemCount > 0 ? (
          <View style={[styles.stickyCart, { paddingBottom: 12 + insets.bottom }]}>
            <Text style={styles.stickyCartInfo}>
              {itemCount} item{itemCount === 1 ? '' : 's'} · {formatCurrency(subtotal)}
            </Text>
            <Pressable style={styles.stickyCartButton} onPress={() => setScreen('cart')}>
              <Text style={styles.stickyCartButtonText}>View cart  →</Text>
            </Pressable>
          </View>
        ) : null}
      </>
    );
  };

  const renderCart = () => (
    <>
      <View style={styles.pageHeader}>
        <Pressable accessibilityLabel="Back" onPress={goBackOrHome} style={styles.backButton}>
          <Text style={styles.controlGlyph}>‹</Text>
        </Pressable>
        <Text style={styles.pageHeaderTitle}>Your Cart</Text>
        {cartLines.length > 0 ? (
          <Pressable accessibilityLabel="Clear cart" onPress={clearCart}>
            <Text style={styles.clearCart}>Clear</Text>
          </Pressable>
        ) : (
          <View style={styles.clearCartPlaceholder} />
        )}
      </View>
      <ScrollView
        style={styles.cartScroll}
        contentContainerStyle={[styles.cartContent, { paddingBottom: 24 + insets.bottom }]}
      >
        {cartLines.length === 0 ? (
          <View style={styles.emptyCart}>
            <Text style={styles.emptyCartEmoji}>🛍️</Text>
            <Text style={styles.emptyCartTitle}>Your cart is empty</Text>
            <Text style={styles.emptyCartText}>Add something delicious to get started.</Text>
            <ActionButton label="Browse restaurants" onPress={() => setScreen('home')} />
          </View>
        ) : (
          <>
            <View style={styles.cartRestaurant}>
              <Text style={styles.cartRestaurantMark}>✓</Text>
              <View>
                <Text style={styles.menuItemName}>Your selections</Text>
                <Text style={styles.restaurantDetail}>{itemCount} customized item{itemCount === 1 ? '' : 's'}</Text>
              </View>
            </View>
            {cartLines.map((line) => (
              <View key={line.key} style={styles.cartRow}>
                <Image source={{ uri: line.item.image }} style={styles.cartImage} />
                <View style={styles.cartItemCopy}>
                  <Text style={styles.menuItemName}>{line.item.name}</Text>
                  <Text style={styles.restaurantDetail}>{line.item.restaurant}</Text>
                  {line.selectedOptions.length > 0 ? (
                    <Text style={styles.cartCustomization}>{line.selectedOptions.join(' · ')}</Text>
                  ) : null}
                  {line.specialInstructions ? (
                    <Text style={styles.cartCustomization}>Note: {line.specialInstructions}</Text>
                  ) : null}
                  <Text style={styles.menuPrice}>{formatCurrency(line.unitPrice)} each</Text>
                </View>
                <View style={styles.quantityControl}>
                  <Pressable accessibilityLabel={`Decrease ${line.item.name} quantity`} onPress={() => changeCartQuantity(line.key, -1)} style={styles.quantityButton}>
                    <Text style={styles.quantityGlyph}>−</Text>
                  </Pressable>
                  <Text style={styles.quantityValue}>{line.quantity}</Text>
                  <Pressable accessibilityLabel={`Increase ${line.item.name} quantity`} onPress={() => changeCartQuantity(line.key, 1)} style={styles.quantityButton}>
                    <Text style={[styles.quantityGlyph, styles.quantityPlus]}>+</Text>
                  </Pressable>
                </View>
              </View>
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Change delivery location"
              onPress={openLocation}
              style={styles.deliveryNote}
            >
              <Text style={styles.deliveryNoteIcon}>⌖</Text>
              <View style={styles.deliveryNoteCopy}>
                <Text style={styles.menuItemName}>Deliver to your address</Text>
                <Text style={styles.restaurantDetail}>
                  {deliveryLocation?.label ?? 'Add a delivery location'}
                </Text>
              </View>
              <Text style={styles.sectionAction}>Change</Text>
            </Pressable>
            <View style={[styles.deliveryNote, styles.checkoutPhoneCard]}>
              <Text style={styles.deliveryNoteIcon}>✆</Text>
              <View style={styles.deliveryNoteCopy}>
                <Text style={styles.menuItemName}>Phone number</Text>
                <Text style={styles.restaurantDetail}>
                  Shared with the restaurant so they can call you about this delivery. Never
                  shown publicly.
                </Text>
                <TextInput
                  accessibilityLabel="Phone number for delivery"
                  placeholder={phonePlaceholder(activeRegion)}
                  placeholderTextColor={colors.muted}
                  value={checkoutPhone}
                  onChangeText={(value) => {
                    setCheckoutPhone(value);
                    if (checkoutPhoneError) setCheckoutPhoneError(null);
                  }}
                  style={styles.checkoutPhoneInput}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  returnKeyType="done"
                />
                {checkoutPhoneError ? (
                  <Text style={styles.accountError}>{checkoutPhoneError}</Text>
                ) : null}
              </View>
            </View>
          </>
        )}
      </ScrollView>
      {cartLines.length > 0 ? (
        <View style={[styles.checkoutPanel, { paddingBottom: 15 + insets.bottom }]}>
          <View style={styles.priceLine}><Text style={styles.priceLabel}>Subtotal</Text><Text style={styles.priceValue}>{formatCurrency(subtotal)}</Text></View>
          <View style={styles.priceLine}><Text style={styles.priceLabel}>Delivery Fee</Text><Text style={styles.priceValue}>{formatCurrency(deliveryFee)}</Text></View>
          <View style={styles.priceDivider} />
          <View style={styles.priceLine}><Text style={styles.totalLabel}>Total</Text><Text style={styles.totalLabel}>{formatCurrency(subtotal + deliveryFee)}</Text></View>
          {checkoutError ? <Text style={styles.checkoutError}>{checkoutError}</Text> : null}
          <ActionButton
            disabled={placingOrder}
            label={
              placingOrder
                ? 'Placing order…'
                : `Proceed to Checkout  ·  ${formatCurrency(subtotal + deliveryFee)}`
            }
            onPress={() => void handleCheckout()}
          />
        </View>
      ) : null}
    </>
  );

  const renderOrders = () => {
    if (!lastOrder) {
      return (
        <>
          <View style={styles.pageHeader}>
            <Text style={styles.pageHeaderTitle}>Your Orders</Text>
          </View>
          <ScrollView
            contentContainerStyle={[styles.orderContent, { paddingBottom: 105 + insets.bottom }]}
            showsVerticalScrollIndicator={false}
          >
            {restoringOrder ? (
              <View style={styles.emptyOrders}>
                <Text style={styles.emptyCartTitle}>Loading your order…</Text>
                <Text style={styles.emptyCartText}>
                  Checking this device for the order you placed.
                </Text>
              </View>
            ) : (
              <View style={styles.emptyOrders}>
                <Text style={styles.emptyCartEmoji}>🧾</Text>
                <Text style={styles.emptyCartTitle}>No active order</Text>
                <Text style={styles.emptyCartText}>
                  Check out from your cart and the order appears here.
                </Text>
                <ActionButton label="Browse restaurants" onPress={() => setScreen('home')} />
              </View>
            )}

            {customerSession && customerError ? (
              <Text style={styles.accountError}>{customerError}</Text>
            ) : null}
          </ScrollView>
          {renderBottomNav()}
        </>
      );
    }

    const order = lastOrder;
    const terminal = isTerminalOrder(order);
    const targetReady = new Date(order.estimatedReadyAt ?? order.placedAt);
    const totalItems = order.items.reduce((sum, item) => sum + item.quantity, 0);
    const steps = [
      {
        title: 'Order placed',
        detail: `We sent it to ${order.restaurantName} · ${formatClockTime(new Date(order.placedAt))}`,
        done: true,
      },
      {
        title: 'Accepted by the kitchen',
        detail: order.acceptedAt
          ? 'The kitchen accepted your order'
          : 'Waiting for the kitchen to accept',
        done: Boolean(order.acceptedAt),
      },
      {
        title: 'Preparing',
        detail:
          order.status === 'preparing' || order.status === 'ready'
            ? 'Your food is being prepared'
            : 'Starts once the kitchen accepts',
        done: order.status === 'preparing' || order.status === 'ready',
      },
      {
        title: 'Ready for courier',
        detail: order.readyAt
          ? 'The kitchen marked it ready'
          : 'The kitchen will mark it ready',
        done: Boolean(order.readyAt),
      },
    ];

    return (
      <>
        <View style={styles.pageHeader}>
          <Text style={styles.pageHeaderTitle}>Track Your Order</Text>
          <View style={[styles.orderStatusBadge, terminal && styles.orderStatusBadgeEnded]}>
            <View style={[styles.liveDot, terminal && styles.liveDotEnded]} />
            <Text style={[styles.orderStatusText, terminal && styles.orderStatusTextEnded]}>
              {orderStatusCopy[order.status]}
            </Text>
          </View>
        </View>
        <ScrollView
          contentContainerStyle={[styles.orderContent, { paddingBottom: 105 + insets.bottom }]}
          showsVerticalScrollIndicator={false}
        >
          {terminal ? null : (
            <View style={styles.orderIllustration}>
              <Text style={styles.scooter}>{order.status === 'ready' ? '🛵' : '🍳'}</Text>
              <View style={styles.scooterRoad} />
              <View style={styles.orderEta}>
                <Text style={styles.etaLabel}>TARGET READY</Text>
                <Text style={styles.etaTime}>{formatClockTime(targetReady)}</Text>
              </View>
            </View>
          )}
          <Text style={styles.orderTitle}>{orderHeadline(order)}</Text>
          <Text style={styles.orderSubTitle}>{orderSubtitle(order)}</Text>
          {terminal ? (
            <View style={styles.closedOrderActions}>
              <ActionButton label="Browse restaurants" onPress={() => setScreen('home')} />
            </View>
          ) : (
            <View style={styles.timeline}>
              {steps.map((step, index) => (
                <View key={step.title} style={styles.timelineRow}>
                  <View style={styles.timelineTrack}>
                    <View style={[styles.timelineDot, step.done && styles.timelineDotDone]}>
                      {step.done ? <Text style={styles.timelineCheck}>✓</Text> : null}
                    </View>
                    {index < steps.length - 1 ? (
                      <View style={[styles.timelineLine, step.done && styles.timelineLineDone]} />
                    ) : null}
                  </View>
                  <View style={styles.timelineCopy}>
                    <Text style={[styles.timelineTitle, !step.done && styles.mutedText]}>
                      {step.title}
                    </Text>
                    <Text style={styles.timelineDetail}>{step.detail}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}
          {canCancelOrder ? (
            <View style={styles.cancelOrderCard}>
              {cancelPanelOpen ? (
                <>
                  <Text style={styles.cancelOrderTitle}>Cancel this order?</Text>
                  <Text style={styles.cancelOrderCopy}>
                    The kitchen has not started cooking yet. Once you cancel, this
                    order cannot be restored.
                  </Text>
                  {cancelError ? (
                    <Text style={styles.cancelOrderError}>{cancelError}</Text>
                  ) : null}
                  <View style={styles.cancelOrderConfirm}>
                    <ActionButton
                      label={cancellingOrder ? 'Cancelling…' : 'Yes, cancel order'}
                      onPress={() => void handleCancelOrder()}
                      disabled={cancellingOrder}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Keep my order"
                      disabled={cancellingOrder}
                      onPress={() => {
                        setCancelPanelOpen(false);
                        setCancelError(null);
                      }}
                      style={({ pressed }) => [
                        styles.cancelOrderKeep,
                        pressed && !cancellingOrder && styles.pressed,
                      ]}
                    >
                      <Text style={styles.cancelOrderKeepText}>Keep my order</Text>
                    </Pressable>
                  </View>
                </>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Cancel order"
                  onPress={() => setCancelPanelOpen(true)}
                  style={({ pressed }) => [
                    styles.cancelOrderLinkButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.cancelOrderLink}>Cancel order</Text>
                </Pressable>
              )}
            </View>
          ) : null}
          <View style={styles.orderSummaryCard}>
            <View style={styles.orderSummaryMark}>
              <Text style={styles.orderSummaryMarkText}>#{order.shortCode}</Text>
            </View>
            <View style={styles.orderSummaryCopy}>
              <Text style={styles.menuItemName}>{order.restaurantName}</Text>
              <Text style={styles.restaurantDetail}>
                {totalItems} item{totalItems === 1 ? '' : 's'} ·{' '}
                {formatCurrency(order.totalNgwee / 100)} · cash on
                delivery
              </Text>
            </View>
          </View>
          <View style={styles.trackingNote}>
            <Text style={styles.trackingNoteTitle}>
              {terminal ? 'This order is closed' : 'Status updates while this screen is open'}
            </Text>
            <Text style={styles.trackingNoteCopy}>
              {terminal
                ? 'It stays on this device until you place another order.'
                : 'The kitchen updates this order live. Courier pickup and payment capture arrive in the next milestone.'}
            </Text>
          </View>
        </ScrollView>
        {renderBottomNav()}
      </>
    );
  };

  const renderProfile = () => (
    <>
      <ScrollView
        contentContainerStyle={[styles.profileContent, { paddingBottom: 105 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        {customerSessionLoading ? (
          <ActivityIndicator color={colors.red} style={styles.profileLoader} />
        ) : customerSession ? (
          <View style={styles.profileHeader}>
            <View style={styles.profileAvatar}>
              <Text style={styles.profileAvatarText}>
                {(customerSession.user.user_metadata?.full_name as string | undefined)
                  ?.slice(0, 1)
                  .toUpperCase() ??
                  customerSession.user.email?.slice(0, 1).toUpperCase() ??
                  'C'}
              </Text>
            </View>
            <View style={styles.profileCopy}>
              <Text style={styles.pageTitle}>
                {(customerSession.user.user_metadata?.full_name as string | undefined) ??
                  'Your account'}
              </Text>
              <Text style={styles.restaurantDetail}>{customerSession.user.email}</Text>
            </View>
          </View>
        ) : (
          <View style={styles.accountCard}>
            <Text style={styles.accountTitle}>
              {customerMode === 'signin'
                ? 'Sign in to QuickEats'
                : customerMode === 'signup'
                  ? 'Create your account'
                  : 'Reset your password'}
            </Text>
            <Text style={styles.accountSubtitle}>
              {customerMode === 'reset'
                ? 'Enter the email on your account and we will send a reset link.'
                : 'Save your order history and keep customer orders linked to your account.'}
            </Text>
            {customerMode === 'reset' ? null : (
              <View style={styles.accountTabs}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: customerMode === 'signin' }}
                  onPress={() => {
                    setCustomerMode('signin');
                    setCustomerError(null);
                    setCustomerNotice(null);
                  }}
                  style={[
                    styles.accountTab,
                    customerMode === 'signin' && styles.accountTabSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.accountTabText,
                      customerMode === 'signin' && styles.accountTabTextSelected,
                    ]}
                  >
                    Sign in
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: customerMode === 'signup' }}
                  onPress={() => {
                    setCustomerMode('signup');
                    setCustomerError(null);
                    setCustomerNotice(null);
                  }}
                  style={[
                    styles.accountTab,
                    customerMode === 'signup' && styles.accountTabSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.accountTabText,
                      customerMode === 'signup' && styles.accountTabTextSelected,
                    ]}
                  >
                    Create account
                  </Text>
                </Pressable>
              </View>
            )}
            {customerMode === 'signup' ? (
              <TextInput
                accessibilityLabel="Full name"
                placeholder="Full name"
                placeholderTextColor={colors.muted}
                value={customerName}
                onChangeText={setCustomerName}
                style={styles.accountInput}
                autoCapitalize="words"
                autoComplete="name"
                textContentType="name"
                returnKeyType="next"
              />
            ) : null}
            <TextInput
              accessibilityLabel="Email address"
              placeholder="Email address"
              placeholderTextColor={colors.muted}
              value={customerEmail}
              onChangeText={setCustomerEmail}
              style={styles.accountInput}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType={customerMode === 'reset' ? 'done' : 'next'}
              onSubmitEditing={
                customerMode === 'reset' ? () => void submitCustomerAuth() : undefined
              }
            />
            {customerMode === 'reset' ? null : (
              <>
                <View style={styles.passwordRow}>
                  <TextInput
                    accessibilityLabel="Password"
                    placeholder={customerMode === 'signup' ? 'Password' : 'Password'}
                    placeholderTextColor={colors.muted}
                    value={customerPassword}
                    onChangeText={setCustomerPassword}
                    style={styles.passwordInput}
                    secureTextEntry={!customerShowPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete={customerMode === 'signup' ? 'new-password' : 'current-password'}
                    textContentType={customerMode === 'signup' ? 'newPassword' : 'password'}
                    returnKeyType={customerMode === 'signup' ? 'next' : 'done'}
                    onSubmitEditing={
                      customerMode === 'signup' ? undefined : () => void submitCustomerAuth()
                    }
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      customerShowPassword ? 'Hide password' : 'Show password'
                    }
                    onPress={() => setCustomerShowPassword((current) => !current)}
                    style={styles.passwordToggle}
                    hitSlop={8}
                  >
                    <Text style={styles.passwordToggleText}>
                      {customerShowPassword ? 'Hide' : 'Show'}
                    </Text>
                  </Pressable>
                </View>
                {customerMode === 'signup' ? (
                  <TextInput
                    accessibilityLabel="Confirm password"
                    placeholder="Confirm password"
                    placeholderTextColor={colors.muted}
                    value={customerConfirmPassword}
                    onChangeText={setCustomerConfirmPassword}
                    style={styles.accountInput}
                    secureTextEntry={!customerShowPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    returnKeyType="done"
                    onSubmitEditing={() => void submitCustomerAuth()}
                  />
                ) : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Forgot password"
                    onPress={() => {
                      setCustomerMode('reset');
                      setCustomerError(null);
                      setCustomerNotice(null);
                      setCustomerPassword('');
                    }}
                    style={styles.accountLinkRow}
                    hitSlop={6}
                  >
                    <Text style={styles.accountLinkText}>Forgot password?</Text>
                  </Pressable>
                )}
              </>
            )}
            {customerError ? <Text style={styles.accountError}>{customerError}</Text> : null}
            {customerNotice ? <Text style={styles.accountNotice}>{customerNotice}</Text> : null}
            {customerNeedsConfirmation ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: customerBusy }}
                disabled={customerBusy}
                onPress={() => void resendCustomerConfirmation()}
                style={styles.accountSecondary}
              >
                <Text style={styles.accountSecondaryText}>Resend confirmation email</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                customerMode === 'signin'
                  ? 'Sign in to your account'
                  : customerMode === 'signup'
                    ? 'Create your account'
                    : 'Send reset link'
              }
              accessibilityState={{ disabled: customerBusy }}
              disabled={customerBusy}
              onPress={() => void submitCustomerAuth()}
              style={({ pressed }) => [
                styles.accountSubmit,
                customerBusy && styles.actionButtonDisabled,
                pressed && !customerBusy && styles.pressed,
              ]}
            >
              {customerBusy ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.accountSubmitText}>
                  {customerMode === 'signin'
                    ? 'Sign in'
                    : customerMode === 'signup'
                      ? 'Create account'
                      : 'Send reset link'}
                </Text>
              )}
            </Pressable>
            {customerMode === 'reset' ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setCustomerMode('signin');
                  setCustomerError(null);
                  setCustomerNotice(null);
                }}
                style={styles.accountLinkRow}
                hitSlop={6}
              >
                <Text style={styles.accountLinkText}>Back to sign in</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        {customerSession ? (
          <View style={styles.profileOrderSection}>
            <View style={styles.profileOrderHeader}>
              <Text style={styles.profileOrderTitle}>Your orders</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void refreshCustomerOrders()}
                hitSlop={8}
              >
                <Text style={styles.sectionAction}>
                  {customerOrdersLoading ? 'Refreshing…' : 'Refresh'}
                </Text>
              </Pressable>
            </View>
            {customerOrdersError ? (
              <Text style={styles.accountError}>{customerOrdersError}</Text>
            ) : customerOrdersLoading && customerOrders.length === 0 ? (
              <ActivityIndicator color={colors.red} />
            ) : customerOrders.length === 0 ? (
              <Text style={styles.profileOrderEmpty}>
                Orders placed while signed in will appear here.
              </Text>
            ) : (
              customerOrders.map((order) => (
                <Pressable
                  key={order.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setLastOrder(order);
                    setTrackingToken(order.trackingToken);
                    setScreen('orders');
                  }}
                  style={styles.profileOrderRow}
                >
                  <View style={styles.profileOrderCopy}>
                    <Text style={styles.profileOrderCode}>#{order.shortCode}</Text>
                    <Text style={styles.profileOrderRestaurant}>{order.restaurantName}</Text>
                    <Text style={styles.profileOrderMeta}>
                      {order.status} · {formatCurrency(order.totalNgwee / 100)}
                    </Text>
                  </View>
                  <Text style={styles.profileChevron}>›</Text>
                </Pressable>
              ))
            )}
          </View>
        ) : null}

        {customerSession ? (
          <View style={styles.addressSection}>
            <View style={styles.profileOrderHeader}>
              <Text style={styles.profileOrderTitle}>Saved addresses</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setAddressManagerOpen((current) => !current);
                  resetAddressForm();
                }}
                hitSlop={8}
              >
                <Text style={styles.sectionAction}>
                  {addressManagerOpen ? 'Close' : 'Manage'}
                </Text>
              </Pressable>
            </View>
            {addressesError ? (
              <Text style={styles.accountError}>{addressesError}</Text>
            ) : addressesLoading ? (
              <ActivityIndicator color={colors.red} />
            ) : addresses.length === 0 ? (
              <Text style={styles.profileOrderEmpty}>
                No saved addresses yet. Add one for faster checkout.
              </Text>
            ) : (
              addresses.map((address) => (
                <View key={address.id} style={styles.addressRow}>
                  <View style={styles.profileOrderCopy}>
                    <Text style={styles.profileOrderCode}>{address.label}</Text>
                    <Text style={styles.profileOrderRestaurant}>{address.address}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${address.label}`}
                    onPress={() => {
                      setAddressEditingId(address.id);
                      setAddressLabel(address.label);
                      setAddressValue(address.address);
                      setAddressManagerOpen(true);
                    }}
                    hitSlop={8}
                  >
                    <Text style={styles.sectionAction}>Edit</Text>
                  </Pressable>
                </View>
              ))
            )}

            {addressManagerOpen ? (
              <View style={styles.addressForm}>
                <TextInput
                  accessibilityLabel="Address label"
                  placeholder="Label, e.g. Home"
                  placeholderTextColor={colors.muted}
                  value={addressLabel}
                  onChangeText={setAddressLabel}
                  style={styles.accountInput}
                />
                <TextInput
                  accessibilityLabel="Saved address"
                  placeholder="Address or area"
                  placeholderTextColor={colors.muted}
                  value={addressValue}
                  onChangeText={setAddressValue}
                  style={styles.accountInput}
                />
                {addressError ? (
                  <Text style={styles.accountError}>{addressError}</Text>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{
                    disabled:
                      addressBusy ||
                      !addressLabel.trim() ||
                      !addressValue.trim(),
                  }}
                  disabled={
                    addressBusy ||
                    !addressLabel.trim() ||
                    !addressValue.trim()
                  }
                  onPress={() => void submitAddress()}
                  style={styles.accountSubmit}
                >
                  {addressBusy ? (
                    <ActivityIndicator color={colors.white} />
                  ) : (
                    <Text style={styles.accountSubmitText}>
                      {addressEditingId ? 'Update address' : 'Save address'}
                    </Text>
                  )}
                </Pressable>
                {addressEditingId ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={async () => {
                      setAddressBusy(true);
                      setAddressError(null);
                      try {
                        await removeAddress(addressEditingId);
                        resetAddressForm();
                      } catch (error) {
                        setAddressError(
                          error instanceof Error
                            ? error.message
                            : 'Could not delete this address.',
                        );
                      } finally {
                        setAddressBusy(false);
                      }
                    }}
                    style={styles.addressDeleteButton}
                  >
                    <Text style={styles.addressDeleteText}>Delete address</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.profileMenu}>
          {(customerSession
            ? ([
                { icon: '▤', label: 'My Orders', onPress: () => setScreen('orders') },
                { icon: '▦', label: 'Restaurant portal', onPress: () => router.push('/merchant') },
                {
                  icon: '⌖',
                  label: 'Addresses',
                  onPress: () => {
                    setAddressManagerOpen(true);
                    setScreen('profile');
                  },
                },
                // Not connected yet: shown as labelled rows, not dead buttons.
                { icon: '▣', label: 'Payment Methods' },
                { icon: '♧', label: 'Notifications' },
                { icon: '?', label: 'Help & Support' },
                { icon: 'ⓘ', label: 'About QuickEats' },
              ] as ProfileMenuOption[])
            : // Signed out, Profile is the sign-in card plus the staff door. Account
              // rows would look tappable and do nothing, and "My Orders" is already
              // the Orders tab.
              ([
                { icon: '▦', label: 'Restaurant portal', onPress: () => router.push('/merchant') },
              ] as ProfileMenuOption[])
          ).map((option) =>
            option.onPress ? (
              <Pressable
                key={option.label}
                accessibilityRole="button"
                accessibilityLabel={option.label}
                style={styles.profileMenuRow}
                onPress={option.onPress}
              >
                <Text style={styles.profileMenuIcon}>{option.icon}</Text>
                <Text style={styles.profileMenuLabel}>{option.label}</Text>
                <Text style={styles.profileChevron}>›</Text>
              </Pressable>
            ) : (
              <View key={option.label} style={styles.profileMenuRow}>
                <Text style={styles.profileMenuIcon}>{option.icon}</Text>
                <Text style={styles.profileMenuLabel}>{option.label}</Text>
                <Text style={styles.profileSoon}>Coming soon</Text>
              </View>
            ),
          )}
        </View>
        {customerSession ? (
          <Pressable
            style={styles.logoutButton}
            onPress={() => void signOutCustomerAccount()}
          >
            <Text style={styles.logoutText}>Sign Out</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      {renderBottomNav()}
    </>
  );

  function renderBottomNav() {
    const active: Screen = screen === 'restaurant' || screen === 'welcome' ? 'home' : screen;
    const tabs: {
      key: Screen;
      icon: ComponentProps<typeof MaterialCommunityIcons>['name'];
      label: string;
    }[] = [
      { key: 'home', icon: 'home-outline', label: 'Home' },
      { key: 'orders', icon: 'receipt-outline', label: 'Orders' },
      { key: 'cart', icon: 'cart-outline', label: 'Cart' },
      { key: 'profile', icon: 'account-outline', label: 'Profile' },
    ];
    return (
      <View style={[styles.bottomNav, { height: 74 + insets.bottom, paddingBottom: 7 + insets.bottom }]}>
        {tabs.map((tab) => (
          <Pressable
            key={tab.key}
            accessibilityRole="button"
            accessibilityState={{ selected: active === tab.key }}
            onPress={() => setScreen(tab.key)}
            style={styles.navItem}
          >
            <View>
              <MaterialCommunityIcons
                name={tab.icon}
                size={24}
                color={active === tab.key ? colors.redDark : colors.muted}
              />
              {tab.key === 'cart' && itemCount > 0 ? (
                <View style={styles.navBadge}>
                  <Text style={styles.navBadgeText}>{itemCount > 9 ? '9+' : itemCount}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.navLabel, active === tab.key && styles.navActive]}>{tab.label}</Text>
          </Pressable>
        ))}
      </View>
    );
  }

  return (
    <SafeAreaView
      style={[
        styles.safeArea,
        screen === 'welcome' && styles.safeAreaWelcome,
        screen === 'home' && styles.safeAreaHome,
        (screen === 'cart' || screen === 'orders') && styles.safeAreaWhite,
      ]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar style={screen === 'welcome' ? 'light' : 'dark'} />
      {screen === 'welcome' ? renderWelcome() : (
        <View style={styles.appShell}>
          {screen === 'home' ? renderHome() : null}
          {screen === 'restaurant' ? renderRestaurant() : null}
          {screen === 'cart' ? renderCart() : null}
          {screen === 'orders' ? renderOrders() : null}
          {screen === 'profile' ? renderProfile() : null}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  safeAreaWelcome: { backgroundColor: colors.ink },
  safeAreaHome: { backgroundColor: colors.white },
  safeAreaWhite: { backgroundColor: colors.white },
  appShell: { flex: 1, backgroundColor: colors.canvas },
  scrollContent: { paddingHorizontal: 16, paddingTop: 0, paddingBottom: 112 },
  homeStickyHeader: {
    marginHorizontal: -16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.white,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    zIndex: 2,
  },
  homeStickyHeaderScrolled: {
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 5,
  },
  homeTopBar: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  homeLeftColumn: { flex: 1, minWidth: 0 },
  homeBrand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  homeBrandLogo: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.red,
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeBrandLogoGlyph: {
    color: colors.white,
    fontSize: 24,
    lineHeight: 26,
    fontWeight: '900',
  },
  homeBrandWordmark: { flexDirection: 'row', alignItems: 'baseline' },
  homeBrandWordmarkQuick: { color: colors.ink, fontSize: 26, fontWeight: '900' },
  homeBrandWordmarkEats: { color: colors.red, fontSize: 26, fontWeight: '900' },
  expandedHeader: { marginTop: 12 },
  menuButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.canvas,
  },
  menuStatus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, backgroundColor: colors.paleRed, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 16 },
  menuStatusText: { flex: 1, color: colors.redDark, fontSize: 12, fontWeight: '600' },
  menuStatusAction: { color: colors.redDark, fontSize: 12, fontWeight: '800' },
  searchBox: { minHeight: 50, borderRadius: 14, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  searchIcon: { fontSize: 24, color: colors.muted, marginRight: 9, lineHeight: 28 },
  searchInput: { flex: 1, color: colors.ink, fontSize: 14, paddingVertical: 10 },
  clearSearch: { color: colors.muted, fontSize: 24, paddingLeft: 8 },
  categoryScrollSticky: {
    marginHorizontal: -16,
    marginTop: 12,
  },
  categoryListSticky: {
    gap: 10,
    paddingHorizontal: 16,
  },
  promo: { height: 178, borderRadius: radii.hero, overflow: 'hidden', marginTop: 16, marginBottom: 24, justifyContent: 'center' },
  promoImage: { borderRadius: radii.hero },
  promoScrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(23,23,23,0.52)' },
  promoContent: { paddingHorizontal: 20, paddingVertical: 18 },
  promoTag: { color: colors.promoTagText, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 7 },
  promoTitle: { color: colors.white, fontSize: 22, lineHeight: 27, fontWeight: '800' },
  promoButton: { backgroundColor: colors.red, alignSelf: 'flex-start', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, marginTop: 12 },
  promoButtonText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { color: colors.ink, fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  sectionAction: { color: colors.redDark, fontSize: 13, fontWeight: '700' },
  sectionActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  sectionActionPillPressed: { opacity: 0.7 },
  sectionActionPillText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  sectionActionPillChevron: { color: colors.ink, fontSize: 14, lineHeight: 16, marginTop: -1 },
  popularRestaurantCarousel: { gap: 14, paddingBottom: 26, paddingRight: 16 },
  popularRestaurantCard: { width: 286, gap: 9 },
  popularRestaurantPhoto: {
    width: '100%',
    aspectRatio: 2,
    borderRadius: radii.hero,
    overflow: 'hidden',
    backgroundColor: colors.imagePlaceholder,
  },
  popularRestaurantImage: StyleSheet.absoluteFill,
  popularRestaurantImagePress: StyleSheet.absoluteFill,
  popularFavoriteButton: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 1,
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  restaurantOfferBadge: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    maxWidth: '78%',
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  restaurantOfferText: { color: colors.redDark, fontSize: 11, fontWeight: '800' },
  popularRestaurantInfo: { paddingHorizontal: 6, gap: 4 },
  popularRestaurantNameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  popularRestaurantName: { flex: 1, color: colors.ink, fontSize: 16, fontWeight: '800' },
  popularRestaurantMeta: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  popularRestaurantTime: { color: colors.homeSecondary, fontSize: 12, fontWeight: '600' },
  popularRestaurantDetail: { flex: 1, color: colors.homeSecondary, fontSize: 12, textAlign: 'right' },
  cardPressed: { opacity: 0.82 },
  favoritePressed: { opacity: 0.72, transform: [{ scale: 0.94 }] },
  imagePressPressed: { backgroundColor: 'rgba(23, 23, 23, 0.08)' },
  discoverySection: { marginTop: 28, paddingBottom: 8 },
  discoveryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  discoveryTitle: {
    flexShrink: 1,
    color: colors.ink,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  discoveryCountBadge: {
    borderRadius: 999,
    backgroundColor: colors.paleRed,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  discoveryCountText: { color: colors.redDark, fontSize: 11, fontWeight: '800' },
  discoverySort: {
    marginTop: 12,
    flexDirection: 'row',
    gap: 3,
    padding: 3,
    borderRadius: 12,
    backgroundColor: colors.canvas,
  },
  discoverySortButton: {
    flex: 1,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 9,
    paddingHorizontal: 4,
  },
  discoverySortButtonSelected: { backgroundColor: colors.white },
  discoverySortText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  discoverySortTextSelected: { color: colors.redDark, fontWeight: '800' },
  discoverySortCaret: { color: colors.muted, fontSize: 10, lineHeight: 12 },
  ratingMenu: {
    marginTop: 8,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 12,
  },
  ratingMenuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  ratingMenuTitle: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  ratingMenuClear: { color: colors.redDark, fontSize: 12, fontWeight: '800' },
  ratingMenuRowPressed: { opacity: 0.72 },
  ratingStars: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 2,
  },
  ratingStarButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
  },
  ratingStarButtonPressed: { backgroundColor: colors.paleRed },
  ratingStar: { color: colors.muted, fontSize: 30, lineHeight: 34 },
  ratingStarOn: { color: colors.amber },
  ratingMenuHint: { color: colors.muted, fontSize: 12 },
  discoveryFilterRow: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  discoveryFilterLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  discoveryFilterChip: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.red,
    backgroundColor: colors.paleRed,
    paddingHorizontal: 11,
  },
  discoveryFilterChipText: { color: colors.redDark, fontSize: 12, fontWeight: '800' },
  discoveryFilterChipSearchText: {
    flexShrink: 1,
    color: colors.redDark,
    fontSize: 12,
    fontWeight: '800',
  },
  discoveryFilterChipX: { color: colors.redDark, fontSize: 16, lineHeight: 18 },
  discoveryList: { marginTop: 14, gap: 22 },
  discoveryCard: { gap: 9 },
  discoveryPhoto: {
    width: '100%',
    aspectRatio: 2,
    borderRadius: radii.hero,
    overflow: 'hidden',
    backgroundColor: colors.imagePlaceholder,
  },
  discoveryImage: StyleSheet.absoluteFill,
  discoveryImagePress: StyleSheet.absoluteFill,
  discoveryCardCopy: { paddingHorizontal: 6, gap: 4 },
  discoveryNameRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  discoveryName: { flex: 1, color: colors.ink, fontSize: 16, fontWeight: '800' },
  discoveryMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  discoveryMetaLeft: {
    flexShrink: 0,
    color: colors.homeSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  discoveryCuisine: {
    flex: 1,
    color: colors.muted,
    fontSize: 12,
    textAlign: 'right',
  },
  discoveryEndNote: {
    marginTop: 16,
    marginBottom: 6,
    color: colors.muted,
    fontSize: 12,
    textAlign: 'center',
  },
  discoveryEmpty: { marginTop: 14, alignItems: 'center', gap: 8, paddingVertical: 18 },
  discoveryEmptyTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  discoveryEmptyText: {
    maxWidth: 280,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  discoveryResetButton: {
    marginTop: 4,
    borderRadius: 22,
    backgroundColor: colors.paleRed,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  discoveryResetText: { color: colors.redDark, fontSize: 13, fontWeight: '700' },
  restaurantDetail: { color: colors.muted, fontSize: 12 },
  restaurantMeta: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 9 },
  emptySearch: { color: colors.homeSecondary, fontSize: 14, marginBottom: 24 },
  categoryChip: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 24, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  categoryChipSelected: {
    backgroundColor: colors.redChip,
    borderColor: colors.redChip,
  },
  categoryEmoji: { fontSize: 17 },
  categoryLabel: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  categoryLabelSelected: { color: colors.white },
  addButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.redDark, alignItems: 'center', justifyContent: 'center' },
  addButtonText: { color: colors.white, fontSize: 25, lineHeight: 29, fontWeight: '500' },
  welcome: { flex: 1, backgroundColor: colors.ink, justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 42, paddingBottom: 26 },
  welcomeScrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(18,16,16,0.68)' },
  welcomeBrand: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  brandMark: { width: 76, height: 76, borderRadius: 22, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  brandMarkText: { color: colors.white, fontSize: 44, fontWeight: '800' },
  welcomeTitle: { color: colors.white, fontSize: 35, fontWeight: '800', letterSpacing: -1 },
  redText: { color: colors.red },
  welcomeSubtitle: { color: colors.welcomeSubtitle, fontSize: 15, textAlign: 'center', marginTop: 2 },
  welcomeActions: { gap: 13, alignItems: 'center', justifyContent: 'flex-end', minHeight: 100 },
  actionButton: { minHeight: 52, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.red, paddingHorizontal: 22, width: '100%' },
  actionButtonDisabled: { opacity: 0.6 },
  actionButtonText: { color: colors.white, fontSize: 15, fontWeight: '800' },
  actionButtonSecondary: { backgroundColor: colors.paleRed },
  actionButtonSecondaryText: { color: colors.redDark },
  pressed: { opacity: 0.84 },
  loginButton: { paddingHorizontal: 20, paddingVertical: 8 },
  loginText: { color: colors.white, fontSize: 15, fontWeight: '700' },
  bottomNav: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 74, paddingBottom: 7, paddingTop: 8, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  navItem: { width: '25%', height: 52, alignItems: 'center', justifyContent: 'center', gap: 3 },
  navLabel: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  navActive: { color: colors.redDark, fontWeight: '800' },
  navBadge: { position: 'absolute', top: -4, right: -9, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  navBadgeText: { color: colors.white, fontSize: 9, fontWeight: '800' },
  detailScroll: { paddingBottom: 96 },
  restaurantHero: { height: 205, backgroundColor: colors.ink },
  restaurantHeroImage: { opacity: 0.92 },
  heroControls: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12 },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: radii.pill,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlGlyph: { color: colors.ink, fontSize: 28, lineHeight: 30, fontWeight: '500' },
  restaurantSummary: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 18, paddingTop: 16 },
  logoTile: { width: 58, height: 58, borderRadius: 14, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  logoTileText: { color: colors.white, fontWeight: '900', fontSize: 17 },
  summaryCopy: { gap: 4 },
  pageTitle: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  summaryMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  summaryMeta: { color: colors.muted, fontSize: 12 },
  restaurantDescription: { marginHorizontal: 18, marginTop: 12, marginBottom: 19, color: colors.muted, fontSize: 13 },
  menuHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 11 },
  menuHeadingTitle: { color: colors.ink, fontSize: 19, fontWeight: '800' },
  menuHeadingHint: { color: colors.muted, fontSize: 12 },
  menuCard: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 11, padding: 10, gap: 12, borderRadius: radii.card, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  menuImage: { width: 88, height: 92, borderRadius: radii.control, backgroundColor: colors.canvas },
  menuCopy: { flex: 1, justifyContent: 'center', gap: 5 },
  menuItemName: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  menuFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 3 },
  menuPrice: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  customizeAction: { color: colors.redDark, fontSize: 12, fontWeight: '700' },
  bottomSpacer: { height: 20 },
  stickyCart: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line, paddingHorizontal: 18, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stickyCartInfo: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  stickyCartButton: { backgroundColor: colors.red, borderRadius: 23, paddingHorizontal: 20, paddingVertical: 12 },
  stickyCartButtonText: { color: colors.white, fontSize: 13, fontWeight: '800' },
  pageHeader: { height: 58, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.line },
  backButton: { width: 38, height: 38, justifyContent: 'center' },
  pageHeaderTitle: { color: colors.ink, fontSize: 18, fontWeight: '800' },
  clearCart: { color: colors.redDark, fontSize: 13, fontWeight: '700' },
  clearCartPlaceholder: { width: 38 },
  cartScroll: { flex: 1 },
  cartContent: { padding: 18, paddingBottom: 24, flexGrow: 1 },
  cartRestaurant: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: colors.line, marginBottom: 5 },
  cartRestaurantMark: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.red, color: colors.white, textAlign: 'center', textAlignVertical: 'center', fontSize: 18, fontWeight: '900', overflow: 'hidden' },
  cartRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  cartImage: { width: 67, height: 67, borderRadius: 12, backgroundColor: colors.canvas },
  cartItemCopy: { flex: 1, gap: 6 },
  cartCustomization: { color: colors.muted, fontSize: 11, lineHeight: 15 },
  quantityControl: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.quantityTrack, borderRadius: 20, paddingHorizontal: 4, paddingVertical: 3, gap: 5 },
  quantityButton: { width: 27, height: 27, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  quantityGlyph: { color: colors.ink, fontSize: 20, lineHeight: 22 },
  quantityPlus: { color: colors.redDark },
  quantityValue: { minWidth: 16, color: colors.ink, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  deliveryNote: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 18, padding: 13, backgroundColor: colors.white, borderRadius: radii.control },
  checkoutPhoneCard: { alignItems: 'flex-start', marginTop: 12 },
  checkoutPhoneInput: { alignSelf: 'stretch', minHeight: 46, borderRadius: 10, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, color: colors.ink, fontSize: 14, marginTop: 4, marginBottom: 2 },
  deliveryNoteIcon: { color: colors.redDark, fontSize: 22 },
  deliveryNoteCopy: { flex: 1, gap: 4 },
  checkoutPanel: { paddingHorizontal: 18, paddingTop: 13, paddingBottom: 15, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line, gap: 10 },
  checkoutError: { color: colors.redDark, fontSize: 12, lineHeight: 17 },
  priceLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  priceLabel: { color: colors.muted, fontSize: 13 },
  priceValue: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  priceDivider: { height: 1, backgroundColor: colors.line, marginVertical: 2 },
  totalLabel: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  emptyCart: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, gap: 12 },
  emptyCartEmoji: { fontSize: 46, marginBottom: 3 },
  emptyCartTitle: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  emptyCartText: { color: colors.muted, fontSize: 14, textAlign: 'center', marginBottom: 9 },
  emptyOrders: { minHeight: 480, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 20 },
  orderContent: { padding: 20, paddingBottom: 105 },
  orderStatusBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.successSoft, borderRadius: 16, paddingVertical: 6, paddingHorizontal: 9 },
  orderStatusBadgeEnded: { backgroundColor: colors.paleRed },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.successDot },
  liveDotEnded: { backgroundColor: colors.red },
  orderStatusText: { color: colors.successInk, fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  orderStatusTextEnded: { color: colors.redDark },
  orderIllustration: { height: 210, borderRadius: 22, backgroundColor: colors.paleRed, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 22 },
  scooter: { fontSize: 94, zIndex: 1 },
  scooterRoad: { position: 'absolute', left: 22, right: 22, bottom: 48, height: 3, backgroundColor: colors.scooterRoad },
  orderEta: { position: 'absolute', right: 13, top: 13, backgroundColor: colors.white, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center' },
  etaLabel: { color: colors.muted, fontSize: 8, fontWeight: '800', letterSpacing: 0.6 },
  etaTime: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 3 },
  orderTitle: { color: colors.ink, fontSize: 21, fontWeight: '800', textAlign: 'center' },
  orderSubTitle: { color: colors.muted, fontSize: 13, textAlign: 'center', marginTop: 6, marginBottom: 23 },
  timeline: { paddingVertical: 5 },
  closedOrderActions: { paddingTop: 14 },
  timelineRow: { flexDirection: 'row', minHeight: 63 },
  timelineTrack: { width: 28, alignItems: 'center' },
  timelineDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.timelineIdle, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  timelineDotDone: { backgroundColor: colors.red, borderColor: colors.red },
  timelineCheck: { color: colors.white, fontSize: 11, fontWeight: '900' },
  timelineLine: { width: 2, flex: 1, backgroundColor: colors.timelineLine, marginVertical: -1 },
  timelineLineDone: { backgroundColor: colors.red },
  timelineCopy: { paddingLeft: 12, paddingTop: 1, gap: 4 },
  timelineTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  timelineDetail: { color: colors.muted, fontSize: 11 },
  mutedText: { color: colors.muted },
  orderSummaryCard: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 14, padding: 14, backgroundColor: colors.white, borderRadius: radii.card },
  orderSummaryMark: { minWidth: 66, height: 44, paddingHorizontal: 10, borderRadius: 12, backgroundColor: colors.paleRed, alignItems: 'center', justifyContent: 'center' },
  orderSummaryMarkText: { color: colors.redDark, fontSize: 12, fontWeight: '900', letterSpacing: 0.4 },
  orderSummaryCopy: { flex: 1, gap: 4 },
  trackingNote: { marginTop: 14, padding: 14, borderRadius: radii.control, backgroundColor: colors.canvas, borderWidth: 1, borderColor: colors.line, gap: 5 },
  trackingNoteTitle: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  trackingNoteCopy: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  cancelOrderCard: { marginTop: 16, padding: 15, borderRadius: radii.card, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  cancelOrderTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  cancelOrderCopy: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 5 },
  cancelOrderError: { color: colors.redDark, fontSize: 12, lineHeight: 17, marginTop: 9 },
  cancelOrderConfirm: { marginTop: 13, gap: 4 },
  cancelOrderKeep: { alignItems: 'center', paddingVertical: 11 },
  cancelOrderKeepText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  cancelOrderLinkButton: { alignSelf: 'flex-start', paddingVertical: 2, paddingRight: 10 },
  cancelOrderLink: { color: colors.redDark, fontSize: 13, fontWeight: '800', textDecorationLine: 'underline' },
  profileContent: { padding: 20, paddingTop: 27, paddingBottom: 105 },
  profileLoader: { marginVertical: 28 },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 23 },
  profileAvatar: { width: 61, height: 61, borderRadius: 31, backgroundColor: colors.imagePlaceholder, alignItems: 'center', justifyContent: 'center' },
  profileAvatarText: { color: colors.redDark, fontSize: 24, fontWeight: '800' },
  profileCopy: { flex: 1, gap: 4 },
  profileSettings: { color: colors.ink, fontSize: 22 },
  accountCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 18,
    marginBottom: 20,
  },
  accountTitle: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  accountSubtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 6,
    marginBottom: 16,
  },
  accountTabs: {
    flexDirection: 'row',
    backgroundColor: colors.canvas,
    borderRadius: 12,
    padding: 4,
    marginBottom: 14,
  },
  accountTab: {
    flex: 1,
    minHeight: 44,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountTabSelected: { backgroundColor: colors.white },
  accountTabText: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  accountTabTextSelected: { color: colors.redDark },
  accountInput: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 14,
    marginBottom: 10,
  },
  accountError: { color: colors.redDark, fontSize: 12, lineHeight: 17, marginBottom: 10 },
  accountNotice: { color: colors.success, fontSize: 12, lineHeight: 17, marginBottom: 10 },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 10,
    paddingRight: 4,
  },
  passwordInput: {
    flex: 1,
    minHeight: 50,
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 14,
  },
  passwordToggle: {
    minHeight: 44,
    minWidth: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passwordToggleText: { color: colors.redDark, fontSize: 12, fontWeight: '800' },
  accountLinkRow: { alignSelf: 'flex-start', paddingVertical: 4, marginBottom: 8 },
  accountLinkText: { color: colors.redDark, fontSize: 13, fontWeight: '700' },
  accountSecondary: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  accountSecondaryText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  accountSubmit: {
    minHeight: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.red,
  },
  accountSubmitText: { color: colors.white, fontSize: 14, fontWeight: '800' },
  profileOrderSection: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    paddingHorizontal: 14,
    paddingVertical: 16,
    marginBottom: 20,
  },
  profileOrderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  profileOrderTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  profileOrderEmpty: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  profileOrderRow: {
    minHeight: 70,
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  profileOrderCopy: { flex: 1, gap: 2 },
  profileOrderCode: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  profileOrderRestaurant: { color: colors.ink, fontSize: 13 },
  profileOrderMeta: { color: colors.muted, fontSize: 12, textTransform: 'capitalize' },
  addressSection: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    paddingHorizontal: 14,
    paddingVertical: 16,
    marginBottom: 20,
  },
  addressRow: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  addressForm: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 14,
    marginTop: 10,
  },
  addressDeleteButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  addressDeleteText: { color: colors.redDark, fontSize: 13, fontWeight: '700' },
  profileMenu: { backgroundColor: colors.white, borderRadius: radii.card, paddingHorizontal: 14 },
  profileMenuRow: { minHeight: 57, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.line, gap: 13 },
  profileMenuIcon: { width: 24, color: colors.ink, fontSize: 19, textAlign: 'center' },
  profileMenuLabel: { flex: 1, color: colors.ink, fontSize: 14 },
  profileSoon: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
    backgroundColor: colors.canvas,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  profileChevron: { color: colors.muted, fontSize: 23 },
  logoutButton: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paleRed, borderRadius: 26, minHeight: 48, marginTop: 22 },
  logoutText: { color: colors.redDark, fontSize: 14, fontWeight: '800' },
});
