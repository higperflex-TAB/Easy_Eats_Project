import AsyncStorage from '@react-native-async-storage/async-storage';

const WELCOME_COMPLETED_KEY = 'quickeats.welcomeCompleted';

/**
 * The welcome screen doubles as the app splash. The Get Started / Login choice
 * is only for the first time QuickEats opens on a device; later launches go
 * straight into the app. If storage is unavailable we prefer showing the choice
 * again over locking someone out of the app.
 */
export async function hasCompletedWelcome(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(WELCOME_COMPLETED_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function markWelcomeCompleted(): Promise<void> {
  try {
    await AsyncStorage.setItem(WELCOME_COMPLETED_KEY, '1');
  } catch {
    // Onboarding is a convenience; storage failure must not block the app.
  }
}
