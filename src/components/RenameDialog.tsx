import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { errorMessage } from '../services/dialog';
import { getExtension } from '../services/formats';
import { baseName, type StoredFile } from '../services/storage';
import { useTheme } from '../theme/ThemeContext';

type Props = {
  file: StoredFile;
  onCancel: () => void;
  /** Does the rename; throw with a user-facing message to keep the dialog open. */
  onSave: (newStem: string) => Promise<void> | void;
};

/** App-styled "Rename file" prompt. The extension is shown but can't be changed. */
export function RenameDialog({ file, onCancel, onSave }: Props) {
  const { colors } = useTheme();
  const lower = getExtension(file.name);
  const ext = lower ? file.name.slice(-lower.length) : '';
  const [value, setValue] = useState(() => baseName(file.name));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await onSave(value);
    } catch (e) {
      setError(errorMessage(e));
      setSaving(false);
    }
  };

  const unchanged = value.trim() === baseName(file.name);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel="Close" />
        <View style={styles.center} pointerEvents="box-none">
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.text }]}>Rename file</Text>
            <View
              style={[
                styles.inputRow,
                { backgroundColor: colors.surfaceAlt, borderColor: error ? colors.danger : colors.border },
              ]}
            >
              <TextInput
                value={value}
                onChangeText={(v) => {
                  setValue(v);
                  setError(null);
                }}
                autoFocus
                selectTextOnFocus
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={150}
                returnKeyType="done"
                onSubmitEditing={save}
                editable={!saving}
                placeholder="File name"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.text }]}
                accessibilityLabel="New file name"
              />
              {ext ? <Text style={[styles.ext, { color: colors.textMuted }]}>.{ext}</Text> : null}
            </View>
            {error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null}
            <View style={styles.buttons}>
              <Pressable onPress={onCancel} style={styles.button} accessibilityRole="button" hitSlop={6}>
                <Text style={[styles.buttonText, { color: colors.textMuted }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={save}
                disabled={saving || unchanged || !value.trim()}
                accessibilityRole="button"
                style={[
                  styles.button,
                  styles.primary,
                  { backgroundColor: colors.primary, opacity: saving || unchanged || !value.trim() ? 0.45 : 1 },
                ]}
              >
                <Text style={[styles.buttonText, { color: colors.primaryText }]}>Rename</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.45)' },
  center: { flex: 1, justifyContent: 'center', padding: 24 },
  card: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: 20, gap: 14 },
  title: { fontSize: 18, fontWeight: '800' },
  inputRow: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
  input: { flex: 1, fontSize: 15, paddingVertical: 12 },
  ext: { fontSize: 15, fontWeight: '600', marginLeft: 4 },
  error: { fontSize: 13, marginTop: -4 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  button: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  primary: { minWidth: 96, alignItems: 'center' },
  buttonText: { fontSize: 15, fontWeight: '700' },
});
