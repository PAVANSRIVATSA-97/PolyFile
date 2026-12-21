import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { FileRow } from '../../components/FileRow';
import { RenameDialog } from '../../components/RenameDialog';
import { ToolPickerSheet } from '../../components/ToolPickerSheet';
import { Chip, ChipRow, SearchBar, SegmentedControl } from '../../components/ui';
import { toolsForFiles } from '../../constants/tools';
import { previewFile, shareFile } from '../../services/converter';
import { confirm, showError, toast } from '../../services/dialog';
import { FORMAT_FILTERS, matchesFilter, type FormatFilter } from '../../services/formats';
import { historyByOutputName, renameHistoryEntry, type HistoryEntry } from '../../services/history';
import { jumpToTab } from '../../services/navigation';
import { saveToPhone } from '../../services/saveToDevice';
import {
  deleteFile,
  formatBytes,
  listFiles,
  renameFile,
  type FolderKind,
  type StoredFile,
} from '../../services/storage';
import { useTheme } from '../../theme/ThemeContext';

type Folders = Record<FolderKind, StoredFile[]>;

export default function FilesScreen() {
  const { colors } = useTheme();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ segment?: string; pending?: string; at?: string }>();

  const [segment, setSegment] = useState<FolderKind>(params.segment === 'output' ? 'output' : 'requested');
  const [folders, setFolders] = useState<Folders>({ requested: [], output: [] });
  const [history, setHistory] = useState<Map<string, HistoryEntry>>(new Map());
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FormatFilter>('all');
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [sheetFiles, setSheetFiles] = useState<StoredFile[]>([]);
  const [queue, setQueue] = useState<StoredFile[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [renaming, setRenaming] = useState<StoredFile | null>(null);

  const files = folders[segment];
  const selectionMode = selection.size > 0;

  const refresh = useCallback((): Folders => {
    try {
      const next = { requested: listFiles('requested'), output: listFiles('output') };
      setFolders(next);
      setHistory(historyByOutputName());
      setSelection((prev) => {
        if (prev.size === 0) return prev;
        const alive = new Set([...next.requested, ...next.output].map((f) => f.uri));
        return new Set([...prev].filter((uri) => alive.has(uri)));
      });
      return next;
    } catch (error) {
      showError('Could not read your files', error);
      return { requested: [], output: [] };
    }
  }, []);

  // Navigating here with ?segment=… (e.g. "View in Output Files") switches the segment.
  // `at` is a timestamp so repeated requests for the same segment still apply.
  const requestedSegment = params.segment;
  const segmentKey = `${params.segment ?? ''}@${params.at ?? ''}`;
  const [seenSegmentKey, setSeenSegmentKey] = useState(segmentKey);
  if (segmentKey !== seenSegmentKey) {
    setSeenSegmentKey(segmentKey);
    if (requestedSegment === 'output' || requestedSegment === 'requested') {
      setSegment(requestedSegment);
      setSelection(new Set());
    }
  }

  // Freshly picked files arrive as ?pending=[names]: ask what to do with each one.
  const pending = params.pending;
  useFocusEffect(
    useCallback(() => {
      const next = refresh();
      if (!pending) return;
      router.setParams({ pending: undefined });
      let names: string[] = [];
      try {
        names = JSON.parse(pending);
      } catch {
        names = [];
      }
      const picked = names
        .map((name) => next.requested.find((f) => f.name === name))
        .filter((f): f is StoredFile => !!f);
      if (picked.length === 0) return;
      toast(picked.length === 1 ? 'Added to Requested Files' : `${picked.length} files added to Requested Files`);
      setSheetFiles([picked[0]]);
      setQueue(picked.slice(1));
    }, [pending, refresh]),
  );

  // Leaving the tab clears the selection so the bar never lingers.
  useEffect(() => navigation.addListener('blur', () => setSelection(new Set())), [navigation]);

  const visibleFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((f) => matchesFilter(f.format, filter) && (!q || f.name.toLowerCase().includes(q)));
  }, [files, filter, query]);

  const selectedFiles = useMemo(() => files.filter((f) => selection.has(f.uri)), [files, selection]);
  const allVisibleSelected = visibleFiles.length > 0 && visibleFiles.every((f) => selection.has(f.uri));

  const sizeOf = (list: StoredFile[]) => formatBytes(list.reduce((sum, f) => sum + f.size, 0));

  const closeSheet = () => {
    if (queue.length > 0) {
      setSheetFiles([queue[0]]);
      setQueue(queue.slice(1));
    } else {
      setSheetFiles([]);
    }
  };

  const toggleSelect = (file: StoredFile) =>
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(file.uri)) next.delete(file.uri);
      else next.add(file.uri);
      return next;
    });

  const toggleSelectAll = () =>
    setSelection((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) visibleFiles.forEach((f) => next.delete(f.uri));
      else visibleFiles.forEach((f) => next.add(f.uri));
      return next;
    });

  const deleteFiles = async (targets: StoredFile[]) => {
    const ok = await confirm({
      title: targets.length === 1 ? 'Delete this file?' : `Delete ${targets.length} files?`,
      message: targets.length === 1 ? targets[0].name : 'They will be permanently removed from PolyFile.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    let failed = 0;
    for (const f of targets) {
      try {
        deleteFile(f.uri);
      } catch {
        failed += 1;
      }
    }
    setSelection(new Set());
    refresh();
    if (failed) showError('Some files could not be deleted', `${failed} file(s) are still in use.`);
    else toast(targets.length === 1 ? 'File deleted' : `${targets.length} files deleted`);
  };

  /** Throws a user-facing message (shown in the dialog) when the name can't be used. */
  const rename = async (file: StoredFile, newStem: string) => {
    const renamed = renameFile(file, newStem);
    if (renamed.name !== file.name) await renameHistoryEntry(file.name, renamed.name);
    setRenaming(null);
    setSelection((prev) => {
      if (!prev.has(file.uri)) return prev;
      const next = new Set(prev);
      next.delete(file.uri);
      next.add(renamed.uri);
      return next;
    });
    refresh();
    if (renamed.name !== file.name) toast(`Renamed to ${renamed.name}`);
  };

  const changeSegment = (key: FolderKind) => {
    setSegment(key);
    setSelection(new Set());
  };

  return (
    <View style={styles.flex}>
      <View style={styles.toolbar}>
        <SegmentedControl
          segments={[
            {
              key: 'requested',
              label: 'Requested Files',
              detail: `${folders.requested.length} · ${sizeOf(folders.requested)}`,
            },
            { key: 'output', label: 'Output Files', detail: `${folders.output.length} · ${sizeOf(folders.output)}` },
          ]}
          value={segment}
          onChange={changeSegment}
        />
        <SearchBar
          value={query}
          onChangeText={setQuery}
          placeholder={segment === 'requested' ? 'Search requested files' : 'Search output files'}
        />
        <ChipRow>
          {FORMAT_FILTERS.map((f) => {
            const count = files.filter((x) => matchesFilter(x.format, f.key)).length;
            return (
              <Chip
                key={f.key}
                label={count > 0 ? `${f.label} ${count}` : f.label}
                active={filter === f.key}
                onPress={() => setFilter(f.key)}
              />
            );
          })}
        </ChipRow>
        {visibleFiles.length > 0 ? (
          <View style={styles.listHeader}>
            <Text style={[styles.hint, { color: colors.textMuted }]}>
              {selectionMode ? `${selection.size} selected` : 'Long-press to select several'}
            </Text>
            <Pressable onPress={selectionMode ? () => setSelection(new Set()) : toggleSelectAll} hitSlop={8}>
              <Text style={[styles.link, { color: colors.primary }]}>{selectionMode ? 'Cancel' : 'Select all'}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <FlatList
        data={visibleFiles}
        keyExtractor={(item) => item.uri}
        contentContainerStyle={[styles.list, visibleFiles.length === 0 && styles.flexGrow]}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
            onRefresh={() => {
              setRefreshing(true);
              refresh();
              setRefreshing(false);
            }}
          />
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <MaterialCommunityIcons
              name={files.length === 0 ? 'folder-open-outline' : 'file-search-outline'}
              size={56}
              color={colors.textMuted}
            />
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {files.length === 0 ? 'Nothing here yet' : 'No matching files'}
            </Text>
            <Text style={[styles.emptyText, { color: colors.textMuted }]}>
              {files.length > 0
                ? 'Try a different search or filter.'
                : segment === 'requested'
                  ? 'Files you pick or capture are kept here so you can run tools on them.'
                  : 'Results from your tools will appear here.'}
            </Text>
            {files.length === 0 ? (
              <Pressable
                onPress={() => jumpToTab(navigation, segment === 'requested' ? 'index' : 'tools')}
                style={[styles.emptyButton, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: colors.primaryText, fontWeight: '700' }}>
                  {segment === 'requested' ? 'Add files' : 'Browse tools'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <FileRow
            file={item}
            history={segment === 'output' ? history.get(item.name) : undefined}
            canRunTool={toolsForFiles([item.format]).length > 0}
            selectionMode={selectionMode}
            selected={selection.has(item.uri)}
            onToggleSelect={() => toggleSelect(item)}
            onRunTool={() => setSheetFiles([item])}
            onPreview={() => previewFile(item).catch((e) => showError('Could not open file', e))}
            onShare={() => shareFile(item).catch((e) => showError('Could not share file', e))}
            onSave={() => saveToPhone([item])}
            onRename={() => setRenaming(item)}
            onDelete={() => deleteFiles([item])}
          />
        )}
      />

      {selectionMode ? (
        <View style={[styles.bar, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          <Pressable onPress={toggleSelectAll} hitSlop={8} style={styles.barLink}>
            <MaterialCommunityIcons
              name={allVisibleSelected ? 'checkbox-multiple-marked-outline' : 'checkbox-multiple-blank-outline'}
              size={20}
              color={colors.primary}
            />
            <Text style={{ color: colors.primary, fontWeight: '700' }}>{allVisibleSelected ? 'None' : 'All'}</Text>
          </Pressable>
          <View style={styles.barActions}>
            <Pressable
              onPress={() => deleteFiles(selectedFiles)}
              accessibilityLabel="Delete selected"
              style={[styles.barIcon, { backgroundColor: colors.surfaceAlt }]}
            >
              <MaterialCommunityIcons name="trash-can-outline" size={20} color={colors.danger} />
            </Pressable>
            <Pressable
              onPress={() => saveToPhone(selectedFiles)}
              accessibilityLabel="Save selected to phone"
              style={[styles.barIcon, { backgroundColor: colors.surfaceAlt }]}
            >
              <MaterialCommunityIcons name="download-outline" size={20} color={colors.text} />
            </Pressable>
            <Pressable
              onPress={() => setSheetFiles(selectedFiles)}
              style={[styles.barButton, { backgroundColor: colors.primary }]}
            >
              <MaterialCommunityIcons name="tools" size={18} color={colors.primaryText} />
              <Text style={{ color: colors.primaryText, fontWeight: '700' }}>Run tool on {selection.size}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <ToolPickerSheet
        files={sheetFiles}
        kind={segment}
        queued={queue.length}
        onClose={closeSheet}
        onOpenFile={(file) => previewFile(file).catch((e) => showError('Could not open file', e))}
      />

      {renaming ? (
        <RenameDialog file={renaming} onCancel={() => setRenaming(null)} onSave={(stem) => rename(renaming, stem)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexGrow: { flexGrow: 1 },
  toolbar: { paddingHorizontal: 16, paddingTop: 8, gap: 12 },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  hint: { fontSize: 12 },
  link: { fontSize: 13, fontWeight: '700' },
  list: { padding: 16, paddingTop: 10, paddingBottom: 110 },
  separator: { height: 12 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 32 },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  emptyButton: { marginTop: 12, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  barLink: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  barActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  barButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12 },
});
