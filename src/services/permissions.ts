import { Linking } from 'react-native';

import { showDialog } from './dialog';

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
      await showDialog({ title: `${label} permission needed`, message: reason, tone: 'warning' });
      return false;
    }
  }

  await showSettingsPrompt(label, reason);
  return false;
}

export function showSettingsPrompt(label: string, reason: string): Promise<void> {
  return showDialog({
    title: `${label} access is turned off`,
    message: `${reason}\n\nYou can turn it on in Settings.`,
    tone: 'warning',
    actions: [
      { label: 'Not now', style: 'cancel' },
      { label: 'Open Settings', style: 'primary', onPress: () => Linking.openSettings() },
    ],
  });
}
