import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getTool } from '../constants/tools';
import { formatLabel, iconFor } from '../services/formats';
import type { HistoryEntry } from '../services/history';
import { formatBytes, formatDate, type StoredFile } from '../services/storage';
import { useTheme } from '../theme/ThemeContext';
import { SizeDelta } from './SizeDelta';
import { Badge } from './ui';

type Props = {
  file: StoredFile;
  /** Conversion record for output files, used to show the size delta. */
  history?: HistoryEntry;
  canRunTool: boolean;
  selected?: boolean;
  selectionMode?: boolean;
  onToggleSelect: () => void;
  onRunTool: () => void;
  onPreview: () => void;
  onShare: () => void;
  /** Save a copy on the phone (Gallery or a folder). */
  onSave: () => void;
  onRename: () => void;
  onDelete: () => void;
};

function RowAction({
  icon,
  label,
  onPress,
  color,
}: {
  icon: ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  onPress: () => void;
  color: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.action, { opacity: pressed ? 0.6 : 1 }]}
    >
      <MaterialCommunityIcons name={icon} size={20} color={color} />
      <Text style={[styles.actionLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function FileRow({
  file,
  history,
  canRunTool,
  selected,
  selectionMode,
  onToggleSelect,
  onRunTool,
  onPreview,
  onShare,
  onSave,
  onRename,
  onDelete,
}: Props) {
  const { colors } = useTheme();
  const tool = history?.toolId ? getTool(history.toolId) : undefined;

  return (
    <Pressable
      onPress={selectionMode ? onToggleSelect : onPreview}
      onLongPress={onToggleSelect}
      accessibilityHint={selectionMode ? 'Toggles selection' : 'Opens the file. Long-press to select.'}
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
            <Badge label={formatLabel(file.format)} />
            <Text style={[styles.meta, { color: colors.textMuted }]}>
              {history ? formatDate(file.modifiedAt) : `${formatBytes(file.size)} · ${formatDate(file.modifiedAt)}`}
            </Text>
          </View>
          {tool ? (
            <View
              style={[styles.toolTag, { backgroundColor: `${tool.accentColor}1A` }]}
              accessibilityLabel={`Made with ${tool.title}`}
            >
              <MaterialCommunityIcons name={tool.icon} size={13} color={tool.accentColor} />
              <Text style={[styles.toolText, { color: tool.accentColor }]} numberOfLines={1}>
                Made with {tool.title}
              </Text>
            </View>
          ) : null}
          {history ? (
            <View style={styles.metaRow}>
              <Badge label={`${formatLabel(history.sourceFormat)} → ${formatLabel(history.outputFormat)}`} tone="muted" />
              <SizeDelta before={history.sourceBytes} after={file.size} />
            </View>
          ) : null}
        </View>
      </View>

      {!selectionMode ? (
        <View style={[styles.actions, { borderTopColor: colors.border }]}>
          {canRunTool ? <RowAction icon="tools" label="Tool" color={colors.primary} onPress={onRunTool} /> : null}
          <RowAction icon="eye-outline" label="Open" color={colors.text} onPress={onPreview} />
          <RowAction icon="download-outline" label="Save" color={colors.text} onPress={onSave} />
          <RowAction icon="share-variant-outline" label="Share" color={colors.text} onPress={onShare} />
          <RowAction icon="pencil-outline" label="Rename" color={colors.text} onPress={onRename} />
          <RowAction icon="trash-can-outline" label="Delete" color={colors.danger} onPress={onDelete} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { borderRadius: 16, padding: 14, gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWrap: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  info: { flex: 1, gap: 6 },
  name: { fontSize: 15, fontWeight: '600' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  meta: { fontSize: 12 },
  toolTag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    maxWidth: '100%',
  },
  toolText: { fontSize: 11, fontWeight: '700', flexShrink: 1 },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  action: { alignItems: 'center', gap: 2, paddingHorizontal: 4, minWidth: 44 },
  actionLabel: { fontSize: 11, fontWeight: '600' },
});
