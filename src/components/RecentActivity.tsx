import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatLabel, iconFor } from '../services/formats';
import type { RecentItem } from '../services/history';
import type { StoredFile } from '../services/storage';
import { useTheme } from '../theme/ThemeContext';
import { SizeDelta } from './SizeDelta';
import { Badge } from './ui';

type Props = {
  items: RecentItem[];
  onOpen: (file: StoredFile) => void;
  onShare: (file: StoredFile) => void;
};

export function RecentActivity({ items, onOpen, onShare }: Props) {
  const { colors } = useTheme();

  if (items.length === 0) {
    return (
      <View style={[styles.empty, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <MaterialCommunityIcons name="history" size={20} color={colors.textMuted} />
        <Text style={[styles.emptyText, { color: colors.textMuted }]}>
          No conversions yet — pick a tool above to get started.
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {items.map(({ entry, file }, i) => (
        <View
          key={entry.id}
          style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
        >
          <Pressable
            style={styles.main}
            onPress={() => onOpen(file)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${file.name}`}
          >
            <View style={[styles.iconWrap, { backgroundColor: colors.surfaceAlt }]}>
              <MaterialCommunityIcons name={iconFor(file.format)} size={20} color={colors.primary} />
            </View>
            <View style={styles.info}>
              <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>
                {file.name}
              </Text>
              <View style={styles.meta}>
                <Badge label={`${formatLabel(entry.sourceFormat)} → ${formatLabel(entry.outputFormat)}`} tone="muted" />
                <SizeDelta before={entry.sourceBytes} after={file.size} size={11} />
              </View>
            </View>
          </Pressable>
          <Pressable
            hitSlop={8}
            onPress={() => onShare(file)}
            accessibilityLabel={`Share ${file.name}`}
            style={[styles.share, { backgroundColor: colors.surfaceAlt }]}
          >
            <MaterialCommunityIcons name="share-variant-outline" size={18} color={colors.primary} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconWrap: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 14, fontWeight: '600' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  share: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  empty: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 16,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
  },
  emptyText: { fontSize: 13, flex: 1 },
});
