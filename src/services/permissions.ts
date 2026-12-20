import { Alert, Linking } from 'react-native';

type PermissionLike = { granted: boolean; canAskAgain: boolean };

/**
 * Asks for a runtime permission. When the user has permanently denied it,
 * explains why it is needed and offers a shortcut to the system settings.
 */
export async function ensurePermission(
  label: string,
  reason: string,
  get: () => Promise<PermissionLike>,
  request: () => Promise<PermissionLike>,
): Promise<boolean> {
  const current = await get();
  if (current.granted) return true;

  if (current.canAskAgain) {
    const asked = await request();
    if (asked.granted) return true;
    if (asked.canAskAgain) {
      Alert.alert(`${label} permission needed`, reason);
      return false;
    }
  }

  showSettingsPrompt(label, reason);
  return false;
}

export function showSettingsPrompt(label: string, reason: string): void {
  Alert.alert(`${label} access is turned off`, `${reason}\n\nYou can enable it in Settings.`, [
    { text: 'Not now', style: 'cancel' },
    { text: 'Open Settings', onPress: () => Linking.openSettings() },
  ]);
}
