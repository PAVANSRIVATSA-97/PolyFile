import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatLabel, iconFor, type FileFormat } from '../services/formats';
import { formatBytes, formatDate, listFiles, type StoredFile } from '../services/storage';
import { useTheme } from '../theme/ThemeContext';
import { Badge, SegmentedControl } from './ui';

type Props = {
  visible: boolean;
  accept: FileFormat[];
  /** Files already chosen in the tool (hidden from the list). */
  exclude: string[];
  maxSelectable: number;
  onClose: () => void;
  onAdd: (files: StoredFile[]) => void;
};

/** Pick files already stored in PolyFile (Requested or Output) for a tool. */
export function FileLibrarySheet({ visible, accept, exclude, maxSelectable, onClose, onAdd }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [kind, setKind] = useState<'requested' | 'output'>('requested');
  const [picked, setPicked] = useState<string[]>([]);
  const [wasVisible, setWasVisible] = useState(visible);

  // Reset each time the sheet opens.
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setPicked([]);
  }

  const lists = useMemo(() => {
    if (!visible) return { requested: [], output: [] };
    const ok = (f: StoredFile) => accept.includes(f.format) && !exclude.includes(f.uri);
    return { requested: listFiles('requested').filter(ok), output: listFiles('output').filter(ok) };
  }, [visible, accept, exclude]);

  const files = lists[kind];
  const all = [...lists.requested, ...lists.output];

  const toggle = (file: StoredFile) =>
    setPicked((prev) => {
      if (prev.includes(file.uri)) return prev.filter((u) => u !== file.uri);
      if (maxSelectable === 1) return [file.uri];
      if (prev.length >= maxSelectable) return prev;
      return [...prev, file.uri];
    });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View
        style={[
          styles.sheet,
          { backgroundColor: colors.background, borderColor: colors.border, paddingBottom: insets.bottom + 16 },
        ]}
      >
        <View style={[styles.handle, { backgroundColor: colors.border }]} />
        <Text style={[styles.title, { color: colors.text }]}>Choose from my files</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>
          Showing {[...new Set(accept.map(formatLabel))].join(', ')} files
        </Text>
        <SegmentedControl
          segments={[
            { key: 'requested', label: 'Requested', detail: String(lists.requested.length) },
            { key: 'output', label: 'Output', detail: String(lists.output.length) },
          ]}
          value={kind}
          onChange={setKind}
        />
        <FlatList
          style={styles.list}
          data={files}
          keyExtractor={(f) => f.uri}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <MaterialCommunityIcons name="file-hidden" size={32} color={colors.textMuted} />
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>No matching files in this folder.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const order = picked.indexOf(item.uri);
            const active = order >= 0;
            return (
              <Pressable
                onPress={() => toggle(item)}
                style={[
                  styles.row,
                  {
                    backgroundColor: colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                    borderWidth: active ? 2 : StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <MaterialCommunityIcons name={iconFor(item.format)} size={22} color={colors.primary} />
                <View style={styles.info}>
                  <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>
                    {item.name}
                  </Text>
                  <View style={styles.meta}>
                    <Badge label={formatLabel(item.format)} tone="muted" />
                    <Text style={[styles.metaText, { color: colors.textMuted }]}>
                      {formatBytes(item.size)} · {formatDate(item.modifiedAt)}
                    </Text>
                  </View>
                </View>
                <View
                  style={[
                    styles.check,
                    { borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primary : 'transparent' },
                  ]}
                >
                  {active ? (
                    <Text style={[styles.checkText, { color: colors.primaryText }]}>{maxSelectable === 1 ? '✓' : order + 1}</Text>
                  ) : null}
                </View>
              </Pressable>
            );
          }}
        />
        <View style={styles.footer}>
          <Pressable onPress={onClose} style={[styles.button, { backgroundColor: colors.surfaceAlt }]}>
            <Text style={[styles.buttonText, { color: colors.text }]}>Cancel</Text>
          </Pressable>
          <Pressable
            disabled={picked.length === 0}
            onPress={() => onAdd(picked.map((uri) => all.find((f) => f.uri === uri)).filter((f): f is StoredFile => !!f))}
            style={[styles.button, { backgroundColor: colors.primary, opacity: picked.length ? 1 : 0.45 }]}
          >
            <Text style={[styles.buttonText, { color: colors.primaryText }]}>
              {picked.length > 0 ? `Add ${picked.length}` : 'Add'}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    height: '78%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 10,
    gap: 10,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 4 },
  title: { fontSize: 20, fontWeight: '800' },
  subtitle: { fontSize: 13, marginTop: -6 },
  list: { flex: 1 },
  separator: { height: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14 },
  info: { flex: 1, gap: 4 },
  name: { fontSize: 14, fontWeight: '600' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 11 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  checkText: { fontSize: 12, fontWeight: '800' },
  empty: { alignItems: 'center', gap: 8, padding: 32 },
  emptyText: { fontSize: 14 },
  footer: { flexDirection: 'row', gap: 12 },
  button: { flex: 1, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  buttonText: { fontSize: 15, fontWeight: '700' },
});
