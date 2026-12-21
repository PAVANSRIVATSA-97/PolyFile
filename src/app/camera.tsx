import { MaterialCommunityIcons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import { router, useNavigation } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { showError } from '../services/dialog';
import { exitToTab } from '../services/navigation';
import { importCapturedPhoto } from '../services/pickers';
import { useTheme } from '../theme/ThemeContext';

export default function CameraScreen() {
  const { colors } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [capturing, setCapturing] = useState(false);
  const cameraRef = useRef<CameraView>(null);
  const navigation = useNavigation();

  if (!permission) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!permission.granted) {
    const blocked = !permission.canAskAgain;
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: colors.background }]}>
        <MaterialCommunityIcons name="camera-off-outline" size={56} color={colors.textMuted} />
        <Text style={[styles.title, { color: colors.text }]}>Camera access needed</Text>
        <Text style={[styles.body, { color: colors.textMuted }]}>
          {blocked
            ? 'Camera permission was denied. Enable it in Settings to capture photos for conversion.'
            : 'PolyFile uses the camera to capture photos you want to convert.'}
        </Text>
        <Pressable
          onPress={() => (blocked ? Linking.openSettings() : requestPermission())}
          style={[styles.primary, { backgroundColor: colors.primary }]}
        >
          <Text style={{ color: colors.primaryText, fontWeight: '700' }}>
            {blocked ? 'Open Settings' : 'Allow Camera'}
          </Text>
        </Pressable>
        <Pressable onPress={() => router.back()} style={styles.secondary}>
          <Text style={{ color: colors.textMuted, fontWeight: '600' }}>Not now</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const capture = async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 1 });
      if (!photo?.uri) throw new Error('No photo was captured.');
      const stored = await importCapturedPhoto(photo.uri);
      exitToTab(navigation, 'files', {
        segment: 'requested',
        pending: JSON.stringify([stored.name]),
        at: String(Date.now()),
      });
    } catch (error) {
      showError('Capture failed', error);
      setCapturing(false);
    }
  };

  return (
    <View style={styles.flex}>
      <CameraView ref={cameraRef} style={styles.flex} facing={facing} />
      <SafeAreaView style={styles.overlay} pointerEvents="box-none">
        <Pressable accessibilityLabel="Close camera" onPress={() => router.back()} style={styles.iconButton}>
          <MaterialCommunityIcons name="close" size={28} color="#fff" />
        </Pressable>
        <View style={styles.controls}>
          <View style={styles.iconButton} />
          <Pressable
            accessibilityLabel="Take photo"
            onPress={capture}
            disabled={capturing}
            style={[styles.shutter, { opacity: capturing ? 0.5 : 1 }]}
          >
            {capturing ? <ActivityIndicator color="#000" /> : null}
          </Pressable>
          <Pressable
            accessibilityLabel="Flip camera"
            onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}
            style={styles.iconButton}
          >
            <MaterialCommunityIcons name="camera-flip-outline" size={28} color="#fff" />
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  title: { fontSize: 20, fontWeight: '700', marginTop: 8 },
  body: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  primary: { marginTop: 12, paddingHorizontal: 24, paddingVertical: 14, borderRadius: 14 },
  secondary: { padding: 12 },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'space-between', padding: 20 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 12 },
  iconButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#fff',
    borderWidth: 5,
    borderColor: 'rgba(255,255,255,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
