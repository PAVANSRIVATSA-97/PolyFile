import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Stack, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FolderCard } from '../components/FolderCard';
import { QuickAction } from '../components/QuickAction';
import { checkHealth, getApiUrl } from '../services/apiConverter';
import { pickDocuments, pickFromGallery } from '../services/pickers';
import { folderStats, FOLDER_LABELS, type StoredFile } from '../services/storage';
import { useTheme } from '../theme/ThemeContext';

type Stats = { count: number; bytes: number };
type ServerState = 'unknown' | 'online' | 'offline' | 'unset';

export default function HomeScreen() {
  const { colors, mode, toggle } = useTheme();
  const [requested, setRequested] = useState<Stats>({ count: 0, bytes: 0 });
  const [output, setOutput] = useState<Stats>({ count: 0, bytes: 0 });
  const [importing, setImporting] = useState(false);
  const [server, setServer] = useState<ServerState>('unknown');

  const refresh = useCallback(() => {
    try {
      setRequested(folderStats('requested'));
      setOutput(folderStats('output'));
    } catch (error) {
      console.warn('Failed to read folders', error);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
      if (!getApiUrl()) {
        setServer('unset');
      } else {
        checkHealth().then((ok) => setServer(ok ? 'online' : 'offline'));
      }
    }, [refresh]),
  );

  const runImport = useCallback(
    async (picker: () => Promise<StoredFile[]>) => {
      setImporting(true);
      try {
        const files = await picker();
        if (files.length > 0) {
          refresh();
          router.push({ pathname: '/folder/[kind]', params: { kind: 'requested' } });
        }
      } catch (error) {
        Alert.alert('Import failed', error instanceof Error ? error.message : String(error));
      } finally {
        setImporting(false);
      }
    },
    [refresh],
  );

  const serverLabel: Record<ServerState, { text: string; color: string }> = {
    unknown: { text: 'Checking server…', color: colors.textMuted },
    online: { text: 'Server online', color: colors.success },
    offline: { text: 'Server unreachable — on-device conversions only', color: colors.danger },
    unset: { text: 'EXPO_PUBLIC_API_URL not set — on-device conversions only', color: colors.textMuted },
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable
              accessibilityRole="switch"
              accessibilityLabel="Toggle dark mode"
              accessibilityState={{ checked: mode === 'dark' }}
              onPress={toggle}
              hitSlop={10}
            >
              <MaterialCommunityIcons
                name={mode === 'dark' ? 'weather-sunny' : 'weather-night'}
                size={24}
                color={colors.text}
              />
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.heading, { color: colors.text }]}>Convert anything.</Text>
        <Text style={[styles.subheading, { color: colors.textMuted }]}>
          Images, PDFs, Word and text files — on-device where possible.
        </Text>

        <Text style={[styles.section, { color: colors.textMuted }]}>QUICK ACTIONS</Text>
        <View style={styles.actions}>
          <QuickAction icon="camera-outline" label="Camera" disabled={importing} onPress={() => router.push('/camera')} />
          <QuickAction
            icon="image-multiple-outline"
            label="Gallery"
            disabled={importing}
            onPress={() => runImport(pickFromGallery)}
          />
          <QuickAction
            icon="file-upload-outline"
            label="Pick Document"
            disabled={importing}
            onPress={() => runImport(pickDocuments)}
          />
        </View>
        {importing ? <ActivityIndicator style={styles.spinner} color={colors.primary} /> : null}

        <Text style={[styles.section, { color: colors.textMuted }]}>FOLDERS</Text>
        <View style={styles.folders}>
          <FolderCard
            title={FOLDER_LABELS.requested}
            icon="folder-download-outline"
            count={requested.count}
            bytes={requested.bytes}
            onPress={() => router.push({ pathname: '/folder/[kind]', params: { kind: 'requested' } })}
          />
          <FolderCard
            title={FOLDER_LABELS.output}
            icon="folder-check-outline"
            count={output.count}
            bytes={output.bytes}
            onPress={() => router.push({ pathname: '/folder/[kind]', params: { kind: 'output' } })}
          />
        </View>

        <View style={styles.status}>
          <View style={[styles.dot, { backgroundColor: serverLabel[server].color }]} />
          <Text style={[styles.statusText, { color: serverLabel[server].color }]}>{serverLabel[server].text}</Text>
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 40 },
  heading: { fontSize: 28, fontWeight: '800' },
  subheading: { fontSize: 14, marginTop: 6 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1, marginTop: 28, marginBottom: 12 },
  actions: { flexDirection: 'row', gap: 12 },
  spinner: { marginTop: 12 },
  folders: { gap: 12 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 28 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 12, flexShrink: 1 },
});
