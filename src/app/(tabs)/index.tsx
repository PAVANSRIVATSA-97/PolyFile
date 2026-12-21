import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { QuickAction } from '../../components/QuickAction';
import { RecentActivity } from '../../components/RecentActivity';
import { ServerStatusModal } from '../../components/ServerStatusModal';
import { StatusPill } from '../../components/StatusPill';
import { ToolCard, ToolGrid } from '../../components/ToolCard';
import { SearchBar, SectionTitle } from '../../components/ui';
import { CATEGORIES, popularTools, searchTools } from '../../constants/tools';
import { useServerHealth } from '../../hooks/useServerHealth';
import { previewFile, shareFile } from '../../services/converter';
import { showError } from '../../services/dialog';
import { recentConversions, type RecentItem } from '../../services/history';
import { pickDocuments, pickFromGallery } from '../../services/pickers';
import type { StoredFile } from '../../services/storage';
import { useTheme } from '../../theme/ThemeContext';

export default function HomeScreen() {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [importing, setImporting] = useState(false);
  const [serverModal, setServerModal] = useState(false);
  const { health, checking, retry } = useServerHealth();

  useFocusEffect(
    useCallback(() => {
      try {
        setRecent(recentConversions(3));
      } catch (error) {
        console.warn('Could not read history', error);
      }
    }, []),
  );

  const results = useMemo(() => searchTools(query), [query]);
  const best =
    results.length > 0 && (results.length === 1 || results[0].score - results[1].score >= 20) ? results[0].tool : null;
  const rest = best ? results.slice(1) : results;

  const runImport = async (picker: () => Promise<StoredFile[]>) => {
    setImporting(true);
    try {
      const files = await picker();
      if (files.length > 0) {
        router.navigate({
          pathname: '/files',
          params: { segment: 'requested', pending: JSON.stringify(files.map((f) => f.name)), at: String(Date.now()) },
        });
      }
    } catch (error) {
      showError('Import failed', error);
    } finally {
      setImporting(false);
    }
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <SearchBar
          large
          value={query}
          onChangeText={setQuery}
          placeholder="Search tools (e.g., PDF to Word, Merge, JPG)..."
        />

        {query.trim() ? (
          results.length === 0 ? (
            <View style={styles.empty}>
              <MaterialCommunityIcons name="text-search" size={44} color={colors.textMuted} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No tools match “{query.trim()}”</Text>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                Try a format like PDF, Word, Excel or JPG, or an action like merge, split or compress.
              </Text>
              <Pressable onPress={() => router.navigate('/tools')} style={styles.link}>
                <Text style={[styles.linkText, { color: colors.primary }]}>Browse all tools</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {best ? (
                <>
                  <SectionTitle title="Best match" />
                  <ToolCard tool={best} variant="row" highlight />
                </>
              ) : null}
              {CATEGORIES.map((cat) => {
                const inCat = rest.filter((r) => r.tool.category === cat.key);
                if (inCat.length === 0) return null;
                return (
                  <View key={cat.key}>
                    <SectionTitle title={cat.title} right={<Text style={[styles.count, { color: colors.textMuted }]}>{inCat.length}</Text>} />
                    <View style={styles.list}>
                      {inCat.map((r) => (
                        <ToolCard key={r.tool.id} tool={r.tool} variant="row" />
                      ))}
                    </View>
                  </View>
                );
              })}
            </>
          )
        ) : (
          <>
            <SectionTitle title="Quick actions" />
            <View style={styles.actions}>
              <QuickAction icon="camera-outline" label="Camera" disabled={importing} onPress={() => router.push('/camera')} />
              <QuickAction
                icon="image-multiple-outline"
                label="Gallery"
                disabled={importing}
                onPress={() => runImport(() => pickFromGallery())}
              />
              <QuickAction
                icon="file-upload-outline"
                label="Pick Document"
                disabled={importing}
                onPress={() => runImport(() => pickDocuments())}
              />
            </View>
            {importing ? <ActivityIndicator style={styles.spinner} color={colors.primary} /> : null}

            <SectionTitle
              title="Popular tools"
              right={
                <Pressable onPress={() => router.navigate('/tools')} hitSlop={8}>
                  <Text style={[styles.linkText, { color: colors.primary }]}>See all</Text>
                </Pressable>
              }
            />
            <ToolGrid tools={popularTools()} />

            <SectionTitle
              title="Recent conversions"
              right={
                recent.length > 0 ? (
                  <Pressable
                    onPress={() => router.navigate({ pathname: '/files', params: { segment: 'output', at: String(Date.now()) } })}
                    hitSlop={8}
                  >
                    <Text style={[styles.linkText, { color: colors.primary }]}>View all</Text>
                  </Pressable>
                ) : undefined
              }
            />
            <RecentActivity
              items={recent}
              onOpen={(file) => previewFile(file).catch((e) => showError('Could not open file', e))}
              onShare={(file) => shareFile(file).catch((e) => showError('Could not share file', e))}
            />

            <View style={styles.pill}>
              <StatusPill health={health} checking={checking} onPress={() => setServerModal(true)} />
            </View>
          </>
        )}
      </ScrollView>

      <ServerStatusModal
        visible={serverModal}
        health={health}
        checking={checking}
        onRetry={retry}
        onClose={() => setServerModal(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 32 },
  actions: { flexDirection: 'row', gap: 12 },
  spinner: { marginTop: 12 },
  list: { gap: 10 },
  count: { fontSize: 12, fontWeight: '700' },
  pill: { marginTop: 24 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 48, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 17, fontWeight: '700', textAlign: 'center' },
  emptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  link: { marginTop: 8, padding: 8 },
  linkText: { fontSize: 13, fontWeight: '700' },
});
