import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Tool } from '../constants/tools';
import { useTheme } from '../theme/ThemeContext';

type Props = {
  tool: Tool;
  /** grid = square-ish card for 2-column grids; row = full-width list item. */
  variant?: 'grid' | 'row';
  highlight?: boolean;
  /** Pre-selected file names (from Requested/Output) to hand to the tool screen. */
  files?: { names: string[]; kind: 'requested' | 'output' };
  onPress?: () => void;
};

export function openTool(tool: Tool, files?: Props['files']) {
  router.push({
    pathname: '/tool/[id]',
    params: files ? { id: tool.id, files: JSON.stringify(files.names), kind: files.kind } : { id: tool.id },
  });
}

export function ToolCard({ tool, variant = 'grid', highlight, files, onPress }: Props) {
  const { colors } = useTheme();
  const tint = `${tool.accentColor}1F`;
  const press = onPress ?? (() => openTool(tool, files));

  if (variant === 'row') {
    return (
      <Pressable
        onPress={press}
        accessibilityRole="button"
        accessibilityLabel={`${tool.title}. ${tool.description}`}
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: colors.surface,
            borderColor: highlight ? colors.primary : colors.border,
            borderWidth: highlight ? 1.5 : StyleSheet.hairlineWidth,
            opacity: pressed ? 0.75 : 1,
          },
        ]}
      >
        <View style={[styles.iconRow, { backgroundColor: tint }]}>
          <MaterialCommunityIcons name={tool.icon} size={24} color={tool.accentColor} />
        </View>
        <View style={styles.rowText}>
          <Text style={[styles.title, { color: colors.text }]}>{tool.title}</Text>
          <Text numberOfLines={1} style={[styles.desc, { color: colors.textMuted }]}>
            {tool.description}
          </Text>
        </View>
        {tool.processingMode === 'local' ? (
          <MaterialCommunityIcons name="cellphone-check" size={16} color={colors.textMuted} />
        ) : null}
        <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textMuted} />
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={`${tool.title}. ${tool.description}`}
      style={({ pressed }) => [
        styles.grid,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.75 : 1 },
      ]}
    >
      <View style={[styles.iconGrid, { backgroundColor: tint }]}>
        <MaterialCommunityIcons name={tool.icon} size={26} color={tool.accentColor} />
      </View>
      <Text numberOfLines={1} style={[styles.title, { color: colors.text }]}>
        {tool.title}
      </Text>
      <Text numberOfLines={2} style={[styles.desc, { color: colors.textMuted }]}>
        {tool.description}
      </Text>
    </Pressable>
  );
}

/** Two-column grid of tool cards. */
export function ToolGrid({ tools }: { tools: Tool[] }) {
  const rows: Tool[][] = [];
  for (let i = 0; i < tools.length; i += 2) rows.push(tools.slice(i, i + 2));
  return (
    <View style={styles.gridWrap}>
      {rows.map((pair) => (
        <View key={pair[0].id} style={styles.gridRow}>
          {pair.map((t) => (
            <ToolCard key={t.id} tool={t} />
          ))}
          {pair.length === 1 ? <View style={styles.gridSpacer} /> : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  gridWrap: { gap: 12 },
  gridRow: { flexDirection: 'row', gap: 12 },
  gridSpacer: { flex: 1 },
  grid: { flex: 1, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 6, minHeight: 132 },
  iconGrid: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16 },
  iconRow: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '700' },
  desc: { fontSize: 12, lineHeight: 16 },
});
