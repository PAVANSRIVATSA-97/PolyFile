import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { getApiUrl, type HealthResult } from '../services/apiConverter';
import { useTheme } from '../theme/ThemeContext';

type Props = {
  visible: boolean;
  health: HealthResult | null;
  checking: boolean;
  onRetry: () => void;
  onClose: () => void;
};

function latencyLabel(ms: number): string {
  if (ms < 150) return 'fast';
  if (ms < 600) return 'ok';
  return 'slow';
}

export function ServerStatusModal({ visible, health, checking, onRetry, onClose }: Props) {
  const { colors } = useTheme();
  const url = getApiUrl();

  const status =
    !health || checking
      ? { text: 'Checking…', color: colors.textMuted }
      : health.state === 'online'
        ? { text: 'Online', color: colors.success }
        : health.state === 'unset'
          ? { text: 'Not configured', color: colors.textMuted }
          : { text: 'Unreachable', color: colors.danger };

  const rows: { label: string; value: string }[] = [
    { label: 'API URL', value: url ?? 'EXPO_PUBLIC_API_URL not set' },
    {
      label: 'Latency',
      value:
        checking || !health
          ? '—'
          : health.state !== 'unset' && health.latencyMs !== null
            ? `${health.latencyMs} ms (${latencyLabel(health.latencyMs)})`
            : '—',
    },
  ];
  if (!checking && health?.state === 'online') {
    rows.push({ label: 'Word / text → PDF', value: health.libreoffice ? 'Available' : 'Unavailable (no LibreOffice)' });
  }
  if (!checking && health?.state === 'offline') {
    rows.push({ label: 'Error', value: health.error });
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.header}>
            <MaterialCommunityIcons name="server-network" size={22} color={colors.primary} />
            <Text style={[styles.title, { color: colors.text }]}>Conversion server</Text>
          </View>

          <View style={styles.statusRow}>
            {checking ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <View style={[styles.dot, { backgroundColor: status.color }]} />
            )}
            <Text style={[styles.statusText, { color: status.color }]}>{status.text}</Text>
          </View>

          {rows.map((row) => (
            <View key={row.label} style={[styles.row, { borderTopColor: colors.border }]}>
              <Text style={[styles.label, { color: colors.textMuted }]}>{row.label}</Text>
              <Text selectable style={[styles.value, { color: colors.text }]}>
                {row.value}
              </Text>
            </View>
          ))}

          <View style={styles.footer}>
            <Pressable onPress={onClose} style={[styles.button, { backgroundColor: colors.surfaceAlt }]}>
              <Text style={[styles.buttonText, { color: colors.text }]}>Close</Text>
            </Pressable>
            <Pressable
              onPress={onRetry}
              disabled={checking || !url}
              style={[styles.button, { backgroundColor: colors.primary, opacity: checking || !url ? 0.5 : 1 }]}
            >
              <MaterialCommunityIcons name="refresh" size={18} color={colors.primaryText} />
              <Text style={[styles.buttonText, { color: colors.primaryText }]}>Retry</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  card: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: 20, gap: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  title: { fontSize: 18, fontWeight: '700' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  statusText: { fontSize: 15, fontWeight: '700' },
  row: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 10, gap: 2 },
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  value: { fontSize: 14 },
  footer: { flexDirection: 'row', gap: 12, marginTop: 12 },
  button: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontSize: 15, fontWeight: '700' },
});
