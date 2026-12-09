import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { useRouter } from 'expo-router';
import {
  Image,
  ImageBackground,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useQuickEats } from './src/context/QuickEatsContext';
import { foodCatalog } from './src/data/foodCatalog';

type Screen = 'welcome' | 'home' | 'restaurant' | 'cart' | 'orders' | 'profile';

const colors = {
  red: '#E7192D',
  redDark: '#BD001E',
  ink: '#171717',
  muted: '#777477',
  canvas: '#F4F4F6',
  white: '#FFFFFF',
  line: '#E5E2E1',
  paleRed: '#FFEDEB',
  amber: '#F59E0B',
};

const photos = {
  hero: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=1200&q=85',
  chicken: 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=900&q=85',
  pizza: 'https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?auto=format&fit=crop&w=900&q=85',
  fries: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=85',
  meal: 'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?auto=format&fit=crop&w=900&q=85',
  welcome: 'https://images.unsplash.com/photo-1550547660-d9450f859349?auto=format&fit=crop&w=1200&q=85',
};

const restaurantMenu = foodCatalog.filter((item) => item.restaurant === 'KFC');

const restaurants = [
  { name: 'KFC', detail: 'Chicken · Fast Food', rating: '4.5', time: '30–45 min', image: photos.chicken },
  { name: 'Pizza Hut', detail: 'Pizza · Italian', rating: '4.7', time: '25–40 min', image: photos.pizza },
  { name: 'Chicken Inn', detail: 'Chicken · Grill', rating: '4.6', time: '20–35 min', image: photos.fries },
];

const categories = [
  { label: 'Burgers', emoji: '🍔' },
  { label: 'Pizza', emoji: '🍕' },
  { label: 'Chicken', emoji: '🍗' },
  { label: 'Drinks', emoji: '🥤' },
  { label: 'Pasta', emoji: '🍝' },
  { label: 'Salads', emoji: '🥗' },
];

function ActionButton({
  label,
  onPress,
  secondary = false,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionButton,
        secondary && styles.actionButtonSecondary,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.actionButtonText, secondary && styles.actionButtonSecondaryText]}>
        {label}
      </Text>
    </Pressable>
  );
}

function SectionHeading({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {action && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}>
          <Text style={styles.sectionAction}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function App({ screen }: { screen: Screen }) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const { favorite, setFavorite, cartLines, changeCartQuantity, clearCart } = useQuickEats();

  const itemCount = cartLines.reduce((sum, line) => sum + line.quantity, 0);
  const subtotal = cartLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const deliveryFee = itemCount > 0 ? 15 : 0;
  const filteredRestaurants = restaurants.filter((restaurant) =>
    `${restaurant.name} ${restaurant.detail}`.toLowerCase().includes(search.toLowerCase()),
  );
  const filteredFood = foodCatalog.filter((item) => {
    const matchesCategory = !category || item.category === category;
    const matchesSearch = `${item.name} ${item.description} ${item.category} ${item.restaurant}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const openFood = (itemId: string) => router.push(`/food/${itemId}`);

  const setScreen = (next: Screen) => {
    switch (next) {
      case 'welcome':
        router.replace('/');
        break;
      case 'home':
        router.push('/home');
        break;
      case 'restaurant':
        router.push('/restaurant');
        break;
      case 'cart':
        router.push('/cart');
        break;
      case 'orders':
        router.push('/orders');
        break;
      case 'profile':
        router.push('/profile');
        break;
    }
  };
  const openTab = (next: Screen) => setScreen(next);

  const renderWelcome = () => (
    <ImageBackground source={{ uri: photos.welcome }} resizeMode="cover" style={styles.welcome}>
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
        <ActionButton label="Get Started  →" onPress={() => setScreen('home')} />
        <Pressable onPress={() => setScreen('home')} style={styles.loginButton}>
          <Text style={styles.loginText}>Login</Text>
        </Pressable>
      </View>
    </ImageBackground>
  );

  const renderHome = () => (
    <>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.homeHeader}>
          <View>
            <Text style={styles.eyebrow}>DELIVERING TO</Text>
            <Pressable style={styles.locationRow} onPress={() => openTab('profile')}>
              <Text style={styles.locationPin}>⌖</Text>
              <Text style={styles.locationText}>Lusaka, Zambia</Text>
              <Text style={styles.chevron}>⌄</Text>
            </Pressable>
          </View>
          <Pressable accessibilityLabel="Open profile" style={styles.avatar} onPress={() => openTab('profile')}>
            <Text style={styles.avatarText}>C</Text>
          </Pressable>
        </View>

        <Text style={styles.greeting}>Good Afternoon!</Text>
        <Text style={styles.homeIntro}>What are you craving today?</Text>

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

        <ImageBackground source={{ uri: photos.hero }} imageStyle={styles.promoImage} style={styles.promo}>
          <View style={styles.promoScrim} />
          <View style={styles.promoContent}>
            <Text style={styles.promoTag}>TODAY&apos;S SPECIAL</Text>
            <Text style={styles.promoTitle}>Delicious Food{'\n'}Delivered Fast!</Text>
            <Pressable style={styles.promoButton} onPress={() => setScreen('restaurant')}>
              <Text style={styles.promoButtonText}>Order now  →</Text>
            </Pressable>
          </View>
        </ImageBackground>

        <SectionHeading title="Popular Restaurants" action="See all" onAction={() => setSearch('')} />
        {filteredRestaurants.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalCards}>
            {filteredRestaurants.map((restaurant) => (
              <Pressable key={restaurant.name} style={styles.restaurantCard} onPress={() => setScreen('restaurant')}>
                <Image source={{ uri: restaurant.image }} style={styles.restaurantImage} />
                <View style={styles.restaurantInfo}>
                  <Text style={styles.restaurantName}>{restaurant.name}</Text>
                  <Text style={styles.restaurantDetail}>{restaurant.detail}</Text>
                  <View style={styles.restaurantMeta}>
                    <Text style={styles.rating}>★ {restaurant.rating}</Text>
                    <Text style={styles.metaDot}>·</Text>
                    <Text style={styles.restaurantDetail}>{restaurant.time}</Text>
                  </View>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <Text style={styles.emptySearch}>No restaurants match “{search}”. Try another search.</Text>
        )}

        <SectionHeading title="Top Categories" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryList}>
          {categories.map((item) => {
            const selected = category === item.label;
            return (
              <Pressable
                key={item.label}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setCategory(selected ? '' : item.label)}
                style={[styles.categoryChip, selected && styles.categoryChipSelected]}
              >
                <Text style={styles.categoryEmoji}>{item.emoji}</Text>
                <Text style={[styles.categoryLabel, selected && styles.categoryLabelSelected]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <SectionHeading
          title={category || (search ? 'Food results' : 'Popular near you')}
          action={category || search ? 'Clear filters' : undefined}
          onAction={() => {
            setCategory('');
            setSearch('');
          }}
        />
        {filteredFood.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalCards}>
            {filteredFood.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`Customize ${item.name}`}
                style={styles.restaurantCard}
                onPress={() => openFood(item.id)}
              >
                <Image source={{ uri: item.image }} style={styles.restaurantImage} />
                <View style={styles.restaurantInfo}>
                  <Text style={styles.restaurantName}>{item.name}</Text>
                  <Text style={styles.restaurantDetail}>{item.restaurant} · {item.category}</Text>
                  <View style={styles.foodCardFooter}>
                    <Text style={styles.foodCardPrice}>K{item.price}</Text>
                    <Text style={styles.foodCardAction}>Customize ›</Text>
                  </View>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <Text style={styles.emptySearch}>No food matches these filters. Try another search.</Text>
        )}
      </ScrollView>
      {renderBottomNav()}
    </>
  );

  const renderRestaurant = () => (
    <>
      <ScrollView contentContainerStyle={styles.detailScroll} showsVerticalScrollIndicator={false}>
        <ImageBackground source={{ uri: photos.chicken }} style={styles.restaurantHero} imageStyle={styles.restaurantHeroImage}>
          <View style={styles.heroControls}>
            <Pressable style={styles.roundButton} onPress={() => setScreen('home')} accessibilityLabel="Back to home">
              <Text style={styles.controlGlyph}>‹</Text>
            </Pressable>
            <Pressable style={styles.roundButton} onPress={() => setFavorite(!favorite)} accessibilityLabel="Toggle favorite">
              <Text style={[styles.controlGlyph, favorite && styles.favoriteGlyph]}>{favorite ? '♥' : '♡'}</Text>
            </Pressable>
          </View>
        </ImageBackground>
        <View style={styles.restaurantSummary}>
          <View style={styles.logoTile}><Text style={styles.logoTileText}>KFC</Text></View>
          <View style={styles.summaryCopy}>
            <Text style={styles.pageTitle}>KFC</Text>
            <Text style={styles.summaryMeta}>★ 4.5  ·  12k+ reviews</Text>
            <Text style={styles.summaryMeta}>◷  30–45 min</Text>
          </View>
        </View>
        <Text style={styles.restaurantDescription}>Finger Lickin&apos; Good!</Text>
        <View style={styles.menuHeading}>
          <Text style={styles.menuHeadingTitle}>Menu</Text>
          <Text style={styles.menuHeadingHint}>Popular picks</Text>
        </View>
        {restaurantMenu.map((item) => (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={`Customize ${item.name}`}
            onPress={() => openFood(item.id)}
            style={styles.menuCard}
          >
            <Image source={{ uri: item.image }} style={styles.menuImage} />
            <View style={styles.menuCopy}>
              <Text style={styles.menuItemName}>{item.name}</Text>
              <Text style={styles.restaurantDetail}>{item.description}</Text>
              <View style={styles.menuFooter}>
                <Text style={styles.menuPrice}>K{item.price}</Text>
                <Text style={styles.customizeAction}>Customize ›</Text>
              </View>
            </View>
          </Pressable>
        ))}
        <View style={styles.bottomSpacer} />
      </ScrollView>
      {itemCount > 0 ? (
        <View style={styles.stickyCart}>
          <Text style={styles.stickyCartInfo}>{itemCount} item{itemCount === 1 ? '' : 's'} · K{subtotal}</Text>
          <Pressable style={styles.stickyCartButton} onPress={() => setScreen('cart')}>
            <Text style={styles.stickyCartButtonText}>View cart  →</Text>
          </Pressable>
        </View>
      ) : null}
    </>
  );

  const renderCart = () => (
    <>
      <View style={styles.pageHeader}>
        <Pressable accessibilityLabel="Back" onPress={() => setScreen('home')} style={styles.backButton}>
          <Text style={styles.controlGlyph}>‹</Text>
        </Pressable>
        <Text style={styles.pageHeaderTitle}>Your Cart</Text>
        <Pressable accessibilityLabel="Clear cart" onPress={clearCart}>
          <Text style={styles.clearCart}>Clear</Text>
        </Pressable>
      </View>
      <ScrollView style={styles.cartScroll} contentContainerStyle={styles.cartContent}>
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
                  <Text style={styles.menuPrice}>K{line.unitPrice} each</Text>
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
            <View style={styles.deliveryNote}>
              <Text style={styles.deliveryNoteIcon}>⌖</Text>
              <View style={styles.deliveryNoteCopy}>
                <Text style={styles.menuItemName}>Deliver to your address</Text>
                <Text style={styles.restaurantDetail}>Lusaka, Zambia</Text>
              </View>
              <Text style={styles.sectionAction}>Change</Text>
            </View>
          </>
        )}
      </ScrollView>
      {cartLines.length > 0 ? (
        <View style={styles.checkoutPanel}>
          <View style={styles.priceLine}><Text style={styles.priceLabel}>Subtotal</Text><Text style={styles.priceValue}>K{subtotal}</Text></View>
          <View style={styles.priceLine}><Text style={styles.priceLabel}>Delivery Fee</Text><Text style={styles.priceValue}>K{deliveryFee}</Text></View>
          <View style={styles.priceDivider} />
          <View style={styles.priceLine}><Text style={styles.totalLabel}>Total</Text><Text style={styles.totalLabel}>K{subtotal + deliveryFee}</Text></View>
          <ActionButton
            label={`Proceed to Checkout  ·  K${subtotal + deliveryFee}`}
            onPress={() => {
              clearCart();
              setScreen('orders');
            }}
          />
        </View>
      ) : null}
    </>
  );

  const renderOrders = () => (
    <>
      <View style={styles.pageHeader}>
        <Text style={styles.pageHeaderTitle}>Track Your Order</Text>
        <View style={styles.orderStatusBadge}><View style={styles.liveDot} /><Text style={styles.orderStatusText}>ON THE WAY</Text></View>
      </View>
      <ScrollView contentContainerStyle={styles.orderContent} showsVerticalScrollIndicator={false}>
        <View style={styles.orderIllustration}>
          <Text style={styles.scooter}>🛵</Text>
          <View style={styles.scooterRoad} />
          <View style={styles.orderEta}>
            <Text style={styles.etaLabel}>ESTIMATED ARRIVAL</Text>
            <Text style={styles.etaTime}>12:35 PM</Text>
          </View>
        </View>
        <Text style={styles.orderTitle}>Your order is on the way!</Text>
        <Text style={styles.orderSubTitle}>Your courier is heading to your location.</Text>
        <View style={styles.timeline}>
          {[
            { title: 'Order Placed', detail: 'We got your order · 12:05 PM', done: true },
            { title: 'Preparing', detail: 'The restaurant is preparing your food', done: true },
            { title: 'On the way', detail: 'Your courier is on the way to you', done: true },
            { title: 'Delivered', detail: 'Enjoy your meal!', done: false },
          ].map((step, index) => (
            <View key={step.title} style={styles.timelineRow}>
              <View style={styles.timelineTrack}>
                <View style={[styles.timelineDot, step.done && styles.timelineDotDone]}>{step.done ? <Text style={styles.timelineCheck}>✓</Text> : null}</View>
                {index < 3 ? <View style={[styles.timelineLine, step.done && styles.timelineLineDone]} /> : null}
              </View>
              <View style={styles.timelineCopy}>
                <Text style={[styles.timelineTitle, !step.done && styles.mutedText]}>{step.title}</Text>
                <Text style={styles.timelineDetail}>{step.detail}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={styles.courierCard}>
          <View style={styles.courierAvatar}><Text style={styles.courierAvatarText}>M</Text></View>
          <View style={styles.courierCopy}><Text style={styles.menuItemName}>Your courier</Text><Text style={styles.restaurantDetail}>Michael · ★ 4.9</Text></View>
          <Pressable accessibilityLabel="Call courier" style={styles.callButton}><Text style={styles.callButtonText}>☎</Text></Pressable>
        </View>
      </ScrollView>
      {renderBottomNav()}
    </>
  );

  const renderProfile = () => (
    <>
      <ScrollView contentContainerStyle={styles.profileContent} showsVerticalScrollIndicator={false}>
        <View style={styles.profileHeader}>
          <View style={styles.profileAvatar}><Text style={styles.profileAvatarText}>C</Text></View>
          <View style={styles.profileCopy}><Text style={styles.pageTitle}>Chanda Mwamba</Text><Text style={styles.restaurantDetail}>chanda.mwamba@gmail.com</Text></View>
          <Text style={styles.profileSettings}>⚙</Text>
        </View>
        <View style={styles.profileMenu}>
          {[
            { icon: '▤', label: 'My Orders', screen: 'orders' as Screen },
            { icon: '⌖', label: 'Addresses', screen: 'profile' as Screen },
            { icon: '▣', label: 'Payment Methods', screen: 'profile' as Screen },
            { icon: '♧', label: 'Notifications', screen: 'profile' as Screen },
            { icon: '?', label: 'Help & Support', screen: 'profile' as Screen },
            { icon: 'ⓘ', label: 'About QuickEats', screen: 'profile' as Screen },
          ].map((option) => (
            <Pressable key={option.label} style={styles.profileMenuRow} onPress={() => setScreen(option.screen)}>
              <Text style={styles.profileMenuIcon}>{option.icon}</Text>
              <Text style={styles.profileMenuLabel}>{option.label}</Text>
              <Text style={styles.profileChevron}>›</Text>
            </Pressable>
          ))}
        </View>
        <Pressable style={styles.logoutButton} onPress={() => setScreen('welcome')}>
          <Text style={styles.logoutText}>Log Out</Text>
        </Pressable>
      </ScrollView>
      {renderBottomNav()}
    </>
  );

  function renderBottomNav() {
    const active: Screen = screen === 'restaurant' || screen === 'welcome' ? 'home' : screen;
    const tabs: { key: Screen; icon: string; label: string }[] = [
      { key: 'home', icon: '⌂', label: 'Home' },
      { key: 'orders', icon: '▤', label: 'Orders' },
      { key: 'cart', icon: '🛒', label: 'Cart' },
      { key: 'profile', icon: '♙', label: 'Profile' },
    ];
    return (
      <View style={styles.bottomNav}>
        {tabs.map((tab) => (
          <Pressable key={tab.key} accessibilityRole="button" onPress={() => setScreen(tab.key)} style={styles.navItem}>
            <View>
              <Text style={[styles.navIcon, active === tab.key && styles.navActive]}>{tab.icon}</Text>
              {tab.key === 'cart' && itemCount > 0 ? (
                <View style={styles.navBadge}><Text style={styles.navBadgeText}>{itemCount}</Text></View>
              ) : null}
            </View>
            <Text style={[styles.navLabel, active === tab.key && styles.navActive]}>{tab.label}</Text>
          </Pressable>
        ))}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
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
  safeArea: { flex: 1, backgroundColor: colors.white },
  appShell: { flex: 1, backgroundColor: colors.canvas },
  scrollContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 112 },
  homeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22 },
  eyebrow: { color: colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 1.1 },
  locationRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 5 },
  locationPin: { color: colors.redDark, fontSize: 20, fontWeight: '700' },
  locationText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  chevron: { color: colors.muted, fontSize: 16 },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paleRed },
  avatarText: { color: colors.redDark, fontSize: 16, fontWeight: '800' },
  greeting: { color: colors.ink, fontSize: 26, lineHeight: 32, fontWeight: '800', letterSpacing: -0.5 },
  homeIntro: { color: colors.muted, fontSize: 14, marginTop: 3, marginBottom: 17 },
  searchBox: { minHeight: 50, borderRadius: 14, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, marginBottom: 18 },
  searchIcon: { fontSize: 24, color: colors.muted, marginRight: 9, lineHeight: 28 },
  searchInput: { flex: 1, color: colors.ink, fontSize: 14, paddingVertical: 10 },
  clearSearch: { color: colors.muted, fontSize: 24, paddingLeft: 8 },
  promo: { height: 178, borderRadius: 20, overflow: 'hidden', marginBottom: 26, justifyContent: 'center' },
  promoImage: { borderRadius: 20 },
  promoScrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(23,23,23,0.52)' },
  promoContent: { paddingHorizontal: 20, paddingVertical: 18 },
  promoTag: { color: '#FFDAD7', fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 7 },
  promoTitle: { color: colors.white, fontSize: 22, lineHeight: 27, fontWeight: '800' },
  promoButton: { backgroundColor: colors.red, alignSelf: 'flex-start', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, marginTop: 12 },
  promoButtonText: { color: colors.white, fontSize: 12, fontWeight: '700' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 13 },
  sectionTitle: { color: colors.ink, fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  sectionAction: { color: colors.redDark, fontSize: 13, fontWeight: '700' },
  horizontalCards: { gap: 12, paddingBottom: 26 },
  restaurantCard: { width: 224, overflow: 'hidden', borderRadius: 17, backgroundColor: colors.white, borderWidth: 1, borderColor: '#EFEEEE' },
  restaurantImage: { width: '100%', height: 128, backgroundColor: '#EAE7E7' },
  restaurantInfo: { padding: 12 },
  restaurantName: { color: colors.ink, fontSize: 16, fontWeight: '800', marginBottom: 4 },
  restaurantDetail: { color: colors.muted, fontSize: 12 },
  restaurantMeta: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 9 },
  foodCardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  foodCardPrice: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  foodCardAction: { color: colors.redDark, fontSize: 12, fontWeight: '700' },
  rating: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  metaDot: { color: colors.muted, fontSize: 13 },
  emptySearch: { color: colors.muted, fontSize: 14, marginBottom: 24 },
  categoryList: { gap: 10, paddingBottom: 26 },
  categoryChip: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 24, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  categoryChipSelected: { backgroundColor: colors.paleRed, borderColor: colors.red },
  categoryEmoji: { fontSize: 17 },
  categoryLabel: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  categoryLabelSelected: { color: colors.redDark },
  featuredCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.white, borderRadius: 16, overflow: 'hidden', padding: 10, borderWidth: 1, borderColor: '#EFEEEE', gap: 12 },
  featuredImage: { width: 82, height: 82, borderRadius: 12, backgroundColor: '#EAE7E7' },
  featuredCopy: { flex: 1, gap: 5 },
  featuredName: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  featuredPrice: { color: colors.ink, fontSize: 14, fontWeight: '800', marginTop: 2 },
  addButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.redDark, alignItems: 'center', justifyContent: 'center' },
  addButtonText: { color: colors.white, fontSize: 25, lineHeight: 29, fontWeight: '500' },
  welcome: { flex: 1, backgroundColor: colors.ink, justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 42, paddingBottom: 26 },
  welcomeScrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(18,16,16,0.68)' },
  welcomeBrand: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  brandMark: { width: 76, height: 76, borderRadius: 22, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  brandMarkText: { color: colors.white, fontSize: 44, fontWeight: '800' },
  welcomeTitle: { color: colors.white, fontSize: 35, fontWeight: '800', letterSpacing: -1 },
  redText: { color: colors.red },
  welcomeSubtitle: { color: '#F3F0EF', fontSize: 15, textAlign: 'center', marginTop: 2 },
  welcomeActions: { gap: 13, alignItems: 'center' },
  actionButton: { minHeight: 52, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.red, paddingHorizontal: 22, width: '100%' },
  actionButtonText: { color: colors.white, fontSize: 15, fontWeight: '800' },
  actionButtonSecondary: { backgroundColor: colors.paleRed },
  actionButtonSecondaryText: { color: colors.redDark },
  pressed: { opacity: 0.84 },
  loginButton: { paddingHorizontal: 20, paddingVertical: 8 },
  loginText: { color: colors.white, fontSize: 15, fontWeight: '700' },
  bottomNav: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 74, paddingBottom: 7, paddingTop: 8, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
  navItem: { width: '25%', height: 52, alignItems: 'center', justifyContent: 'center', gap: 3 },
  navIcon: { color: colors.muted, fontSize: 21, lineHeight: 25 },
  navLabel: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  navActive: { color: colors.redDark, fontWeight: '800' },
  navBadge: { position: 'absolute', top: -4, right: -9, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  navBadgeText: { color: colors.white, fontSize: 9, fontWeight: '800' },
  detailScroll: { paddingBottom: 96 },
  restaurantHero: { height: 205, backgroundColor: colors.ink },
  restaurantHeroImage: { opacity: 0.92 },
  heroControls: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12 },
  roundButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  controlGlyph: { color: colors.ink, fontSize: 28, lineHeight: 30, fontWeight: '500' },
  favoriteGlyph: { color: colors.red },
  restaurantSummary: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 18, paddingTop: 16 },
  logoTile: { width: 58, height: 58, borderRadius: 14, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  logoTileText: { color: colors.white, fontWeight: '900', fontSize: 17 },
  summaryCopy: { gap: 4 },
  pageTitle: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  summaryMeta: { color: colors.muted, fontSize: 12 },
  restaurantDescription: { marginHorizontal: 18, marginTop: 12, marginBottom: 19, color: colors.muted, fontSize: 13 },
  menuHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 11 },
  menuHeadingTitle: { color: colors.ink, fontSize: 19, fontWeight: '800' },
  menuHeadingHint: { color: colors.muted, fontSize: 12 },
  menuCard: { flexDirection: 'row', marginHorizontal: 16, marginBottom: 11, padding: 10, gap: 12, borderRadius: 15, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  menuImage: { width: 88, height: 92, borderRadius: 11, backgroundColor: colors.canvas },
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
  cartScroll: { flex: 1 },
  cartContent: { padding: 18, paddingBottom: 24, flexGrow: 1 },
  cartRestaurant: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: colors.line, marginBottom: 5 },
  cartRestaurantMark: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.red, color: colors.white, textAlign: 'center', textAlignVertical: 'center', fontSize: 18, fontWeight: '900', overflow: 'hidden' },
  cartRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  cartImage: { width: 67, height: 67, borderRadius: 12, backgroundColor: colors.canvas },
  cartItemCopy: { flex: 1, gap: 6 },
  cartCustomization: { color: colors.muted, fontSize: 11, lineHeight: 15 },
  quantityControl: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F0EDED', borderRadius: 20, paddingHorizontal: 4, paddingVertical: 3, gap: 5 },
  quantityButton: { width: 27, height: 27, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  quantityGlyph: { color: colors.ink, fontSize: 20, lineHeight: 22 },
  quantityPlus: { color: colors.redDark },
  quantityValue: { minWidth: 16, color: colors.ink, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  deliveryNote: { flexDirection: 'row', alignItems: 'center', gap: 11, marginTop: 18, padding: 13, backgroundColor: colors.white, borderRadius: 14 },
  deliveryNoteIcon: { color: colors.redDark, fontSize: 22 },
  deliveryNoteCopy: { flex: 1, gap: 4 },
  checkoutPanel: { paddingHorizontal: 18, paddingTop: 13, paddingBottom: 15, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line, gap: 10 },
  priceLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  priceLabel: { color: colors.muted, fontSize: 13 },
  priceValue: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  priceDivider: { height: 1, backgroundColor: colors.line, marginVertical: 2 },
  totalLabel: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  emptyCart: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, gap: 12 },
  emptyCartEmoji: { fontSize: 46, marginBottom: 3 },
  emptyCartTitle: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  emptyCartText: { color: colors.muted, fontSize: 14, textAlign: 'center', marginBottom: 9 },
  orderContent: { padding: 20, paddingBottom: 105 },
  orderStatusBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#E8F6ED', borderRadius: 16, paddingVertical: 6, paddingHorizontal: 9 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#268A4A' },
  orderStatusText: { color: '#267342', fontSize: 9, fontWeight: '800', letterSpacing: 0.4 },
  orderIllustration: { height: 210, borderRadius: 22, backgroundColor: '#FFEDEB', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 22 },
  scooter: { fontSize: 94, zIndex: 1 },
  scooterRoad: { position: 'absolute', left: 22, right: 22, bottom: 48, height: 3, backgroundColor: '#EDB8B3' },
  orderEta: { position: 'absolute', right: 13, top: 13, backgroundColor: colors.white, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center' },
  etaLabel: { color: colors.muted, fontSize: 8, fontWeight: '800', letterSpacing: 0.6 },
  etaTime: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 3 },
  orderTitle: { color: colors.ink, fontSize: 21, fontWeight: '800', textAlign: 'center' },
  orderSubTitle: { color: colors.muted, fontSize: 13, textAlign: 'center', marginTop: 6, marginBottom: 23 },
  timeline: { paddingVertical: 5 },
  timelineRow: { flexDirection: 'row', minHeight: 63 },
  timelineTrack: { width: 28, alignItems: 'center' },
  timelineDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#C8C5C5', backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  timelineDotDone: { backgroundColor: colors.red, borderColor: colors.red },
  timelineCheck: { color: colors.white, fontSize: 11, fontWeight: '900' },
  timelineLine: { width: 2, flex: 1, backgroundColor: '#DAD7D7', marginVertical: -1 },
  timelineLineDone: { backgroundColor: colors.red },
  timelineCopy: { paddingLeft: 12, paddingTop: 1, gap: 4 },
  timelineTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  timelineDetail: { color: colors.muted, fontSize: 11 },
  mutedText: { color: colors.muted },
  courierCard: { flexDirection: 'row', alignItems: 'center', marginTop: 11, padding: 13, backgroundColor: colors.white, borderRadius: 15 },
  courierAvatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#F6E5D8', alignItems: 'center', justifyContent: 'center' },
  courierAvatarText: { color: '#885E45', fontSize: 17, fontWeight: '800' },
  courierCopy: { flex: 1, marginLeft: 11, gap: 4 },
  callButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.paleRed, alignItems: 'center', justifyContent: 'center' },
  callButtonText: { color: colors.redDark, fontSize: 16 },
  profileContent: { padding: 20, paddingTop: 27, paddingBottom: 105 },
  profileHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 23 },
  profileAvatar: { width: 61, height: 61, borderRadius: 31, backgroundColor: '#EAE7E7', alignItems: 'center', justifyContent: 'center' },
  profileAvatarText: { color: colors.redDark, fontSize: 24, fontWeight: '800' },
  profileCopy: { flex: 1, gap: 4 },
  profileSettings: { color: colors.ink, fontSize: 22 },
  profileMenu: { backgroundColor: colors.white, borderRadius: 15, paddingHorizontal: 14 },
  profileMenuRow: { minHeight: 57, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: colors.line, gap: 13 },
  profileMenuIcon: { width: 24, color: colors.ink, fontSize: 19, textAlign: 'center' },
  profileMenuLabel: { flex: 1, color: colors.ink, fontSize: 14 },
  profileChevron: { color: colors.muted, fontSize: 23 },
  logoutButton: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.paleRed, borderRadius: 26, minHeight: 48, marginTop: 22 },
  logoutText: { color: colors.redDark, fontSize: 14, fontWeight: '800' },
});
