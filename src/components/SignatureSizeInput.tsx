import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type LayoutChangeEvent } from 'react-native';

import { SIGNATURE_FONT } from '../constants/signature';
import { SIGN_WIDTH_MAX, SIGN_WIDTH_MIN } from '../services/toolRunner';
import { useTheme } from '../theme/ThemeContext';

type Props = {
  /** Width in px (PDF points). */
  width: number;
  /** Signature width / height; null while unknown (typed text not measured yet). */
  aspect: number | null;
  /** Largest width that fits, in px (defaults to the server limit). */
  max?: number;
  disabled?: boolean;
  /** Shown instead of the numbers, e.g. when signatures have different sizes. */
  placeholder?: string;
  onChange: (width: number) => void;
};

const STEP = 10;
const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

/**
 * Width x height in px. The two stay in the signature's proportions: typing
 * either one updates the other. Values apply as you type (when in range) and
 * are clamped when you leave the field.
 */
export function SignatureSizeInput({ width, aspect, max = SIGN_WIDTH_MAX, disabled, placeholder, onChange }: Props) {
  const { colors } = useTheme();
  const [draft, setDraft] = useState<{ field: 'w' | 'h'; text: string } | null>(null);
  const hi = Math.max(SIGN_WIDTH_MIN, max);

  const typed = draft ? parseFloat(draft.text.replace(',', '.')) : NaN;
  const draftWidth =
    draft && Number.isFinite(typed) && typed > 0 ? (draft.field === 'w' ? typed : aspect ? typed * aspect : NaN) : NaN;
  const shown = draft ? draftWidth : width;
  const blank = !!placeholder && !draft;

  const wText = draft?.field === 'w' ? draft.text : blank || !Number.isFinite(shown) ? '' : String(Math.round(shown));
  const hText =
    draft?.field === 'h' ? draft.text : blank || !aspect || !Number.isFinite(shown) ? '' : String(Math.round(shown / aspect));

  const edit = (field: 'w' | 'h', text: string) => {
    const clean = text.replace(/[^0-9.,]/g, '');
    setDraft({ field, text: clean });
    const n = parseFloat(clean.replace(',', '.'));
    const next = field === 'w' ? n : aspect ? n * aspect : NaN;
    if (Number.isFinite(next) && next >= SIGN_WIDTH_MIN && next <= hi) onChange(next);
  };

  const commit = () => {
    if (draft && Number.isFinite(draftWidth)) onChange(clamp(draftWidth, SIGN_WIDTH_MIN, hi));
    setDraft(null);
  };

  const step = (delta: number) => {
    setDraft(null);
    onChange(clamp(Math.round(width + delta), SIGN_WIDTH_MIN, hi));
  };

  const field = (key: 'w' | 'h', label: string, value: string) => (
    <View style={[styles.field, { backgroundColor: colors.surfaceAlt, borderColor: draft?.field === key ? colors.primary : colors.border }]}>
      <Text style={[styles.fieldLabel, { color: colors.textMuted }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={(t) => edit(key, t)}
        onBlur={commit}
        onSubmitEditing={commit}
        placeholder={placeholder ?? (key === 'h' && !aspect ? '—' : '')}
        placeholderTextColor={colors.textMuted}
        keyboardType="decimal-pad"
        returnKeyType="done"
        maxLength={6}
        editable={!disabled && (key === 'w' || !!aspect)}
        selectTextOnFocus
        accessibilityLabel={key === 'w' ? 'Signature width in px' : 'Signature height in px'}
        style={[styles.input, { color: colors.text }]}
      />
      <Text style={[styles.unit, { color: colors.textMuted }]}>px</Text>
    </View>
  );

  const stepper = (icon: 'minus' | 'plus', delta: number, label: string) => (
    <Pressable
      onPress={() => step(delta)}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.stepper,
        { borderColor: colors.border, backgroundColor: colors.surfaceAlt, opacity: disabled ? 0.4 : pressed ? 0.6 : 1 },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={18} color={colors.text} />
    </Pressable>
  );

  return (
    <View style={styles.row}>
      {field('w', 'W', wText)}
      <Text style={[styles.times, { color: colors.textMuted }]}>×</Text>
      {field('h', 'H', hText)}
      {stepper('minus', -STEP, `Make ${STEP} px narrower`)}
      {stepper('plus', STEP, `Make ${STEP} px wider`)}
    </View>
  );
}

const MEASURE_FONT = 48;

/** Measures a typed signature off-screen and reports its width / height. */
export function TypedAspectProbe({ text, onAspect }: { text: string; onAspect: (aspect: number) => void }) {
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) onAspect(width / height);
  };
  if (!text) return null;
  return (
    <View style={styles.probeHost} pointerEvents="none">
      <Text style={styles.probe} onLayout={onLayout}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    minHeight: 44,
  },
  fieldLabel: { fontSize: 12, fontWeight: '800', marginRight: 6 },
  input: { flex: 1, fontSize: 15, fontWeight: '600', paddingVertical: 8 },
  unit: { fontSize: 12, fontWeight: '600' },
  times: { fontSize: 16, fontWeight: '700' },
  stepper: { width: 40, height: 44, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  probeHost: { position: 'absolute', left: -10000, top: 0, width: 8000, alignItems: 'flex-start', opacity: 0 },
  probe: { fontFamily: SIGNATURE_FONT, fontStyle: 'italic', fontSize: MEASURE_FONT },
});
