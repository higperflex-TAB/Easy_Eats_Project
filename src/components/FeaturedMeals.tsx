import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { colors, radii } from '../theme';

export type FeaturedMeal = {
  id: string;
  priceLabel: string;
  name: string;
  weightLabel?: string;
  merchantName: string;
  imageUrl: string;
};

type FeaturedMealsProps = {
  /** Defaults to “FEATURED MEALS”; the header uppercases whatever is passed. */
  title?: string;
  /** Defaults to the bundled sample meals so the component previews cleanly. */
  items?: FeaturedMeal[];
  onPressItem: (item: FeaturedMeal) => void;
  emptyLabel?: string;
};

/**
 * Sample data for standalone previews. Home passes the live catalog items, so
 * these never stand in for real menu content in the app.
 */
export const featuredMealSamples: FeaturedMeal[] = [
  {
    id: 'sample-twister',
    priceLabel: '$4.75',
    name: 'KFC Twister',
    weightLabel: '220 g',
    merchantName: 'KFC',
    imageUrl:
      'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 'sample-piecer',
    priceLabel: '$4.50',
    name: 'Chicken Inn 2-Piecer',
    weightLabel: '2 pieces',
    merchantName: 'Chicken Inn',
    imageUrl:
      'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 'sample-burger',
    priceLabel: '$4.25',
    name: 'Chicken Inn Burger',
    weightLabel: 'Single',
    merchantName: 'Chicken Inn',
    imageUrl:
      'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=85',
  },
  {
    id: 'sample-sadza',
    priceLabel: '$6.00',
    name: 'Sadza & Beef Stew',
    weightLabel: 'Regular',
    merchantName: 'The Local Kitchen',
    imageUrl:
      'https://images.unsplash.com/photo-1547592180-85f173990554?auto=format&fit=crop&w=900&q=85',
  },
];

export default function FeaturedMeals({
  title = 'FEATURED MEALS',
  items = featuredMealSamples,
  onPressItem,
  emptyLabel,
}: FeaturedMealsProps) {
  const { width } = useWindowDimensions();
  // ~42% of the viewport keeps a sliver of the next card visible on phones,
  // while the cap stops the tiles from becoming oversized on tablets/web.
  const cardWidth = Math.min(172, Math.max(134, Math.round(width * 0.42)));

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text accessibilityRole="header" numberOfLines={1} style={styles.title}>
          {title}
        </Text>
      </View>

      {items.length > 0 ? (
        <FlatList
          horizontal
          data={items}
          keyExtractor={(item) => item.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${item.priceLabel}, ${item.merchantName}`}
              accessibilityHint="Opens the meal details to choose options and add it to the cart"
              onPress={() => onPressItem(item)}
              style={({ pressed }) => [
                styles.card,
                { width: cardWidth },
                pressed && styles.cardPressed,
              ]}
            >
              <View style={styles.imageBox}>
                <Image
                  accessible={false}
                  resizeMode="cover"
                  source={{ uri: item.imageUrl }}
                  style={styles.image}
                />
              </View>
              <View style={styles.copy}>
                <Text style={styles.price}>{item.priceLabel}</Text>
                <Text numberOfLines={2} style={styles.name}>
                  {item.name}
                </Text>
                {item.weightLabel ? (
                  <Text numberOfLines={1} style={styles.weight}>
                    {item.weightLabel}
                  </Text>
                ) : null}
                <Text numberOfLines={1} style={styles.merchant}>
                  {item.merchantName}
                </Text>
              </View>
            </Pressable>
          )}
        />
      ) : emptyLabel ? (
        <Text style={styles.empty}>{emptyLabel}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // The Home scroll view already supplies the 16 px page inset; the list adds
  // its own right inset so the last card does not sit against the edge.
  section: { paddingBottom: 26 },
  header: {
    marginBottom: 12,
  },
  title: {
    flexShrink: 1,
    color: colors.ink,
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  listContent: { gap: 14, paddingRight: 16 },
  card: {},
  cardPressed: { opacity: 0.82 },
  imageBox: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radii.card,
    overflow: 'hidden',
    backgroundColor: colors.canvas,
  },
  image: { width: '100%', height: '100%' },
  copy: { marginTop: 8, gap: 3 },
  price: {
    color: colors.ink,
    fontSize: 19,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  name: { color: colors.ink, fontSize: 15, fontWeight: '400', lineHeight: 20 },
  weight: { color: colors.muted, fontSize: 13, lineHeight: 17 },
  merchant: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  empty: { color: colors.homeSecondary, fontSize: 14 },
});
