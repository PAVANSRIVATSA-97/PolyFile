import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

import type { HealthResult } from '../services/apiConverter';
import { useTheme } from '../theme/ThemeContext';

export function StatusPill({
  health,
  checking,
  onPress,
}: {
  health: HealthResult | null;
  checking: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const state = !health || checking ? 'checking' : health.state;
  const { text, color } =
    state === 'checking'
      ? { text: 'Checking server…', color: colors.textMuted }
      : state === 'online'
        ? { text: `Server online${health?.state === 'online' ? ` · ${health.latencyMs} ms` : ''}`, color: colors.success }
        : state === 'offline'
          ? { text: 'Offline · on-device tools only', color: colors.danger }
          : { text: 'Server not set · on-device tools only', color: colors.textMuted };

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${text}. Show server details`}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: `${color}1A`, borderColor: `${color}55`, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      {state === 'checking' ? (
        <ActivityIndicator size="small" color={color} style={styles.spinner} />
      ) : (
        <MaterialCommunityIcons name="circle" size={8} color={color} />
      )}
      <Text style={[styles.text, { color }]}>{text}</Text>
      <MaterialCommunityIcons name="chevron-right" size={14} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  spinner: { transform: [{ scale: 0.7 }], width: 10, height: 10 },
  text: { fontSize: 12, fontWeight: '700' },
});
