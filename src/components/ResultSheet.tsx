import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatLabel, iconFor } from '../services/formats';
import type { StoredFile } from '../services/storage';
import type { ToolRunResult } from '../services/toolRunner';
import { useTheme } from '../theme/ThemeContext';
import { SizeDelta } from './SizeDelta';
import { Badge } from './ui';

type Props = {
  result: ToolRunResult | null;
  onOpen: (file: StoredFile) => void;
  onShare: (file: StoredFile) => void;
  /** Save copies on the phone (Gallery or a folder). */
  onSave: (files: StoredFile[]) => void;
  onViewOutput: () => void;
  /** "Done" button: finish and leave the tool. */
  onDone: () => void;
  /** Backdrop tap / Android back: just close the sheet. */
  onClose: () => void;
};

/** Completion sheet: outputs with size deltas, plus Open / Share / View in Output Files. */
export function ResultSheet({ result, onOpen, onShare, onSave, onViewOutput, onDone, onClose }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const outputs = result?.outputs ?? [];
  const failures = result?.failures ?? [];
  const first = outputs[0]?.file;
  const partial = failures.length > 0;

  return (
    <Modal visible={!!result} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View
        style={[
          styles.sheet,
          { backgroundColor: colors.background, borderColor: colors.border, paddingBottom: insets.bottom + 16 },
        ]}
      >
        <View style={[styles.handle, { backgroundColor: colors.border }]} />
        <View style={[styles.badge, { backgroundColor: `${partial ? colors.warning : colors.success}22` }]}>
          <MaterialCommunityIcons
            name={partial ? 'alert-circle' : 'check-circle'}
            size={34}
            color={partial ? colors.warning : colors.success}
          />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>{partial ? 'Finished with some errors' : 'All done!'}</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          {outputs.length === 1 ? 'Saved to Output Files' : `${outputs.length} files saved to Output Files`}
        </Text>
        {result && outputs.length > 0 ? (
          <View style={[styles.total, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <SizeDelta before={result.inputBytes} after={result.outputBytes} size={15} />
          </View>
        ) : null}

        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          {outputs.map(({ file, sourceBytes }) => (
            <View key={file.uri} style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <MaterialCommunityIcons name={iconFor(file.format)} size={24} color={colors.primary} />
              <View style={styles.info}>
                <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>
                  {file.name}
                </Text>
                <View style={styles.meta}>
                  <Badge label={formatLabel(file.format)} />
                  <SizeDelta before={sourceBytes} after={file.size} size={11} />
                </View>
              </View>
              {outputs.length > 1 ? (
                <>
                  <Pressable hitSlop={8} onPress={() => onOpen(file)} accessibilityLabel={`Open ${file.name}`}>
                    <MaterialCommunityIcons name="eye-outline" size={20} color={colors.text} />
                  </Pressable>
                  <Pressable hitSlop={8} onPress={() => onSave([file])} accessibilityLabel={`Save ${file.name} to phone`}>
                    <MaterialCommunityIcons name="download-outline" size={20} color={colors.text} />
                  </Pressable>
                  <Pressable hitSlop={8} onPress={() => onShare(file)} accessibilityLabel={`Share ${file.name}`}>
                    <MaterialCommunityIcons name="share-variant-outline" size={20} color={colors.text} />
                  </Pressable>
                </>
              ) : null}
            </View>
          ))}
          {failures.map((f) => (
            <View key={f.name} style={[styles.row, { backgroundColor: `${colors.danger}14`, borderColor: `${colors.danger}55` }]}>
              <MaterialCommunityIcons name="alert-circle-outline" size={22} color={colors.danger} />
              <View style={styles.info}>
                <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>
                  {f.name}
                </Text>
                <Text style={[styles.error, { color: colors.danger }]}>{f.error}</Text>
              </View>
            </View>
          ))}
        </ScrollView>

        {first && outputs.length === 1 ? (
          <View style={styles.actions}>
            <Pressable
              onPress={() => onOpen(first)}
              style={[styles.action, { backgroundColor: colors.primary }]}
              accessibilityRole="button"
            >
              <MaterialCommunityIcons name="eye-outline" size={18} color={colors.primaryText} />
              <Text style={[styles.actionText, { color: colors.primaryText }]}>Open</Text>
            </Pressable>
            <Pressable
              onPress={() => onSave([first])}
              style={[styles.action, { backgroundColor: colors.surfaceAlt }]}
              accessibilityRole="button"
              accessibilityLabel="Save to phone"
            >
              <MaterialCommunityIcons name="download-outline" size={18} color={colors.text} />
              <Text style={[styles.actionText, { color: colors.text }]}>Save</Text>
            </Pressable>
            <Pressable
              onPress={() => onShare(first)}
              style={[styles.action, { backgroundColor: colors.surfaceAlt }]}
              accessibilityRole="button"
            >
              <MaterialCommunityIcons name="share-variant-outline" size={18} color={colors.text} />
              <Text style={[styles.actionText, { color: colors.text }]}>Share</Text>
            </Pressable>
          </View>
        ) : null}
        {outputs.length > 1 ? (
          <Pressable
            onPress={() => onSave(outputs.map((o) => o.file))}
            style={[styles.secondary, { backgroundColor: colors.surfaceAlt }]}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="download-multiple" size={18} color={colors.text} />
            <Text style={[styles.actionText, { color: colors.text }]}>Save all {outputs.length} to phone</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={onViewOutput}
          style={[styles.secondary, { backgroundColor: outputs.length === 1 ? 'transparent' : colors.primary }]}
          accessibilityRole="button"
        >
          <MaterialCommunityIcons
            name="folder-check-outline"
            size={18}
            color={outputs.length === 1 ? colors.primary : colors.primaryText}
          />
          <Text style={[styles.actionText, { color: outputs.length === 1 ? colors.primary : colors.primaryText }]}>
            View in Output Files
          </Text>
        </Pressable>
        <Pressable onPress={onDone} style={styles.done} accessibilityRole="button" accessibilityHint="Goes back to Home">
          <Text style={[styles.doneText, { color: colors.textMuted }]}>Done</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 10,
    alignItems: 'stretch',
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 16 },
  badge: { alignSelf: 'center', width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 22, fontWeight: '800', textAlign: 'center', marginTop: 12 },
  subtitle: { fontSize: 14, textAlign: 'center', marginTop: 4 },
  total: {
    alignSelf: 'center',
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  list: { marginTop: 16, flexGrow: 0 },
  listContent: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 14, fontWeight: '600' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  error: { fontSize: 12 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  action: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderRadius: 14 },
  actionText: { fontSize: 15, fontWeight: '700' },
  secondary: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 10,
  },
  done: { alignItems: 'center', paddingVertical: 10 },
  doneText: { fontSize: 15, fontWeight: '700' },
});
