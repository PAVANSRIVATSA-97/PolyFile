import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { ToolGrid } from '../../components/ToolCard';
import { CATEGORIES, toolsInCategory } from '../../constants/tools';
import { useTheme } from '../../theme/ThemeContext';

export default function ToolsScreen() {
  const { colors } = useTheme();
  return (
    <ScrollView contentContainerStyle={styles.container}>
      {CATEGORIES.map((cat) => (
        <View key={cat.key} style={styles.section}>
          <Text style={[styles.title, { color: colors.text }]}>{cat.title}</Text>
          <Text style={[styles.subtitle, { color: colors.textMuted }]}>{cat.subtitle}</Text>
          <ToolGrid tools={toolsInCategory(cat.key)} />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 32 },
  section: { marginBottom: 28 },
  title: { fontSize: 18, fontWeight: '800' },
  subtitle: { fontSize: 13, marginTop: 2, marginBottom: 12 },
});
