import { StyleSheet, Text } from 'react-native';

import { formatBytes } from '../services/storage';
import { useTheme } from '../theme/ThemeContext';

/** "2.4 MB → 680 KB  −72%" */
export function SizeDelta({ before, after, size = 12 }: { before: number; after: number; size?: number }) {
  const { colors } = useTheme();
  const change = before > 0 ? Math.round(((after - before) / before) * 100) : null;
  const smaller = change !== null && change < 0;
  return (
    <Text style={[styles.text, { color: colors.textMuted, fontSize: size }]}>
      {formatBytes(before)} → <Text style={{ color: colors.text, fontWeight: '700' }}>{formatBytes(after)}</Text>
      {change !== null && change !== 0 ? (
        <Text style={{ color: smaller ? colors.success : colors.textMuted, fontWeight: '700' }}>
          {'  '}
          {smaller ? '−' : '+'}
          {Math.abs(change)}%
        </Text>
      ) : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: { flexShrink: 1 },
});
