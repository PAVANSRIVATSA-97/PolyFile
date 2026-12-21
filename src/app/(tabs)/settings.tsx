import { MaterialCommunityIcons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState, type ComponentProps, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SegmentedControl } from '../../components/ui';
import { useServerHealth } from '../../hooks/useServerHealth';
import { getApiUrl } from '../../services/apiConverter';
import { confirm, showError, toast } from '../../services/dialog';
import { clearHistory, compressionSavings } from '../../services/history';
import {
  cacheSize,
  clearCache,
  clearFolder,
  folderStats,
  formatBytes,
  FOLDER_LABELS,
  type FolderKind,
} from '../../services/storage';
import { useTheme, type ThemeMode } from '../../theme/ThemeContext';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

function Card({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <>
      <Text style={[styles.section, { color: colors.textMuted }]}>{title}</Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>{children}</View>
    </>
  );
}

function Row({
  icon,
  label,
  value,
  danger,
  onPress,
  first,
}: {
  icon: IconName;
  label: string;
  value?: ReactNode;
  danger?: boolean;
  onPress?: () => void;
  first?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [
        styles.row,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={20} color={danger ? colors.danger : colors.primary} />
      <Text style={[styles.label, { color: danger ? colors.danger : colors.text }]}>{label}</Text>
      {typeof value === 'string' ? (
        <Text numberOfLines={1} style={[styles.value, { color: colors.textMuted }]}>
          {value}
        </Text>
      ) : (
        value
      )}
      {onPress && !danger ? <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textMuted} /> : null}
    </Pressable>
  );
}

type Summary = {
  requested: { count: number; bytes: number };
  output: { count: number; bytes: number };
  saved: number;
  cache: number;
};

export default function SettingsScreen() {
  const { colors, mode, setMode } = useTheme();
  const { health, checking, retry } = useServerHealth();
  const [summary, setSummary] = useState<Summary>({
    requested: { count: 0, bytes: 0 },
    output: { count: 0, bytes: 0 },
    saved: 0,
    cache: 0,
  });

  const refresh = useCallback(() => {
    try {
      setSummary({
        requested: folderStats('requested'),
        output: folderStats('output'),
        saved: compressionSavings().savedBytes,
        cache: cacheSize(),
      });
    } catch (error) {
      console.warn('Could not read storage', error);
    }
  }, []);

  useFocusEffect(refresh);

  const apiUrl = getApiUrl();
  const status =
    checking || !health
      ? { text: 'Checking…', color: colors.textMuted }
      : health.state === 'online'
        ? { text: 'Online', color: colors.success }
        : health.state === 'offline'
          ? { text: 'Unreachable', color: colors.danger }
          : { text: 'Not configured', color: colors.textMuted };
  const latency = !checking && health && health.state !== 'unset' && health.latencyMs !== null ? `${health.latencyMs} ms` : '—';

  const onClearCache = async () => {
    const ok = await confirm({
      title: 'Clear cache?',
      message: `Frees ${formatBytes(summary.cache)} of temporary files. Your Requested and Output files are kept.`,
      confirmLabel: 'Clear cache',
      destructive: true,
    });
    if (!ok) return;
    try {
      const freed = clearCache();
      toast(`Cache cleared · ${formatBytes(freed)} freed`);
    } catch (error) {
      showError('Could not clear cache', error);
    }
    refresh();
  };

  const onClearFolder = async (kind: FolderKind) => {
    const { count } = summary[kind];
    if (count === 0) {
      toast(`${FOLDER_LABELS[kind]} is already empty`, 'info');
      return;
    }
    const ok = await confirm({
      title: `Delete all ${FOLDER_LABELS[kind]}?`,
      message: `${count} file(s) will be permanently removed.`,
      confirmLabel: 'Delete all',
      destructive: true,
    });
    if (!ok) return;
    try {
      const removed = clearFolder(kind);
      toast(`${removed} file(s) deleted`);
    } catch (error) {
      showError('Delete failed', error);
    }
    refresh();
  };

  const onClearHistory = async () => {
    const ok = await confirm({
      title: 'Clear conversion history?',
      message: 'Recent conversions and size savings reset. Files are kept.',
      confirmLabel: 'Clear',
      destructive: true,
    });
    if (!ok) return;
    await clearHistory();
    toast('History cleared');
    refresh();
  };

  const totalFiles = summary.requested.count + summary.output.count;
  const totalBytes = summary.requested.bytes + summary.output.bytes;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Card title="APPEARANCE">
        <View style={styles.padded}>
          <SegmentedControl<ThemeMode>
            segments={[
              { key: 'light', label: '☀  Light' },
              { key: 'dark', label: '☾  Dark' },
            ]}
            value={mode}
            onChange={setMode}
          />
        </View>
      </Card>

      <Card title="CONVERSION SERVER">
        <Row
          first
          icon="server-network"
          label="Status"
          value={
            <View style={styles.statusValue}>
              {checking ? (
                <ActivityIndicator size="small" color={colors.textMuted} />
              ) : (
                <View style={[styles.dot, { backgroundColor: status.color }]} />
              )}
              <Text style={{ color: status.color, fontWeight: '700' }}>{status.text}</Text>
            </View>
          }
        />
        <Row icon="timer-outline" label="Latency" value={latency} />
        <Row icon="link-variant" label="API URL" value={apiUrl ?? 'Not set'} />
        {!checking && health?.state === 'offline' ? (
          <Text style={[styles.error, { color: colors.danger }]}>{health.error}</Text>
        ) : null}
        <View style={styles.padded}>
          <Pressable
            onPress={retry}
            disabled={checking || !apiUrl}
            style={({ pressed }) => [
              styles.retry,
              { backgroundColor: colors.surfaceAlt, opacity: checking || !apiUrl ? 0.5 : pressed ? 0.7 : 1 },
            ]}
          >
            <MaterialCommunityIcons name="refresh" size={18} color={colors.primary} />
            <Text style={{ color: colors.primary, fontWeight: '700' }}>{checking ? 'Pinging…' : 'Retry ping'}</Text>
          </Pressable>
        </View>
      </Card>

      <Card title="STORAGE">
        <View style={[styles.stats, styles.padded]}>
          <Stat label="Files" value={String(totalFiles)} />
          <Stat label="Used" value={formatBytes(totalBytes)} />
          <Stat label="Saved" value={formatBytes(summary.saved)} highlight />
        </View>
        <Row icon="broom" label="Clear cache" value={formatBytes(summary.cache)} onPress={onClearCache} />
        <Row
          icon="folder-download-outline"
          label={`Clear ${FOLDER_LABELS.requested}`}
          value={`${summary.requested.count} · ${formatBytes(summary.requested.bytes)}`}
          danger
          onPress={() => onClearFolder('requested')}
        />
        <Row
          icon="folder-check-outline"
          label={`Clear ${FOLDER_LABELS.output}`}
          value={`${summary.output.count} · ${formatBytes(summary.output.bytes)}`}
          danger
          onPress={() => onClearFolder('output')}
        />
        <Row icon="history" label="Clear conversion history" danger onPress={onClearHistory} />
      </Card>

      <Card title="ABOUT">
        <Row first icon="information-outline" label="PolyFile" value={`v${Constants.expoConfig?.version ?? '—'}`} />
      </Card>
    </ScrollView>
  );
}

function Stat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: colors.surfaceAlt }]}>
      <Text style={[styles.statValue, { color: highlight ? colors.success : colors.text }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 32 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1, marginTop: 18, marginBottom: 10 },
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14 },
  padded: { paddingVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  label: { flex: 1, fontSize: 15, fontWeight: '600' },
  value: { fontSize: 13, maxWidth: '55%' },
  statusValue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  error: { fontSize: 12, paddingBottom: 4 },
  retry: { flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, borderRadius: 12 },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, borderRadius: 12, paddingVertical: 12, alignItems: 'center', gap: 2 },
  statValue: { fontSize: 16, fontWeight: '800' },
  statLabel: { fontSize: 11, fontWeight: '600' },
});
