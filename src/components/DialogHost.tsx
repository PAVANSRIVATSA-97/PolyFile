import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  registerDialogHost,
  type DialogAction,
  type DialogOptions,
  type DialogTone,
  type ToastOptions,
} from '../services/dialog';
import { useTheme, type Palette } from '../theme/ThemeContext';

type Pending = { options: DialogOptions; onDone: () => void };

const TONE_ICON: Record<DialogTone, 'check-circle' | 'alert-circle' | 'alert' | 'information'> = {
  success: 'check-circle',
  error: 'alert-circle',
  warning: 'alert',
  info: 'information',
};

function toneColor(tone: DialogTone, colors: Palette): string {
  switch (tone) {
    case 'success':
      return colors.success;
    case 'error':
      return colors.danger;
    case 'warning':
      return colors.warning;
    default:
      return colors.primary;
  }
}

/** Mount once near the root. Renders themed dialogs and toasts. */
export function DialogHost() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [queue, setQueue] = useState<Pending[]>([]);
  const [toastState, setToastState] = useState<ToastOptions | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    registerDialogHost({
      show: (options, onDone) => setQueue((q) => [...q, { options, onDone }]),
      toast: (options) => {
        if (toastTimer.current) clearTimeout(toastTimer.current);
        setToastState(options);
        Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
        toastTimer.current = setTimeout(() => {
          Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(() =>
            setToastState(null),
          );
        }, 2400);
      },
    });
    return () => {
      registerDialogHost(null);
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [opacity]);

  const current = queue[0];
  const tone = current?.options.tone ?? 'info';
  const accent = toneColor(tone, colors);
  const actions: DialogAction[] = current?.options.actions?.length
    ? current.options.actions
    : [{ label: 'OK', style: 'primary' }];

  const dismiss = (action?: DialogAction) => {
    if (!current) return;
    setQueue((q) => q.slice(1));
    action?.onPress?.();
    current.onDone();
  };

  const stacked = actions.length > 2;

  return (
    <>
      <Modal
        visible={!!current}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => dismiss(actions.find((a) => a.style === 'cancel'))}
      >
        <View style={styles.backdrop}>
          <View
            accessibilityRole="alert"
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <View style={[styles.iconWrap, { backgroundColor: `${accent}22` }]}>
              <MaterialCommunityIcons name={TONE_ICON[tone]} size={28} color={accent} />
            </View>
            <Text style={[styles.title, { color: colors.text }]}>{current?.options.title}</Text>
            {current?.options.message ? (
              <Text style={[styles.message, { color: colors.textMuted }]}>{current.options.message}</Text>
            ) : null}
            <View style={[styles.actions, stacked && styles.actionsStacked]}>
              {actions.map((action) => {
                const filled = action.style === 'primary' || action.style === 'destructive';
                const bg =
                  action.style === 'primary'
                    ? colors.primary
                    : action.style === 'destructive'
                      ? colors.danger
                      : colors.surfaceAlt;
                const fg = filled ? colors.primaryText : colors.text;
                return (
                  <Pressable
                    key={action.label}
                    accessibilityRole="button"
                    onPress={() => dismiss(action)}
                    style={({ pressed }) => [
                      styles.button,
                      !stacked && styles.buttonRow,
                      { backgroundColor: bg, opacity: pressed ? 0.8 : 1 },
                    ]}
                  >
                    <Text style={[styles.buttonText, { color: fg }]}>{action.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>

      {toastState ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.toast,
            {
              bottom: insets.bottom + 72,
              opacity,
              backgroundColor: colors.text,
              transform: [{ translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
            },
          ]}
        >
          <MaterialCommunityIcons
            name={TONE_ICON[toastState.tone ?? 'success']}
            size={18}
            color={toneColor(toastState.tone ?? 'success', colors)}
          />
          <Text style={[styles.toastText, { color: colors.background }]} numberOfLines={2}>
            {toastState.message}
          </Text>
        </Animated.View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 28 },
  card: { borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, padding: 22, alignItems: 'center' },
  iconWrap: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  title: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  message: { fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 20, alignSelf: 'stretch' },
  actionsStacked: { flexDirection: 'column-reverse' },
  button: { paddingVertical: 13, borderRadius: 14, alignItems: 'center' },
  buttonRow: { flex: 1 },
  buttonText: { fontSize: 15, fontWeight: '700' },
  toast: {
    position: 'absolute',
    left: 24,
    right: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
  },
  toastText: { flex: 1, fontSize: 14, fontWeight: '600' },
});
