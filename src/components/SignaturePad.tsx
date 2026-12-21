import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState, type Dispatch, type SetStateAction } from 'react';
import {
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Stroke } from '../services/toolRunner';
import { useTheme } from '../theme/ThemeContext';

type Props = {
  strokes: Stroke[];
  /** Must be a stable state setter (the pad's gesture handlers are created once). */
  setStrokes: Dispatch<SetStateAction<Stroke[]>>;
  /** Stable setter; true while a finger is down, so the parent can pause scrolling. */
  setDrawing: Dispatch<SetStateAction<boolean>>;
  ink: string;
  disabled?: boolean;
};

const MIN_STEP = 1.5;

function toPath(stroke: Stroke): string {
  if (stroke.length === 0) return '';
  const [first, ...rest] = stroke;
  // A single tap is drawn as a dot (a tiny segment with round caps).
  if (rest.length === 0) return `M${first[0]} ${first[1]} l0.1 0`;
  return `M${first[0]} ${first[1]}` + rest.map(([x, y]) => ` L${x} ${y}`).join('');
}

/** Finger-drawn signature on a white "paper" pad. */
export function SignaturePad({ strokes, setStrokes, setDrawing, ink, disabled }: Props) {
  const { colors } = useTheme();
  // Gesture handlers are created once; the pad size lives in their closure.
  const [pad] = useState(() => {
    const size = { width: 0, height: 0 };
    const onLayout = (e: LayoutChangeEvent) => {
      size.width = e.nativeEvent.layout.width;
      size.height = e.nativeEvent.layout.height;
    };
    const point = (e: GestureResponderEvent): [number, number] => {
      const { width, height } = size;
      const x = Math.min(Math.max(e.nativeEvent.locationX, 0), width || Infinity);
      const y = Math.min(Math.max(e.nativeEvent.locationY, 0), height || Infinity);
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    };
    const end = () => setDrawing(false);
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        setDrawing(true);
        const p = point(e);
        setStrokes((prev) => [...prev, [p]]);
      },
      onPanResponderMove: (e) => {
        const p = point(e);
        setStrokes((prev) => {
          const last = prev[prev.length - 1];
          if (!last) return [[p]];
          const tail = last[last.length - 1];
          if (tail && Math.hypot(p[0] - tail[0], p[1] - tail[1]) < MIN_STEP) return prev;
          return [...prev.slice(0, -1), [...last, p]];
        });
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
    return { responder, onLayout };
  });

  const empty = !strokes.some((s) => s.length > 0);

  return (
    <View style={styles.wrap}>
      <View
        style={[styles.pad, { borderColor: empty ? colors.border : colors.primary }]}
        onLayout={pad.onLayout}
        pointerEvents={disabled ? 'none' : 'auto'}
        accessibilityLabel="Signature pad. Draw your signature with your finger."
        {...pad.responder.panHandlers}
      >
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
          {strokes.map((stroke, i) => (
            <Path
              key={i}
              d={toPath(stroke)}
              stroke={ink}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ))}
        </Svg>
        <View style={styles.baseline} pointerEvents="none" />
        {empty ? (
          <Text style={styles.placeholder} pointerEvents="none">
            Sign here with your finger
          </Text>
        ) : null}
      </View>
      <View style={styles.tools}>
        <Pressable
          onPress={() => setStrokes((prev) => prev.slice(0, -1))}
          disabled={empty || disabled}
          hitSlop={6}
          style={[styles.toolButton, { opacity: empty ? 0.4 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel="Undo last stroke"
        >
          <MaterialCommunityIcons name="undo-variant" size={18} color={colors.text} />
          <Text style={[styles.toolText, { color: colors.text }]}>Undo</Text>
        </Pressable>
        <Pressable
          onPress={() => setStrokes([])}
          disabled={empty || disabled}
          hitSlop={6}
          style={[styles.toolButton, { opacity: empty ? 0.4 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel="Clear signature"
        >
          <MaterialCommunityIcons name="eraser" size={18} color={colors.danger} />
          <Text style={[styles.toolText, { color: colors.danger }]}>Clear</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  pad: {
    height: 180,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  baseline: {
    position: 'absolute',
    left: 24,
    right: 24,
    bottom: 44,
    height: 1,
    backgroundColor: '#CED4DA',
  },
  placeholder: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 18,
    textAlign: 'center',
    fontSize: 12,
    color: '#ADB5BD',
  },
  tools: { flexDirection: 'row', justifyContent: 'flex-end', gap: 18 },
  toolButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  toolText: { fontSize: 13, fontWeight: '700' },
});
