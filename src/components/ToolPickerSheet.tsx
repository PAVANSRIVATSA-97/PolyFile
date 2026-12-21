import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CATEGORIES, toolsForFiles, type Tool } from '../constants/tools';
import { formatLabel, iconFor, isImage } from '../services/formats';
import { formatBytes, type FolderKind, type StoredFile } from '../services/storage';
import { useTheme } from '../theme/ThemeContext';
import { openTool, ToolCard } from './ToolCard';

type Props = {
  /** Files to run a tool on. Empty hides the sheet. */
  files: StoredFile[];
  kind: FolderKind;
  /** How many more freshly picked files are waiting after these. */
  queued?: number;
  onClose: () => void;
  onOpenFile: (file: StoredFile) => void;
};

/** "What do you want to do with this file?" — lists every tool that accepts it. */
export function ToolPickerSheet({ files, kind, queued = 0, onClose, onOpenFile }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const tools = useMemo(() => toolsForFiles(files.map((f) => f.format)), [files]);
  const single = files.length === 1 ? files[0] : null;
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);

  const choose = (tool: Tool) => {
    onClose();
    openTool(tool, { names: files.map((f) => f.name), kind });
  };

  return (
    <Modal visible={files.length > 0} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View
        style={[
          styles.sheet,
          { backgroundColor: colors.background, borderColor: colors.border, paddingBottom: insets.bottom + 16 },
        ]}
      >
        <View style={[styles.handle, { backgroundColor: colors.border }]} />
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: colors.text }]}>What do you want to do?</Text>
          {queued > 0 ? <Text style={[styles.queued, { color: colors.textMuted }]}>+{queued} more</Text> : null}
        </View>

        <View style={[styles.preview, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {single && isImage(single.format) ? (
            <Image source={{ uri: single.uri }} style={styles.thumb} resizeMode="cover" />
          ) : (
            <View style={[styles.thumb, styles.iconThumb, { backgroundColor: colors.surfaceAlt }]}>
              <MaterialCommunityIcons
                name={single ? iconFor(single.format) : 'file-multiple-outline'}
                size={32}
                color={colors.primary}
              />
            </View>
          )}
          <View style={styles.previewInfo}>
            <Text numberOfLines={2} style={[styles.fileName, { color: colors.text }]}>
              {single ? single.name : `${files.length} files selected`}
            </Text>
            <Text style={[styles.fileMeta, { color: colors.textMuted }]}>
              {single
                ? `${formatLabel(single.format)} · ${formatBytes(single.size)}`
                : `${formatBytes(totalBytes)} · ${[...new Set(files.map((f) => formatLabel(f.format)))].join(', ')}`}
            </Text>
            {single ? (
              <Pressable onPress={() => onOpenFile(single)} hitSlop={8} style={styles.openButton}>
                <MaterialCommunityIcons name="eye-outline" size={16} color={colors.primary} />
                <Text style={[styles.openText, { color: colors.primary }]}>Open file</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          {tools.length === 0 ? (
            <View style={styles.empty}>
              <MaterialCommunityIcons name="tools" size={28} color={colors.textMuted} />
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                {files.length > 1
                  ? 'No single tool accepts all of these files. Select files of the same type.'
                  : 'No tools accept this file type yet.'}
              </Text>
            </View>
          ) : (
            CATEGORIES.map((cat) => {
              const inCat = tools.filter((t) => t.category === cat.key);
              if (inCat.length === 0) return null;
              return (
                <View key={cat.key} style={styles.group}>
                  <Text style={[styles.groupTitle, { color: colors.textMuted }]}>{cat.title.toUpperCase()}</Text>
                  {inCat.map((t) => (
                    <ToolCard key={t.id} tool={t} variant="row" onPress={() => choose(t)} />
                  ))}
                </View>
              );
            })
          )}
        </ScrollView>

        <Pressable onPress={onClose} style={[styles.later, { backgroundColor: colors.surfaceAlt }]}>
          <Text style={[styles.laterText, { color: colors.text }]}>{queued > 0 ? 'Skip' : 'Not now'}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  title: { fontSize: 20, fontWeight: '800' },
  queued: { fontSize: 13, fontWeight: '600' },
  preview: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 12,
  },
  thumb: { width: 64, height: 64, borderRadius: 12 },
  iconThumb: { alignItems: 'center', justifyContent: 'center' },
  previewInfo: { flex: 1, justifyContent: 'center', gap: 3 },
  fileName: { fontSize: 15, fontWeight: '600' },
  fileMeta: { fontSize: 12 },
  openButton: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2, alignSelf: 'flex-start' },
  openText: { fontSize: 13, fontWeight: '700' },
  list: { marginTop: 8 },
  listContent: { paddingBottom: 8 },
  group: { gap: 8, marginTop: 12 },
  groupTitle: { fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  empty: { alignItems: 'center', gap: 8, padding: 24 },
  emptyText: { fontSize: 14, textAlign: 'center' },
  later: { marginTop: 12, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  laterText: { fontSize: 15, fontWeight: '700' },
});
