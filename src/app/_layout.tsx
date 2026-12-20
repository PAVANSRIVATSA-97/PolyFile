import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ensureFolders } from '../services/storage';
import { ThemeProvider, useTheme } from '../theme/ThemeContext';

function RootStack() {
  const { colors, mode } = useTheme();

  useEffect(() => {
    try {
      ensureFolders();
    } catch (error) {
      console.warn('Could not create storage folders', error);
    }
  }, []);

  return (
    <>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'PolyFile' }} />
        <Stack.Screen name="folder/[kind]" options={{ title: '' }} />
        <Stack.Screen name="camera" options={{ title: 'Camera', presentation: 'fullScreenModal', headerShown: false }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <RootStack />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
