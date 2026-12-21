import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '../theme/ThemeContext';

export function SearchBar({
  value,
  onChangeText,
  placeholder,
  large,
  style,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  large?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.search,
        large && styles.searchLarge,
        { backgroundColor: colors.surface, borderColor: value ? colors.primary : colors.border },
        style,
      ]}
    >
      <MaterialCommunityIcons name="magnify" size={large ? 22 : 20} color={value ? colors.primary : colors.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        style={[styles.searchInput, large && styles.searchInputLarge, { color: colors.text }]}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        accessibilityLabel={placeholder}
      />
      {value ? (
        <Pressable onPress={() => onChangeText('')} hitSlop={10} accessibilityLabel="Clear search">
          <MaterialCommunityIcons name="close-circle" size={20} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Chip({
  label,
  active,
  onPress,
  hint,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  hint?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[
        styles.chip,
        {
          backgroundColor: active ? colors.primary : colors.surface,
          borderColor: active ? colors.primary : colors.border,
        },
      ]}
    >
      <Text style={[styles.chipText, { color: active ? colors.primaryText : colors.text }]}>{label}</Text>
      {hint ? (
        <Text style={[styles.chipHint, { color: active ? colors.primaryText : colors.textMuted }]}>{hint}</Text>
      ) : null}
    </Pressable>
  );
}

/** Horizontally scrollable chip row. */
export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chipRow}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
}: {
  segments: { key: T; label: string; detail?: string }[];
  value: T;
  onChange: (key: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: colors.surfaceAlt }]}>
      {segments.map((s) => {
        const active = s.key === value;
        return (
          <Pressable
            key={s.key}
            onPress={() => onChange(s.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.segment, active && [styles.segmentActive, { backgroundColor: colors.surface }]]}
          >
            <Text style={[styles.segmentLabel, { color: active ? colors.text : colors.textMuted }]}>{s.label}</Text>
            {s.detail ? (
              <Text style={[styles.segmentDetail, { color: active ? colors.primary : colors.textMuted }]}>{s.detail}</Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.section, { color: colors.textMuted }]}>{title.toUpperCase()}</Text>
      {right}
    </View>
  );
}

export function Badge({ label, tone = 'primary' }: { label: string; tone?: 'primary' | 'muted' }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.badge, { backgroundColor: tone === 'primary' ? colors.primary : colors.surfaceAlt }]}>
      <Text style={[styles.badgeText, { color: tone === 'primary' ? colors.primaryText : colors.text }]}>{label}</Text>
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  icon,
  busy,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: ComponentProps<typeof MaterialCommunityIcons>['name'];
  busy?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      style={({ pressed }) => [
        styles.primary,
        { backgroundColor: colors.primary, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
      ]}
    >
      {icon ? <MaterialCommunityIcons name={icon} size={20} color={colors.primaryText} /> : null}
      <Text style={[styles.primaryText, { color: colors.primaryText }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    height: 46,
  },
  searchLarge: { height: 54, borderRadius: 16, paddingHorizontal: 16 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 0 },
  searchInputLarge: { fontSize: 16 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, alignItems: 'center' },
  chipText: { fontSize: 13, fontWeight: '700' },
  chipHint: { fontSize: 10, marginTop: 1 },
  chipRow: { gap: 8, paddingRight: 16 },
  segmented: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 10 },
  segmentActive: {
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentLabel: { fontSize: 14, fontWeight: '700' },
  segmentDetail: { fontSize: 11, marginTop: 1, fontWeight: '600' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 26, marginBottom: 12 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  badge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  primary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 16,
  },
  primaryText: { fontSize: 16, fontWeight: '700' },
});
