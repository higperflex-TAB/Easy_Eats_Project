import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

type RatingBadgeProps = {
  value: string;
  /** `pill` is used on full-width list cards; `plain` on carousels and headers. */
  variant?: 'plain' | 'pill';
  size?: 'sm' | 'md';
};

/**
 * The single rating treatment: amber star, contrast-safe ink value.
 * Accessibility reads it as “Rated 4.5 out of 5”.
 */
export default function RatingBadge({
  value,
  variant = 'plain',
  size = 'sm',
}: RatingBadgeProps) {
  const large = size === 'md';

  return (
    <View
      accessible
      accessibilityLabel={`Rated ${value} out of 5`}
      style={[styles.base, variant === 'pill' && styles.pill]}
    >
      <Text style={[styles.star, large && styles.starMd]}>★</Text>
      <Text style={[styles.value, large && styles.valueMd]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  pill: {
    backgroundColor: colors.amberSoft,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  star: { color: colors.amber, fontSize: 12, lineHeight: 15 },
  starMd: { fontSize: 14, lineHeight: 18 },
  value: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  valueMd: { fontSize: 14 },
});
