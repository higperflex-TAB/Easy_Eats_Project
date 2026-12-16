import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCustomer } from '../context/CustomerContext';
import { colors } from '../theme';

type Status = 'checking' | 'ready' | 'invalid' | 'done';

async function readIncomingUrl() {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return window.location.href;
  }
  return (await Linking.getInitialURL()) ?? '';
}

export default function ResetPasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { adoptRecoverySession, updatePassword } = useCustomer();
  const [status, setStatus] = useState<Status>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const adopt = async () => {
      try {
        const url = await readIncomingUrl();
        const adopted = await adoptRecoverySession(url);
        if (!active) return;
        setStatus(adopted ? 'ready' : 'invalid');

        if (adopted && Platform.OS === 'web' && typeof window !== 'undefined') {
          // Keep the tokens out of the address bar and browser history.
          window.history.replaceState(null, '', window.location.pathname);
        }
      } catch (adoptError) {
        if (!active) return;
        setError(
          adoptError instanceof Error ? adoptError.message : 'Could not read the reset link.',
        );
        setStatus('invalid');
      }
    };

    void adopt();

    return () => {
      active = false;
    };
  }, [adoptRecoverySession]);

  const submit = async () => {
    if (busy) return;

    if (password.length < 6) {
      setError('Use at least 6 characters for your password.');
      return;
    }
    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }

    setBusy(true);
    setError(null);

    try {
      await updatePassword(password);
      setPassword('');
      setConfirm('');
      setStatus('done');
    } catch (updateError) {
      setError(
        updateError instanceof Error ? updateError.message : 'Could not update your password.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 32 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Reset your password</Text>

        {status === 'checking' ? (
          <View style={styles.centeredBlock}>
            <ActivityIndicator color={colors.red} />
            <Text style={styles.copy}>Checking your reset link…</Text>
          </View>
        ) : null}

        {status === 'invalid' ? (
          <>
            <Text style={styles.copy}>
              {error ?? 'This reset link is missing or has expired.'}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/profile')}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Back to sign in</Text>
            </Pressable>
          </>
        ) : null}

        {status === 'ready' ? (
          <>
            <Text style={styles.copy}>
              Choose a new password for your QuickEats account. You will stay signed in on this
              device.
            </Text>
            <View style={styles.passwordRow}>
              <TextInput
                accessibilityLabel="New password"
                placeholder="New password"
                placeholderTextColor={colors.muted}
                value={password}
                onChangeText={setPassword}
                style={styles.passwordInput}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="next"
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                onPress={() => setShowPassword((current) => !current)}
                style={styles.passwordToggle}
                hitSlop={8}
              >
                <Text style={styles.passwordToggleText}>{showPassword ? 'Hide' : 'Show'}</Text>
              </Pressable>
            </View>
            <TextInput
              accessibilityLabel="Confirm new password"
              placeholder="Confirm new password"
              placeholderTextColor={colors.muted}
              value={confirm}
              onChangeText={setConfirm}
              style={styles.input}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={() => void submit()}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save new password"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={() => void submit()}
              style={({ pressed }) => [
                styles.primaryButton,
                busy && styles.buttonDisabled,
                pressed && !busy && styles.pressed,
              ]}
            >
              {busy ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.primaryButtonText}>Save new password</Text>
              )}
            </Pressable>
          </>
        ) : null}

        {status === 'done' ? (
          <>
            <Text style={styles.notice}>Password updated. You are signed in on this device.</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.replace('/profile')}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Continue</Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 24, fontWeight: '800', color: colors.ink, marginBottom: 2 },
  copy: { fontSize: 14, color: colors.muted, lineHeight: 20, marginBottom: 4 },
  notice: { fontSize: 14, color: '#1B7F4B', lineHeight: 20, marginBottom: 4 },
  error: { fontSize: 13, color: colors.redDark, lineHeight: 18 },
  centeredBlock: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  input: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    color: colors.ink,
    fontSize: 14,
    backgroundColor: colors.white,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    paddingRight: 4,
  },
  passwordInput: { flex: 1, minHeight: 50, paddingHorizontal: 14, color: colors.ink, fontSize: 14 },
  passwordToggle: { minHeight: 44, minWidth: 52, alignItems: 'center', justifyContent: 'center' },
  passwordToggleText: { color: colors.redDark, fontSize: 12, fontWeight: '800' },
  primaryButton: {
    minHeight: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.red,
    marginTop: 4,
  },
  primaryButtonText: { color: colors.white, fontSize: 15, fontWeight: '800' },
  buttonDisabled: { opacity: 0.6 },
  pressed: { opacity: 0.85 },
});
