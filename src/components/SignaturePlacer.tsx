import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { placedBox, SIGNATURE_FONT, strokesExtent, type PlacedBox } from '../constants/signature';
import { fetchPagePreview, type PagePreview } from '../services/apiConverter';
import { errorMessage, toast } from '../services/dialog';
import type { StoredFile } from '../services/storage';
import { MAX_SIGN_PLACEMENTS, SIGN_WIDTH_MIN, type SignPlacement, type SignSpot, type Stroke } from '../services/toolRunner';
import { useTheme } from '../theme/ThemeContext';
import { SignatureSizeInput } from './SignatureSizeInput';

type Props = {
  file: StoredFile;
  /** Page to open first: a page number, "first", "last" or "all" (= first). */
  startPage: string;
  mode: 'draw' | 'type';
  strokes: Stroke[];
  text: string;
  ink: string;
  /** Signatures placed earlier (kept when the placer is reopened). */
  initial: SignPlacement[];
  /** Spot and width (px) for a new signature. */
  defaultSpot: SignSpot;
  defaultWidth: number;
  onCancel: () => void;
  onDone: (placements: SignPlacement[]) => void;
};

type Item = SignPlacement & { id: string };
type Hit = { id: string; box: PlacedBox };

const MEASURE_FONT = 48;
const PAGE_PADDING = 18;
const HANDLE = 28;
/** Touches this close to the handle's centre resize instead of move. */
const HANDLE_REACH = 26;

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);
let nextId = 0;
const newId = () => `s${(nextId += 1)}`;

function toPath(stroke: Stroke): string {
  if (stroke.length === 0) return '';
  const [first, ...rest] = stroke;
  if (rest.length === 0) return `M${first[0]} ${first[1]} l0.1 0`;
  return `M${first[0]} ${first[1]}` + rest.map(([x, y]) => ` L${x} ${y}`).join('');
}

function handleSpot(box: PlacedBox, pageW: number, pageH: number) {
  return {
    left: clamp(box.left + box.width - HANDLE / 2, 0, pageW - HANDLE),
    top: clamp(box.top + box.height - HANDLE / 2, 0, pageH - HANDLE),
  };
}

function ActionButton({
  icon,
  label,
  onPress,
  disabled,
  color,
}: {
  icon: ComponentProps<typeof MaterialCommunityIcons>['name'];
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [
        styles.action,
        { borderColor: colors.border, backgroundColor: colors.surfaceAlt, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={18} color={color} />
      <Text style={[styles.actionText, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * Full-screen page view for placing signatures by hand: any number, on any
 * pages. Tap a signature to select it, drag to move, drag the corner handle to
 * resize. Pages are rendered by the server, so they match the PDF exactly.
 */
export function SignaturePlacer({
  file,
  startPage,
  mode,
  strokes,
  text,
  ink,
  initial,
  defaultSpot,
  defaultWidth,
  onCancel,
  onDone,
}: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const [spec, setSpec] = useState(() =>
    initial.length > 0 ? String(initial[0].page) : startPage === 'all' ? 'first' : startPage,
  );
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; preview?: PagePreview; error?: string } | null>(null);
  const [area, setArea] = useState<{ width: number; height: number } | null>(null);
  // Signatures and the selection change together, so they share one state.
  const [doc, setDoc] = useState<{ items: Item[]; selected: string | null }>(() => ({
    items: initial.map((p) => ({ ...p, id: newId() })),
    selected: null,
  }));
  const { items, selected } = doc;
  const [defaults] = useState(() => ({ spot: defaultSpot, width: defaultWidth }));
  const [typed, setTyped] = useState<{ width: number; height: number } | null>(null);
  const [active, setActive] = useState(false);

  const extent = useMemo(() => strokesExtent(strokes), [strokes]);

  // One responder on the page handles every signature: it hit-tests the touch
  // to pick move / resize / deselect. Handlers are created once; the latest
  // layout reaches them through `sync`.
  const [gestures] = useState(() => {
    // pageW/pageH: the page on screen; ptW: the same page's width in PDF points (= px).
    const geo = { pageW: 0, pageH: 0, ptW: 0, aspect: mode === 'draw' ? extent.spanX / extent.spanY : 4 };
    let hits: Hit[] = [];
    let selectedId: string | null = null;
    let target: { id: string; kind: 'move' | 'resize' } | null = null;
    const track = { dx: 0, dy: 0 };

    const update = (id: string, change: (item: Item) => Item) =>
      setDoc((prev) => ({ ...prev, items: prev.items.map((item) => (item.id === id ? change(item) : item)) }));

    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        Keyboard.dismiss();
        track.dx = 0;
        track.dy = 0;
        target = null;
        const { locationX: x, locationY: y } = e.nativeEvent;
        const current = hits.find((h) => h.id === selectedId);
        if (current) {
          const handle = handleSpot(current.box, geo.pageW, geo.pageH);
          const hx = handle.left + HANDLE / 2;
          const hy = handle.top + HANDLE / 2;
          if (Math.hypot(x - hx, y - hy) <= HANDLE_REACH) target = { id: current.id, kind: 'resize' };
        }
        if (!target) {
          const inside = (h: Hit) =>
            x >= h.box.left - 6 && x <= h.box.left + h.box.width + 6 && y >= h.box.top - 6 && y <= h.box.top + h.box.height + 6;
          // The selected signature wins, then the one drawn on top (last).
          const hit = (current && inside(current) ? current : null) ?? [...hits].reverse().find(inside);
          if (hit) target = { id: hit.id, kind: 'move' };
        }
        const picked = target ? target.id : null;
        setDoc((prev) => (prev.selected === picked ? prev : { ...prev, selected: picked }));
        setActive(!!target);
      },
      onPanResponderMove: (_, g) => {
        const d = { x: g.dx - track.dx, y: g.dy - track.dy };
        track.dx = g.dx;
        track.dy = g.dy;
        const { pageW: W, pageH: H, ptW, aspect: a } = geo;
        if (!target || !W || !H || !ptW) return;
        const ptPerPx = ptW / W;
        if (target.kind === 'move') {
          update(target.id, (item) => {
            const box = placedBox(item, item.width / ptW, a, W, H);
            const left = clamp(box.left + d.x, 0, W - box.width);
            const top = clamp(box.top + d.y, 0, H - box.height);
            return { ...item, x: (left + box.width / 2) / W, y: (top + box.height / 2) / H };
          });
        } else {
          // Corner drag: the top-left stays put and the signature keeps its proportions.
          update(target.id, (item) => {
            const box = placedBox(item, item.width / ptW, a, W, H);
            const grow = (d.x + d.y / a) / (1 + 1 / (a * a));
            const maxW = Math.min(W - box.left, (H - box.top) * a, H * 0.9 * a);
            const width = clamp(box.width + grow, Math.min(SIGN_WIDTH_MIN / ptPerPx, maxW), maxW);
            return { ...item, width: width * ptPerPx, x: (box.left + width / 2) / W, y: (box.top + width / a / 2) / H };
          });
        }
      },
      onPanResponderRelease: () => setActive(false),
      onPanResponderTerminate: () => setActive(false),
    });

    return {
      responder,
      sync: (next: { hits: Hit[]; selected: string | null; ptW: number }) => {
        hits = next.hits;
        selectedId = next.selected;
        geo.ptW = next.ptW;
      },
      onPageLayout: (e: LayoutChangeEvent) => {
        geo.pageW = e.nativeEvent.layout.width;
        geo.pageH = e.nativeEvent.layout.height;
      },
      onMeasure: (e: LayoutChangeEvent) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0) {
          geo.aspect = width / height;
          setTyped({ width, height });
        }
      },
    };
  });

  const key = `${spec}#${attempt}`;
  useEffect(() => {
    let alive = true;
    fetchPagePreview(file, spec).then(
      (preview) => {
        if (!alive) return;
        setLoaded({ key, preview });
        // First open: start with one signature on this page, selected and ready to move.
        const id = newId();
        setDoc((prev) =>
          prev.items.length > 0
            ? prev
            : { items: [{ id, page: preview.page, ...defaults.spot, width: defaults.width }], selected: id },
        );
      },
      (error) => alive && setLoaded({ key, error: errorMessage(error) }),
    );
    return () => {
      alive = false;
    };
  }, [file, spec, key, defaults]);

  const current = loaded?.key === key ? loaded : null;
  const preview = current?.preview ?? null;
  const loading = !current;

  let page: { width: number; height: number } | null = null;
  if (preview && area) {
    const scale = Math.min(
      (area.width - PAGE_PADDING * 2) / preview.width,
      (area.height - PAGE_PADDING * 2) / preview.height,
    );
    if (scale > 0) page = { width: preview.width * scale, height: preview.height * scale };
  }

  const aspect = mode === 'draw' ? extent.spanX / extent.spanY : typed ? typed.width / typed.height : null;
  const onPage = preview ? items.filter((item) => item.page === preview.page) : [];
  const pageBox = page;
  const ptW = preview?.width ?? 0;
  const hits: Hit[] =
    pageBox && aspect && ptW
      ? onPage.map((item) => ({ id: item.id, box: placedBox(item, item.width / ptW, aspect, pageBox.width, pageBox.height) }))
      : [];
  const selectedItem = items.find((item) => item.id === selected) ?? null;
  const selectedHere = selectedItem && preview && selectedItem.page === preview.page ? selectedItem : null;
  // Widest the selected signature can be on this page (px), matching how the PDF shrinks it to fit.
  const fitWidth = preview && aspect ? Math.min(preview.width, preview.height * 0.9 * aspect) : undefined;

  // Hand the latest boxes to the gesture handlers after every render (cheap, and always current).
  useEffect(() => {
    gestures.sync({ hits, selected, ptW });
  });

  const flip = (delta: -1 | 1) => {
    if (!preview) return;
    const next = preview.page + delta;
    if (next >= 1 && next <= preview.pageCount) {
      setSpec(String(next));
      setDoc((prev) => ({ ...prev, selected: null }));
    }
  };

  const addHere = () => {
    if (!preview) return;
    if (items.length >= MAX_SIGN_PLACEMENTS) {
      toast(`You can place up to ${MAX_SIGN_PLACEMENTS} signatures at once`, 'warning');
      return;
    }
    // Stagger new signatures so they don't sit exactly on top of each other.
    const offset = (onPage.length % 5) * 0.04;
    const base = selectedHere ?? { ...defaults.spot, width: defaults.width };
    const id = newId();
    const added: Item = {
      id,
      page: preview.page,
      x: clamp(base.x - offset, 0, 1),
      y: clamp(base.y - offset - (selectedHere ? 0.08 : 0), 0, 1),
      width: base.width,
    };
    setDoc((prev) => ({ items: [...prev.items, added], selected: id }));
  };

  const copyToAll = () => {
    if (!preview || !selectedHere) return;
    const others: Item[] = [];
    for (let n = 1; n <= preview.pageCount; n += 1) {
      if (n === preview.page) continue;
      const exists = items.some(
        (item) => item.page === n && Math.abs(item.x - selectedHere.x) < 0.01 && Math.abs(item.y - selectedHere.y) < 0.01,
      );
      if (!exists) others.push({ ...selectedHere, id: newId(), page: n });
    }
    if (others.length === 0) {
      toast('Every page already has this signature here', 'info');
      return;
    }
    const room = MAX_SIGN_PLACEMENTS - items.length;
    if (room <= 0) {
      toast(`You can place up to ${MAX_SIGN_PLACEMENTS} signatures at once`, 'warning');
      return;
    }
    const added = others.slice(0, room);
    setDoc((prev) => ({ ...prev, items: [...prev.items, ...added] }));
    toast(
      added.length < others.length
        ? `Added to ${added.length} pages — that's the ${MAX_SIGN_PLACEMENTS}-signature limit`
        : `Added to ${added.length} more page${added.length === 1 ? '' : 's'}`,
    );
  };

  const removeSelected = () => {
    if (!selected) return;
    setDoc((prev) => ({ items: prev.items.filter((item) => item.id !== prev.selected), selected: null }));
  };

  const setWidth = (value: number) => {
    if (!selected) return;
    setDoc((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === prev.selected ? { ...item, width: value } : item)),
    }));
  };

  const done = () => {
    if (items.length === 0) return;
    // Pin centres to where the box actually is on pages we know the size of.
    const fixed = items.map(({ id, ...item }) => {
      const hit = hits.find((h) => h.id === id);
      if (!hit || !page) return item;
      return {
        ...item,
        x: (hit.box.left + hit.box.width / 2) / page.width,
        y: (hit.box.top + hit.box.height / 2) / page.height,
      };
    });
    onDone(fixed.sort((a, b) => a.page - b.page));
  };

  const pagesUsed = [...new Set(items.map((item) => item.page))].sort((a, b) => a - b);
  const summary =
    items.length === 0
      ? 'No signatures yet — tap “Add here”'
      : `${items.length} signature${items.length === 1 ? '' : 's'} on page${pagesUsed.length === 1 ? '' : 's'} ${pagesUsed.join(', ')}`;

  const ptPerPx = page && preview ? preview.width / page.width : 1;
  const renderSignature = (box: PlacedBox) => {
    if (mode === 'draw') {
      const inkPx = Math.max(1, Math.min(box.width, box.height) * ptPerPx * 0.022) / ptPerPx;
      return (
        <Svg width={box.width} height={box.height} viewBox={`${extent.minX} ${extent.minY} ${extent.spanX} ${extent.spanY}`}>
          {strokes.map((stroke, i) => (
            <Path
              key={i}
              d={toPath(stroke)}
              stroke={ink}
              strokeWidth={inkPx * (extent.spanX / box.width)}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ))}
        </Svg>
      );
    }
    if (!typed) return null;
    return (
      <Text numberOfLines={1} style={[styles.typed, { color: ink, fontSize: (MEASURE_FONT * box.width * 0.97) / typed.width }]}>
        {text}
      </Text>
    );
  };

  return (
    <Modal visible animationType="slide" onRequestClose={onCancel} statusBarTranslucent>
      <KeyboardAvoidingView
        style={[styles.screen, { backgroundColor: colors.background }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* Header */}
        <View
          style={[styles.header, { paddingTop: insets.top + 10, backgroundColor: colors.surface, borderBottomColor: colors.border }]}
        >
          <Pressable onPress={onCancel} hitSlop={10} accessibilityRole="button" style={styles.headerButton}>
            <Text style={[styles.headerAction, { color: colors.textMuted }]}>Cancel</Text>
          </Pressable>
          <Text style={[styles.title, { color: colors.text }]}>Place signatures</Text>
          <Pressable
            onPress={done}
            disabled={items.length === 0}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityState={{ disabled: items.length === 0 }}
            style={[
              styles.headerButton,
              styles.doneButton,
              { backgroundColor: colors.primary, opacity: items.length > 0 ? 1 : 0.4 },
            ]}
          >
            <Text style={[styles.headerAction, { color: colors.primaryText }]}>Done</Text>
          </Pressable>
        </View>

        {/* Page */}
        <View
          style={[styles.stage, { backgroundColor: colors.surfaceAlt }]}
          onLayout={(e) => setArea({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
        >
          {page && preview ? (
            <View
              style={[styles.page, { width: page.width, height: page.height }]}
              onLayout={gestures.onPageLayout}
              accessibilityLabel={`Page ${preview.page}. Tap a signature to select it, then drag to move it.`}
              {...gestures.responder.panHandlers}
            >
              {/* Nothing inside takes touches, so the page's responder gets page-relative coordinates. */}
              <View style={StyleSheet.absoluteFill} pointerEvents="none">
                <Image source={{ uri: preview.uri }} style={StyleSheet.absoluteFill} resizeMode="stretch" />
                {hits.map(({ id, box }) => {
                  const isSelected = id === selected;
                  return (
                    <View
                      key={id}
                      style={[
                        styles.box,
                        {
                          left: box.left,
                          top: box.top,
                          width: box.width,
                          height: box.height,
                          borderColor: isSelected ? colors.primary : 'rgba(59,91,219,0.35)',
                          borderStyle: isSelected ? 'dashed' : 'solid',
                          borderWidth: isSelected ? 1.5 : 1,
                          backgroundColor: isSelected && active ? 'rgba(59,91,219,0.14)' : isSelected ? 'rgba(59,91,219,0.06)' : 'transparent',
                        },
                      ]}
                    >
                      {renderSignature(box)}
                    </View>
                  );
                })}
                {selectedHere
                  ? hits
                      .filter((h) => h.id === selectedHere.id)
                      .map(({ id, box }) => (
                        <View
                          key={`${id}-handle`}
                          style={[styles.handle, { ...handleSpot(box, page.width, page.height), backgroundColor: colors.primary }]}
                        >
                          <MaterialCommunityIcons name="resize-bottom-right" size={16} color="#FFFFFF" />
                        </View>
                      ))
                  : null}
              </View>
            </View>
          ) : null}

          {loading ? (
            <View style={styles.overlay}>
              <ActivityIndicator color={colors.primary} size="large" />
              <Text style={[styles.overlayText, { color: colors.textMuted }]}>Opening page…</Text>
            </View>
          ) : current?.error ? (
            <View style={styles.overlay}>
              <MaterialCommunityIcons name="file-alert-outline" size={40} color={colors.danger} />
              <Text style={[styles.overlayTitle, { color: colors.text }]}>Couldn’t open this page</Text>
              <Text style={[styles.overlayText, { color: colors.textMuted }]}>{current.error}</Text>
              <Pressable
                onPress={() => setAttempt((n) => n + 1)}
                style={[styles.retry, { backgroundColor: colors.primary }]}
                accessibilityRole="button"
              >
                <Text style={[styles.headerAction, { color: colors.primaryText }]}>Try again</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        {/* Controls */}
        <View
          style={[styles.controls, { paddingBottom: insets.bottom + 14, backgroundColor: colors.surface, borderTopColor: colors.border }]}
        >
          {preview ? (
            <View style={styles.pager}>
              <Pressable
                onPress={() => flip(-1)}
                disabled={loading || preview.page <= 1}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Previous page"
                style={[styles.pagerButton, { borderColor: colors.border, opacity: loading || preview.page <= 1 ? 0.35 : 1 }]}
              >
                <MaterialCommunityIcons name="chevron-left" size={22} color={colors.text} />
              </Pressable>
              <View style={styles.pagerLabel}>
                <Text style={[styles.pagerText, { color: colors.text }]}>
                  Page {preview.page} of {preview.pageCount}
                </Text>
                <Text style={[styles.pagerSub, { color: colors.textMuted }]}>
                  {onPage.length === 0 ? 'No signature here' : `${onPage.length} here`}
                </Text>
              </View>
              <Pressable
                onPress={() => flip(1)}
                disabled={loading || preview.page >= preview.pageCount}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Next page"
                style={[
                  styles.pagerButton,
                  { borderColor: colors.border, opacity: loading || preview.page >= preview.pageCount ? 0.35 : 1 },
                ]}
              >
                <MaterialCommunityIcons name="chevron-right" size={22} color={colors.text} />
              </Pressable>
            </View>
          ) : null}

          <View style={styles.actions}>
            <ActionButton icon="plus" label="Add here" onPress={addHere} disabled={!preview || loading} color={colors.primary} />
            <ActionButton
              icon="content-copy"
              label="All pages"
              onPress={copyToAll}
              disabled={!selectedHere || !preview || preview.pageCount < 2}
              color={colors.text}
            />
            <ActionButton icon="trash-can-outline" label="Remove" onPress={removeSelected} disabled={!selected} color={colors.danger} />
          </View>

          <View style={styles.sizeRow}>
            <Text style={[styles.sizeTitle, { color: selectedHere ? colors.text : colors.textMuted }]}>Size</Text>
            <View style={styles.flex}>
              <SignatureSizeInput
                key={selectedHere?.id ?? 'none'}
                width={selectedHere ? Math.min(selectedHere.width, fitWidth ?? selectedHere.width) : defaults.width}
                aspect={aspect}
                max={fitWidth}
                disabled={!selectedHere}
                placeholder={selectedHere ? undefined : 'Tap one'}
                onChange={setWidth}
              />
            </View>
          </View>
          <Text style={[styles.hint, { color: colors.textMuted }]}>
            {summary}
            {preview ? ` · page is ${Math.round(preview.width)} × ${Math.round(preview.height)} px` : ''}
            {'\n'}Tap a signature to select it · drag to move · drag the corner or type a size in px
          </Text>
        </View>

        {/* Measures the typed signature off-screen to get its proportions. */}
        {mode === 'type' ? (
          <View style={styles.measureHost} pointerEvents="none">
            <Text style={[styles.typed, styles.measure]} onLayout={gestures.onMeasure}>
              {text}
            </Text>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: { minWidth: 64, paddingVertical: 6 },
  doneButton: { borderRadius: 999, paddingHorizontal: 16, alignItems: 'center' },
  headerAction: { fontSize: 15, fontWeight: '700' },
  title: { fontSize: 16, fontWeight: '800' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  page: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  box: { position: 'absolute', borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  handle: {
    position: 'absolute',
    width: HANDLE,
    height: HANDLE,
    borderRadius: HANDLE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  typed: { fontFamily: SIGNATURE_FONT, fontStyle: 'italic' },
  measureHost: { position: 'absolute', left: -10000, top: 0, width: 8000, alignItems: 'flex-start', opacity: 0 },
  measure: { fontSize: MEASURE_FONT },
  overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 32 },
  overlayTitle: { fontSize: 16, fontWeight: '800' },
  overlayText: { fontSize: 13, textAlign: 'center' },
  retry: { marginTop: 6, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 10 },
  controls: { paddingHorizontal: 16, paddingTop: 12, gap: 10, borderTopWidth: StyleSheet.hairlineWidth },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  pagerButton: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pagerLabel: { minWidth: 120, alignItems: 'center' },
  pagerText: { fontSize: 14, fontWeight: '700' },
  pagerSub: { fontSize: 11, marginTop: 1 },
  actions: { flexDirection: 'row', gap: 8 },
  action: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  actionText: { fontSize: 13, fontWeight: '700' },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  sizeTitle: { fontSize: 14, fontWeight: '700' },
  flex: { flex: 1 },
  hint: { fontSize: 12, textAlign: 'center', lineHeight: 17 },
});
