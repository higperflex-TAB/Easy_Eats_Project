import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ImageBackground,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatCurrency } from '../config/regions';
import type { CustomizationGroup, FoodItem } from '../data/foodCatalog';
import { useMenu } from '../context/MenuContext';
import { useQuickEats } from '../context/QuickEatsContext';
import { colors } from '../theme';

function getDefaultSelections(item: FoodItem | undefined) {
  if (!item) return {};
  return Object.fromEntries(
    item.customizationGroups
      .filter((group) => group.defaultOptionIds?.length)
      .map((group) => [group.id, group.defaultOptionIds ?? []]),
  );
}

function formatPriceDelta(amount: number) {
  if (amount === 0) return 'Included';
  return amount > 0
    ? `+${formatCurrency(amount)}`
    : `−${formatCurrency(Math.abs(amount))}`;
}

function CustomizationOptionRow({
  group,
  optionId,
  label,
  priceDelta,
  selected,
  onPress,
}: {
  group: CustomizationGroup;
  optionId: string;
  label: string;
  priceDelta: number;
  selected: boolean;
  onPress: () => void;
}) {
  const isMultiple = group.selection === 'multiple';

  return (
    <Pressable
      accessibilityRole={isMultiple ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: selected, selected }}
      aria-checked={selected}
      onPress={onPress}
      style={({ pressed }) => [
        styles.optionRow,
        selected && styles.optionRowSelected,
        pressed && styles.pressed,
      ]}
    >
      <View
        aria-hidden
        style={[styles.selectionMark, isMultiple && styles.checkbox, selected && styles.selectionMarkSelected]}
      >
        {selected ? <Text style={styles.selectionCheck}>{isMultiple ? '✓' : '•'}</Text> : null}
      </View>
      <Text style={styles.optionLabel}>{label}</Text>
      <Text style={[styles.optionPrice, priceDelta > 0 && styles.optionPriceExtra]}>
        {formatPriceDelta(priceDelta)}
      </Text>
    </Pressable>
  );
}

export default function FoodDetailsScreen({ itemId }: { itemId: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { addToCart } = useQuickEats();
  const { items, status } = useMenu();
  const item = items.find((menuItem) => menuItem.id === itemId);
  const [selectedByGroup, setSelectedByGroup] = useState<Record<string, string[]>>(() =>
    getDefaultSelections(item),
  );
  const [quantity, setQuantity] = useState(1);
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', () =>
      setKeyboardVisible(true),
    );
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () =>
      setKeyboardVisible(false),
    );

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const selectedOptionIds = useMemo(
    () =>
      item?.customizationGroups.flatMap((group) =>
        (selectedByGroup[group.id] ?? []).map((optionId) => `${group.id}:${optionId}`),
      ) ?? [],
    [item, selectedByGroup],
  );
  const selectedOptions = useMemo(() => {
    if (!item) return [];
    return item.customizationGroups.flatMap((group) =>
      group.options
        .filter((option) => (selectedByGroup[group.id] ?? []).includes(option.id))
        .map((option) => `${group.title}: ${option.label}`),
    );
  }, [item, selectedByGroup]);

  const unitPrice = useMemo(() => {
    if (!item) return 0;
    const optionTotal = item.customizationGroups.reduce(
      (total, group) =>
        total +
        group.options
          .filter((option) => (selectedByGroup[group.id] ?? []).includes(option.id))
          .reduce((groupTotal, option) => groupTotal + option.priceDelta, 0),
      0,
    );
    return Math.max(0, item.price + optionTotal);
  }, [item, selectedByGroup]);

  const requiredChoicesMissing = item?.customizationGroups.some(
    (group) => group.required && !(selectedByGroup[group.id]?.length),
  ) ?? false;

  const toggleOption = (group: CustomizationGroup, optionId: string) => {
    setSelectedByGroup((current) => {
      const currentSelection = current[group.id] ?? [];
      if (group.selection === 'single') {
        if (!group.required && currentSelection.includes(optionId)) {
          return { ...current, [group.id]: [] };
        }
        return { ...current, [group.id]: [optionId] };
      }

      const nextSelection = currentSelection.includes(optionId)
        ? currentSelection.filter((selectedId) => selectedId !== optionId)
        : [...currentSelection, optionId];
      return { ...current, [group.id]: nextSelection };
    });
  };

  const handleAddToCart = () => {
    if (!item || requiredChoicesMissing) return;

    addToCart({
      item,
      restaurantSlug: item.restaurantSlug,
      quantity,
      unitPrice,
      selectedOptionIds,
      selectedOptions,
      specialInstructions,
    });
    router.push('/cart');
  };

  if (!item) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <StatusBar style="dark" />
        <View style={styles.notFound}>
          <Text style={styles.notFoundTitle}>
            {status === 'loading' ? 'Loading item…' : 'Food item not found'}
          </Text>
          <Text style={styles.notFoundCopy}>
            {status === 'loading'
              ? 'Fetching the latest menu.'
              : 'This item may no longer be available.'}
          </Text>
          {status === 'loading' ? null : (
            <Pressable accessibilityRole="button" onPress={() => router.replace('/home')} style={styles.backToMenu}>
              <Text style={styles.backToMenuLabel}>Back to menu</Text>
            </Pressable>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <View style={styles.screen}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          automaticallyAdjustKeyboardInsets
        >
          <ImageBackground source={{ uri: item.image }} style={styles.hero}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Go back"
              onPress={() => router.back()}
              style={styles.closeButton}
            >
              <Text style={styles.closeGlyph}>×</Text>
            </Pressable>
          </ImageBackground>

          <View style={styles.content}>
            <Text style={styles.restaurantName}>{item.restaurant} · {item.category}</Text>
            <Text style={styles.title}>{item.name}</Text>
            <Text style={styles.description}>{item.description}</Text>
            <Text style={styles.basePrice}>From {formatCurrency(item.price)}</Text>

            <View style={styles.ingredientsSection}>
              <Text style={styles.sectionTitle}>Ingredients</Text>
              <View style={styles.ingredientList}>
                {item.ingredients.map((ingredient) => (
                  <View key={ingredient} style={styles.ingredientChip}>
                    <Text style={styles.ingredientText}>{ingredient}</Text>
                  </View>
                ))}
              </View>
            </View>

            {item.customizationGroups.map((group) => {
              const selectedIds = selectedByGroup[group.id] ?? [];
              return (
                <View key={group.id} style={styles.customizationGroup}>
                  <View style={styles.groupHeading}>
                    <View style={styles.groupHeadingCopy}>
                      <Text style={styles.sectionTitle}>{group.title}</Text>
                      <Text style={styles.groupHint}>
                        {group.helperText ?? (group.required ? 'Choose one' : 'Optional')}
                      </Text>
                    </View>
                    <Text style={[styles.requirementLabel, group.required && styles.requiredLabel]}>
                      {group.required ? 'Required' : 'Optional'}
                    </Text>
                  </View>
                  <View style={styles.optionsList}>
                    {group.options.map((option) => (
                      <CustomizationOptionRow
                        key={option.id}
                        group={group}
                        optionId={option.id}
                        label={option.label}
                        priceDelta={option.priceDelta}
                        selected={selectedIds.includes(option.id)}
                        onPress={() => toggleOption(group, option.id)}
                      />
                    ))}
                  </View>
                </View>
              );
            })}

            <View style={styles.instructionsSection}>
              <Text style={styles.sectionTitle}>Special instructions</Text>
              <Text style={styles.groupHint}>Optional · let the kitchen know your preference</Text>
              <TextInput
                accessibilityLabel="Special instructions"
                placeholder="e.g. sauce on the side, no onions"
                placeholderTextColor={colors.muted}
                value={specialInstructions}
                onChangeText={setSpecialInstructions}
                multiline
                maxLength={180}
                textAlignVertical="top"
                style={styles.instructionsInput}
              />
              <Text style={styles.characterCount}>{specialInstructions.length}/180</Text>
            </View>
          </View>
        </ScrollView>

        {keyboardVisible ? null : (
          <View style={[styles.bottomBar, { paddingBottom: 12 + insets.bottom }]}>
            <View style={styles.quantityControl}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Decrease quantity"
                accessibilityState={{ disabled: quantity <= 1 }}
                disabled={quantity <= 1}
                onPress={() => setQuantity((current) => Math.max(1, current - 1))}
                style={[styles.quantityButton, quantity <= 1 && styles.quantityButtonDisabled]}
              >
                <Text style={styles.quantityGlyph}>−</Text>
              </Pressable>
              <Text accessibilityLabel={`Quantity ${quantity}`} style={styles.quantityValue}>{quantity}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Increase quantity"
                onPress={() => setQuantity((current) => current + 1)}
                style={styles.quantityButton}
              >
                <Text style={[styles.quantityGlyph, styles.quantityPlus]}>+</Text>
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: requiredChoicesMissing }}
              disabled={requiredChoicesMissing}
              onPress={handleAddToCart}
              style={({ pressed }) => [
                styles.addButton,
                requiredChoicesMissing && styles.addButtonDisabled,
                pressed && !requiredChoicesMissing && styles.pressed,
              ]}
            >
              <Text style={styles.addButtonLabel}>
                Add to cart · {formatCurrency(unitPrice * quantity)}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.white },
  screen: { flex: 1, backgroundColor: colors.canvas },
  scrollContent: { paddingBottom: 24 },
  hero: { height: 260, backgroundColor: colors.canvas },
  closeButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', margin: 16 },
  closeGlyph: { color: colors.ink, fontSize: 27, lineHeight: 30, fontWeight: '400' },
  content: { marginTop: -20, paddingHorizontal: 20, paddingTop: 22, paddingBottom: 20, borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: colors.white },
  restaurantName: { color: colors.redDark, fontSize: 12, fontWeight: '700', marginBottom: 6 },
  title: { color: colors.ink, fontSize: 24, lineHeight: 30, fontWeight: '800' },
  description: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 7 },
  basePrice: { color: colors.ink, fontSize: 16, fontWeight: '800', marginTop: 10 },
  ingredientsSection: { marginTop: 22, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: colors.line },
  sectionTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  ingredientList: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 },
  ingredientChip: { borderRadius: 15, backgroundColor: colors.canvas, paddingHorizontal: 10, paddingVertical: 7 },
  ingredientText: { color: colors.muted, fontSize: 11 },
  customizationGroup: { marginTop: 20 },
  groupHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 9 },
  groupHeadingCopy: { flex: 1, gap: 3 },
  groupHint: { color: colors.muted, fontSize: 12 },
  requirementLabel: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  requiredLabel: { color: colors.redDark },
  optionsList: { borderTopWidth: 1, borderTopColor: colors.line },
  optionRow: { minHeight: 49, flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.line, gap: 10 },
  optionRowSelected: { backgroundColor: '#FFFCFC' },
  selectionMark: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: '#B7B3B3', alignItems: 'center', justifyContent: 'center' },
  checkbox: { borderRadius: 5 },
  selectionMarkSelected: { borderColor: colors.redDark, backgroundColor: colors.redDark },
  selectionCheck: { color: colors.white, fontSize: 13, lineHeight: 16, fontWeight: '800' },
  optionLabel: { flex: 1, color: colors.ink, fontSize: 13 },
  optionPrice: { color: colors.muted, fontSize: 11 },
  optionPriceExtra: { color: colors.ink, fontWeight: '600' },
  instructionsSection: { marginTop: 22 },
  instructionsInput: { minHeight: 84, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.white, color: colors.ink, fontSize: 13, paddingHorizontal: 12, paddingVertical: 10, marginTop: 10 },
  characterCount: { color: colors.muted, fontSize: 10, textAlign: 'right', marginTop: 4 },
  bottomBar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 12, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.line },
  quantityControl: { height: 48, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.canvas, borderRadius: 24, paddingHorizontal: 5, gap: 8 },
  quantityButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  quantityButtonDisabled: { opacity: 0.45 },
  quantityGlyph: { color: colors.ink, fontSize: 20, lineHeight: 23 },
  quantityPlus: { color: colors.redDark },
  quantityValue: { minWidth: 14, color: colors.ink, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  addButton: { flex: 1, minHeight: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, backgroundColor: colors.red },
  addButtonDisabled: { backgroundColor: '#B7B3B3' },
  addButtonLabel: { color: colors.white, fontSize: 14, fontWeight: '800' },
  pressed: { opacity: 0.82 },
  notFound: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.canvas },
  notFoundTitle: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  notFoundCopy: { color: colors.muted, fontSize: 14, marginTop: 8, marginBottom: 20 },
  backToMenu: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 22, backgroundColor: colors.red },
  backToMenuLabel: { color: colors.white, fontSize: 14, fontWeight: '700' },
});
