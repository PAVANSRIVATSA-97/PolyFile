import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { getTargets, type ConversionTarget } from '../services/formats';
import type { StoredFile } from '../services/storage';
import { useTheme } from '../theme/ThemeContext';

const QUALITY_STEPS = [1, 0.9, 0.75, 0.5, 0.25];

type Props = {
  file: StoredFile | null;
  onClose: () => void;
  onConfirm: (target: ConversionTarget, quality: number) => void;
};

export function ConvertSheet({ file, onClose, onConfirm }: Props) {
  const { colors } = useTheme();
  const targets = useMemo(() => (file ? getTargets(file.format) : []), [file]);
  const [target, setTarget] = useState<ConversionTarget | null>(null);
  const [quality, setQuality] = useState(0.9);

  useEffect(() => {
    setTarget(targets[0] ?? null);
    setQuality(0.9);
  }, [targets]);

  return (
    <Modal visible={file !== null} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={[styles.handle, { backgroundColor: colors.border }]} />
        <Text style={[styles.title, { color: colors.text }]}>Convert</Text>
        <Text numberOfLines={1} style={[styles.subtitle, { color: colors.textMuted }]}>
          {file?.name}
        </Text>

        <Text style={[styles.section, { color: colors.textMuted }]}>TARGET FORMAT</Text>
        <View style={styles.chips}>
          {targets.map((t) => {
            const active = target?.format === t.format;
            return (
              <Pressable
                key={t.format}
                onPress={() => setTarget(t)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primary : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: active ? colors.primaryText : colors.text }]}>
                  {t.format.toUpperCase()}
                </Text>
                <Text style={[styles.chipHint, { color: active ? colors.primaryText : colors.textMuted }]}>
                  {t.engine === 'local' ? 'on-device' : 'server'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {target?.supportsQuality ? (
          <>
            <Text style={[styles.section, { color: colors.textMuted }]}>QUALITY</Text>
            <View style={styles.chips}>
              {QUALITY_STEPS.map((q) => {
                const active = quality === q;
                return (
                  <Pressable
                    key={q}
                    onPress={() => setQuality(q)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.chipText, { color: active ? colors.primaryText : colors.text }]}>
                      {Math.round(q * 100)}%
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        <View style={styles.footer}>
          <Pressable onPress={onClose} style={[styles.button, { backgroundColor: colors.surfaceAlt }]}>
            <Text style={[styles.buttonText, { color: colors.text }]}>Cancel</Text>
          </Pressable>
          <Pressable
            disabled={!target}
            onPress={() => target && onConfirm(target, quality)}
            style={[styles.button, { backgroundColor: colors.primary, opacity: target ? 1 : 0.5 }]}
          >
            <Text style={[styles.buttonText, { color: colors.primaryText }]}>Convert</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    paddingBottom: 36,
    gap: 8,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 8 },
  title: { fontSize: 20, fontWeight: '700' },
  subtitle: { fontSize: 13, marginBottom: 8 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1, marginTop: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, alignItems: 'center' },
  chipText: { fontSize: 14, fontWeight: '700' },
  chipHint: { fontSize: 10, marginTop: 2 },
  footer: { flexDirection: 'row', gap: 12, marginTop: 20 },
  button: { flex: 1, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  buttonText: { fontSize: 15, fontWeight: '700' },
});
