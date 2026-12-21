import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View, type ColorValue } from 'react-native';

import { useTheme } from '../../theme/ThemeContext';

type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

function ThemeToggle() {
  const { colors, mode, toggle } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel="Dark mode"
      accessibilityState={{ checked: mode === 'dark' }}
      onPress={toggle}
      hitSlop={10}
      style={[styles.toggle, { backgroundColor: colors.surfaceAlt }]}
    >
      <MaterialCommunityIcons name={mode === 'dark' ? 'weather-sunny' : 'weather-night'} size={20} color={colors.text} />
    </Pressable>
  );
}

function Wordmark() {
  const { colors } = useTheme();
  return (
    <View style={styles.wordmark} accessibilityRole="header" accessibilityLabel="PolyFile">
      <View style={[styles.logo, { backgroundColor: colors.primary }]}>
        <MaterialCommunityIcons name="file-swap-outline" size={18} color={colors.primaryText} />
      </View>
      <Text style={[styles.wordmarkText, { color: colors.text }]}>
        Poly<Text style={{ color: colors.primary }}>File</Text>
      </Text>
    </View>
  );
}

function tabIcon(active: IconName, inactive: IconName) {
  function TabIcon({ color, focused, size }: { color: ColorValue; focused: boolean; size: number }) {
    return <MaterialCommunityIcons name={focused ? active : inactive} size={size} color={typeof color === 'number' ? undefined : (color ?? undefined)} />;
  }
  return TabIcon;
}

export default function TabsLayout() {
  const { colors } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '800', fontSize: 20 },
        headerShadowVisible: false,
        headerTitleAlign: 'left',
        headerRight: () => <ThemeToggle />,
        headerRightContainerStyle: { paddingRight: 16 },
        sceneStyle: { backgroundColor: colors.background },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          headerTitle: () => <Wordmark />,
          tabBarIcon: tabIcon('home', 'home-outline'),
        }}
      />
      <Tabs.Screen name="tools" options={{ title: 'Tools', tabBarIcon: tabIcon('toolbox', 'toolbox-outline') }} />
      <Tabs.Screen name="files" options={{ title: 'Files', tabBarIcon: tabIcon('folder', 'folder-outline') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: tabIcon('cog', 'cog-outline') }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  toggle: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logo: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  wordmarkText: { fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
});
