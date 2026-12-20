import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { ConvertSheet } from '../../components/ConvertSheet';
import { FileRow } from '../../components/FileRow';
import type { RemoteStatus } from '../../services/apiConverter';
import { convertFile, previewFile, shareFile } from '../../services/converter';
import { getTargets, isImage, type ConversionTarget } from '../../services/formats';
import { imagesToPdf } from '../../services/localConverter';
import { deleteFile, FOLDER_LABELS, listFiles, type FolderKind, type StoredFile } from '../../services/storage';
import { useTheme } from '../../theme/ThemeContext';

const STATUS_LABELS: Record<RemoteStatus, string> = {
  uploading: 'Uploading…',
  converting: 'Converting on server…',
  saving: 'Saving output…',
  done: 'Done',
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function FolderScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ kind: string }>();
  const kind: FolderKind = params.kind === 'output' ? 'output' : 'requested';

  const [files, setFiles] = useState<StoredFile[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<Record<string, string>>({});
  const [converting, setConverting] = useState<StoredFile | null>(null);
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [merging, setMerging] = useState(false);

  const selectionMode = selection.size > 0;

  const refresh = useCallback(() => {
    try {
      setFiles(listFiles(kind));
    } catch (error) {
      Alert.alert('Could not read folder', errorMessage(error));
    }
  }, [kind]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const setBusyLabel = (uri: string, label: string | null) =>
    setBusy((prev) => {
      const next = { ...prev };
      if (label) next[uri] = label;
      else delete next[uri];
      return next;
    });

  const runConversion = async (file: StoredFile, target: ConversionTarget, quality: number) => {
    setConverting(null);
    setBusyLabel(file.uri, target.engine === 'local' ? 'Converting on device…' : STATUS_LABELS.uploading);
    try {
      const result = await convertFile(file, target, {
        quality,
        onStatus: (status) => setBusyLabel(file.uri, STATUS_LABELS[status]),
      });
      Alert.alert('Conversion complete', `Saved ${result.name} to Output Files.`, [
        { text: 'OK', style: 'cancel' },
        { text: 'Open', onPress: () => previewFile(result).catch((e) => Alert.alert('Preview failed', errorMessage(e))) },
        { text: 'View folder', onPress: () => router.push({ pathname: '/folder/[kind]', params: { kind: 'output' } }) },
      ]);
    } catch (error) {
      Alert.alert('Conversion failed', errorMessage(error));
    } finally {
      setBusyLabel(file.uri, null);
      refresh();
    }
  };

  const confirmDelete = (file: StoredFile) => {
    Alert.alert('Delete file?', file.name, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          try {
            deleteFile(file.uri);
          } catch (error) {
            Alert.alert('Delete failed', errorMessage(error));
          }
          refresh();
        },
      },
    ]);
  };

  const toggleSelect = (file: StoredFile) => {
    if (!isImage(file.format)) return;
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(file.uri)) next.delete(file.uri);
      else next.add(file.uri);
      return next;
    });
  };

  const selectedFiles = useMemo(() => files.filter((f) => selection.has(f.uri)), [files, selection]);

  const mergeToPdf = async () => {
    setMerging(true);
    try {
      const result = await imagesToPdf(selectedFiles);
      setSelection(new Set());
      Alert.alert('PDF created', `Saved ${result.name} to Output Files.`);
    } catch (error) {
      Alert.alert('Could not create PDF', errorMessage(error));
    } finally {
      setMerging(false);
      refresh();
    }
  };

  return (
    <View style={styles.flex}>
      <Stack.Screen
        options={{
          title: FOLDER_LABELS[kind],
          headerRight: selectionMode
            ? () => (
                <Pressable onPress={() => setSelection(new Set())} hitSlop={10}>
                  <Text style={{ color: colors.primary, fontWeight: '600' }}>Cancel</Text>
                </Pressable>
              )
            : undefined,
        }}
      />

      <FlatList
        data={files}
        keyExtractor={(item) => item.uri}
        contentContainerStyle={[styles.list, files.length === 0 && styles.flexGrow]}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.primary}
            onRefresh={() => {
              setRefreshing(true);
              refresh();
              setRefreshing(false);
            }}
          />
        }
        ListHeaderComponent={
          kind === 'requested' && files.some((f) => isImage(f.format)) && !selectionMode ? (
            <Text style={[styles.hint, { color: colors.textMuted }]}>
              Tip: long-press images to select several and merge them into one PDF.
            </Text>
          ) : undefined
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <MaterialCommunityIcons name="folder-open-outline" size={56} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No files yet</Text>
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              {kind === 'requested'
                ? 'Use Camera, Gallery or Pick Document on the home screen to add files.'
                : 'Converted files will appear here.'}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <FileRow
            file={item}
            canConvert={kind === 'requested' && getTargets(item.format).length > 0}
            busyLabel={busy[item.uri] ?? null}
            selectionMode={selectionMode}
            selected={selection.has(item.uri)}
            onToggleSelect={() => toggleSelect(item)}
            onLongPress={kind === 'requested' ? () => toggleSelect(item) : undefined}
            onConvert={() => setConverting(item)}
            onPreview={() => previewFile(item).catch((e) => Alert.alert('Preview failed', errorMessage(e)))}
            onShare={() => shareFile(item).catch((e) => Alert.alert('Share failed', errorMessage(e)))}
            onDelete={() => confirmDelete(item)}
          />
        )}
      />

      {selectionMode ? (
        <View style={[styles.bar, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          <Text style={{ color: colors.text, fontWeight: '600' }}>{selection.size} selected</Text>
          <Pressable
            disabled={merging}
            onPress={mergeToPdf}
            style={[styles.barButton, { backgroundColor: colors.primary, opacity: merging ? 0.6 : 1 }]}
          >
            <MaterialCommunityIcons name="file-pdf-box" size={18} color={colors.primaryText} />
            <Text style={{ color: colors.primaryText, fontWeight: '700' }}>{merging ? 'Creating…' : 'Merge to PDF'}</Text>
          </Pressable>
        </View>
      ) : null}

      <ConvertSheet
        file={converting}
        onClose={() => setConverting(null)}
        onConfirm={(target, quality) => converting && runConversion(converting, target, quality)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexGrow: { flexGrow: 1 },
  list: { padding: 16, paddingBottom: 100 },
  separator: { height: 12 },
  hint: { fontSize: 12, marginBottom: 12 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 32 },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyText: { fontSize: 14, textAlign: 'center' },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    paddingBottom: 28,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  barButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
});
