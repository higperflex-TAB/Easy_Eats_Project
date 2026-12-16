import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { activeRegionCode } from '../config/regions';
import { useQuickEats } from '../context/QuickEatsContext';
import { useAddresses } from '../context/AddressContext';
import type { DeliveryLocation } from '../context/QuickEatsContext';
import { colors } from '../theme';

function withTimeout<T>(promise: Promise<T>, timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('LOCATION_TIMEOUT')), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function formatReverseGeocode(address: Location.LocationGeocodedAddress) {
  const neighborhood =
    address.district || address.subregion || address.name || address.street;
  const city = address.city || address.region;
  const area = [neighborhood, city].filter(Boolean).join(', ');

  return (
    area ||
    address.formattedAddress ||
    [address.streetNumber, address.street, address.city, address.region]
      .filter(Boolean)
      .join(', ')
  );
}

function formatFullAddress(address: Location.LocationGeocodedAddress) {
  return (
    address.formattedAddress ||
    [
      address.streetNumber,
      address.street,
      address.district,
      address.city,
      address.region,
      address.country,
    ]
      .filter(Boolean)
      .join(', ')
  );
}

function describeLocationError(error: unknown, phase: 'gps' | 'geocode') {
  const message = error instanceof Error ? error.message.toLowerCase() : '';

  if (message.includes('permission')) {
    return 'Location permission was denied. Enable it in Settings, or enter your address below.';
  }
  if (message.includes('location_timeout')) {
    return 'GPS timed out. Move near a window or enter your address manually.';
  }
  if (message.includes('network') || message.includes('offline') || message.includes('internet')) {
    return 'Network unavailable. Check your connection or enter your address manually.';
  }
  if (message.includes('no_geocode_result')) {
    return 'We could not identify an area from those coordinates. Enter your address manually.';
  }
  if (phase === 'geocode') {
    return 'We could not identify your area. Check your connection or enter it manually.';
  }

  return 'Your current location is unavailable. Check GPS or enter your address manually.';
}

export default function LocationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    deliveryLocation,
    deliveryLocationError,
    saveDeliveryLocation,
  } = useQuickEats();
  const { addresses, loading: addressesLoading } = useAddresses();
  const [address, setAddress] = useState(
    deliveryLocation?.address ?? deliveryLocation?.label ?? '',
  );
  const [pendingLocation, setPendingLocation] = useState<DeliveryLocation | null>(
    deliveryLocation,
  );
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [findingLocation, setFindingLocation] = useState(false);
  const [savingLocation, setSavingLocation] = useState(false);

  const handleManualAddressChange = (value: string) => {
    setAddress(value);
    setLocationMessage(null);
    setSaveError(null);

    const trimmedAddress = value.trim();
    setPendingLocation(
      trimmedAddress
        ? {
            regionCode: activeRegionCode,
            label: trimmedAddress,
            address: trimmedAddress,
            source: 'manual',
          }
        : null,
    );
  };

  const handleUseCurrentLocation = async () => {
    setFindingLocation(true);
    setLocationMessage(null);
    setSaveError(null);

    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== Location.PermissionStatus.GRANTED) {
        setLocationMessage(
          'Location permission was denied. Enable it in Settings, or enter your address below.',
        );
        return;
      }

      let position: Location.LocationObject;
      try {
        position = await withTimeout(
          Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
            mayShowUserSettingsDialog: true,
          }),
          12000,
        );
      } catch (error) {
        setLocationMessage(describeLocationError(error, 'gps'));
        return;
      }

      let reverseGeocoded: Location.LocationGeocodedAddress[];
      try {
        // Expo Location uses the platform's native reverse-geocoder.
        reverseGeocoded = await withTimeout(
          Location.reverseGeocodeAsync({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          }),
          10000,
        );
      } catch (error) {
        setLocationMessage(describeLocationError(error, 'geocode'));
        return;
      }

      const geocodedAddress = reverseGeocoded[0];
      if (!geocodedAddress) {
        setLocationMessage(
          'We could not identify an area from those coordinates. Enter your address manually.',
        );
        return;
      }

      const label = formatReverseGeocode(geocodedAddress);
      const fullAddress = formatFullAddress(geocodedAddress);
      if (!label) {
        setLocationMessage(
          'We could not identify an area from those coordinates. Enter your address manually.',
        );
        return;
      }

      const nextLocation: DeliveryLocation = {
        regionCode: activeRegionCode,
        label,
        address: fullAddress || label,
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        source: 'gps',
      };
      setPendingLocation(nextLocation);
      setAddress(fullAddress || label);
      setLocationMessage(`Found ${label}. Confirm it below before saving.`);
    } catch (error) {
      setLocationMessage(describeLocationError(error, 'gps'));
    } finally {
      setFindingLocation(false);
    }
  };

  const handleSaveLocation = async () => {
    if (!pendingLocation) return;

    setSavingLocation(true);
    setSaveError(null);

    try {
      await saveDeliveryLocation({
        ...pendingLocation,
      });
      router.back();
    } catch {
      setSaveError(
        'This location could not be saved on this device. Check storage permissions and try again.',
      );
    } finally {
      setSavingLocation(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
        >
          <MaterialCommunityIcons name="chevron-left" size={26} color={colors.ink} />
        </Pressable>
        <Text style={styles.headerTitle}>Delivery location</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 24 + insets.bottom },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Where should we deliver?</Text>
        <Text style={styles.subtitle}>
          Use your current location or enter an area manually.
        </Text>

        {addressesLoading ? (
          <ActivityIndicator color={colors.red} style={styles.addressLoader} />
        ) : addresses.length > 0 ? (
          <View style={styles.savedAddressSection}>
            <Text style={styles.fieldLabel}>Saved addresses</Text>
            {addresses.map((savedAddress) => (
              <Pressable
                key={savedAddress.id}
                accessibilityRole="button"
                accessibilityLabel={`Use ${savedAddress.label}`}
                onPress={() => {
                  const selectedLocation: DeliveryLocation = {
                    regionCode: activeRegionCode,
                    label: savedAddress.label,
                    address: savedAddress.address,
                    latitude: savedAddress.latitude ?? undefined,
                    longitude: savedAddress.longitude ?? undefined,
                    source: 'manual',
                  };
                  setPendingLocation(selectedLocation);
                  setAddress(savedAddress.address);
                  setLocationMessage(
                    `Selected ${savedAddress.label}. Confirm it below before saving.`,
                  );
                }}
                style={({ pressed }) => [
                  styles.savedAddressRow,
                  pressed && styles.pressed,
                ]}
              >
                <MaterialCommunityIcons name="map-marker" size={20} color={colors.redDark} />
                <View style={styles.savedAddressCopy}>
                  <Text style={styles.savedAddressLabel}>{savedAddress.label}</Text>
                  <Text style={styles.savedAddressText} numberOfLines={2}>
                    {savedAddress.address}
                  </Text>
                </View>
                <MaterialCommunityIcons name="chevron-right" size={18} color={colors.muted} />
              </Pressable>
            ))}
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Use my current location"
          accessibilityState={{ disabled: findingLocation }}
          disabled={findingLocation}
          onPress={() => void handleUseCurrentLocation()}
          style={({ pressed }) => [
            styles.currentLocationButton,
            findingLocation && styles.disabled,
            pressed && !findingLocation && styles.pressed,
          ]}
        >
          {findingLocation ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <MaterialCommunityIcons name="crosshairs-gps" size={22} color={colors.white} />
          )}
          <Text style={styles.currentLocationButtonText}>
            {findingLocation ? 'Finding your location…' : 'Use my current location'}
          </Text>
        </Pressable>

        {locationMessage ? (
          <View style={styles.messageBox}>
            <Text style={styles.messageText}>{locationMessage}</Text>
          </View>
        ) : null}

        {deliveryLocationError ? (
          <View style={styles.messageBox}>
            <Text style={styles.messageText}>{deliveryLocationError}</Text>
          </View>
        ) : null}

        <View style={styles.divider}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>OR ENTER MANUALLY</Text>
          <View style={styles.dividerLine} />
        </View>

        <Text style={styles.fieldLabel}>Address or area</Text>
        <TextInput
          accessibilityLabel="Address or area"
          placeholder="Search or type an address or area"
          placeholderTextColor={colors.muted}
          value={address}
          onChangeText={handleManualAddressChange}
          style={styles.textInput}
          autoCapitalize="words"
          autoCorrect
          returnKeyType="done"
        />
        {/* TODO: Add a places/autocomplete provider here when one is selected. */}

        {pendingLocation?.source === 'gps' ? (
          <View style={styles.confirmationCard}>
            <MaterialCommunityIcons name="map-marker-check" size={24} color={colors.redDark} />
            <View style={styles.confirmationCopy}>
              <Text style={styles.confirmationTitle}>Confirm this location</Text>
              <Text style={styles.confirmationLocation}>{pendingLocation.label}</Text>
              <Text style={styles.confirmationHint}>
                Review the area before saving.
              </Text>
            </View>
          </View>
        ) : null}

        {saveError ? <Text style={styles.saveError}>{saveError}</Text> : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Save location"
          accessibilityState={{ disabled: !pendingLocation || savingLocation }}
          disabled={!pendingLocation || savingLocation}
          onPress={() => void handleSaveLocation()}
          style={({ pressed }) => [
            styles.saveButton,
            (!pendingLocation || savingLocation) && styles.disabled,
            pressed && pendingLocation && !savingLocation && styles.pressed,
          ]}
        >
          {savingLocation ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text style={styles.saveButtonText}>Save location</Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  header: {
    minHeight: 58,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.white,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  headerSpacer: { width: 44 },
  content: { paddingHorizontal: 20, paddingTop: 24 },
  title: { color: colors.ink, fontSize: 26, lineHeight: 32, fontWeight: '800' },
  subtitle: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
    marginBottom: 22,
  },
  currentLocationButton: {
    minHeight: 52,
    borderRadius: 26,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: colors.red,
  },
  currentLocationButtonText: { color: colors.white, fontSize: 15, fontWeight: '800' },
  addressLoader: { marginBottom: 18 },
  savedAddressSection: { marginBottom: 22 },
  savedAddressRow: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 8,
  },
  savedAddressCopy: { flex: 1 },
  savedAddressLabel: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  savedAddressText: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 2 },
  messageBox: {
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: colors.paleRed,
  },
  messageText: { color: colors.redDark, fontSize: 13, lineHeight: 18 },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 24,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.line },
  dividerText: { color: colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  fieldLabel: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 8,
  },
  textInput: {
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    color: colors.ink,
    fontSize: 14,
    marginBottom: 18,
  },
  confirmationCard: {
    padding: 14,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 12,
    backgroundColor: colors.paleRed,
    marginBottom: 18,
  },
  confirmationCopy: { flex: 1 },
  confirmationTitle: { color: colors.redDark, fontSize: 12, fontWeight: '800' },
  confirmationLocation: {
    color: colors.ink,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 3,
  },
  confirmationHint: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 4 },
  saveError: { color: colors.redDark, fontSize: 13, lineHeight: 18, marginBottom: 12 },
  saveButton: {
    minHeight: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.red,
  },
  saveButtonText: { color: colors.white, fontSize: 15, fontWeight: '800' },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.84 },
});
