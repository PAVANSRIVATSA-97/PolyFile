import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { iconFor } from '../services/formats';
import { formatBytes, formatDate, type StoredFile } from '../services/storage';
import { useTheme } from '../theme/ThemeContext';

type Props = {
  file: StoredFile;
  canConvert: boolean;
  busyLabel?: string | null;
  selected?: boolean;
  selectionMode?: boolean;
  onToggleSelect?: () => void;
  onLongPress?: () => void;
  onConvert: () => void;
  onPreview: () => void;
  onShare: () => void;
  onDelete: () => void;
};

function RowAction({
  icon,
  label,
  onPress,
  color,
  disabled,
}: {
  icon: ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  onPress: () => void;
  color: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.action, { opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }]}
    >
      <MaterialCommunityIcons name={icon} size={20} color={color} />
      <Text style={[styles.actionLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function FileRow({
  file,
  canConvert,
  busyLabel,
  selected,
  selectionMode,
  onToggleSelect,
  onLongPress,
  onConvert,
  onPreview,
  onShare,
  onDelete,
}: Props) {
  const { colors } = useTheme();
  const busy = Boolean(busyLabel);

  return (
    <Pressable
      onPress={selectionMode ? onToggleSelect : onPreview}
      onLongPress={onLongPress}
      style={[
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: selected ? colors.primary : colors.border,
          borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
        },
      ]}
    >
      <View style={styles.top}>
        {selectionMode ? (
          <MaterialCommunityIcons
            name={selected ? 'checkbox-marked-circle' : 'checkbox-blank-circle-outline'}
            size={24}
            color={selected ? colors.primary : colors.textMuted}
          />
        ) : null}
        <View style={[styles.iconWrap, { backgroundColor: colors.surfaceAlt }]}>
          <MaterialCommunityIcons name={iconFor(file.format)} size={24} color={colors.primary} />
        </View>
        <View style={styles.info}>
          <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>
            {file.name}
          </Text>
          <View style={styles.metaRow}>
            <View style={[styles.badge, { backgroundColor: colors.primary }]}>
              <Text style={[styles.badgeText, { color: colors.primaryText }]}>{file.format.toUpperCase()}</Text>
            </View>
            <Text style={[styles.meta, { color: colors.textMuted }]}>
              {formatBytes(file.size)} · {formatDate(file.modifiedAt)}
            </Text>
          </View>
        </View>
      </View>

      {busy ? (
        <View style={styles.busy}>
          <ActivityIndicator color={colors.primary} />
          <Text style={[styles.meta, { color: colors.textMuted }]}>{busyLabel}</Text>
        </View>
      ) : !selectionMode ? (
        <View style={[styles.actions, { borderTopColor: colors.border }]}>
          {canConvert ? (
            <RowAction icon="swap-horizontal" label="Convert" color={colors.primary} onPress={onConvert} />
          ) : null}
          <RowAction icon="eye-outline" label="Preview" color={colors.text} onPress={onPreview} />
          <RowAction icon="share-variant-outline" label="Share" color={colors.text} onPress={onShare} />
          <RowAction icon="trash-can-outline" label="Delete" color={colors.danger} onPress={onDelete} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { borderRadius: 14, padding: 14, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWrap: { width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, gap: 6 },
  name: { fontSize: 15, fontWeight: '600' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  badge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  meta: { fontSize: 12 },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  action: { alignItems: 'center', gap: 2, paddingHorizontal: 8 },
  actionLabel: { fontSize: 11, fontWeight: '600' },
  busy: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 4 },
});
