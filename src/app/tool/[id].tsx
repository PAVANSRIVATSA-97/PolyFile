import { MaterialCommunityIcons } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { FileLibrarySheet } from '../../components/FileLibrarySheet';
import { ResultSheet } from '../../components/ResultSheet';
import { SignaturePad } from '../../components/SignaturePad';
import { SignaturePlacer } from '../../components/SignaturePlacer';
import { SignatureSizeInput, TypedAspectProbe } from '../../components/SignatureSizeInput';
import { Badge, Chip, PrimaryButton, SegmentedControl } from '../../components/ui';
import { INK, SIGNATURE_FONT, strokesExtent } from '../../constants/signature';
import { getTool, type Tool } from '../../constants/tools';
import { useServerHealth } from '../../hooks/useServerHealth';
import { previewFile, shareFile } from '../../services/converter';
import { errorMessage, showDialog, showError, toast } from '../../services/dialog';
import { formatLabel, iconFor, isImage } from '../../services/formats';
import { acceptsImages, pickDocuments, pickFromGallery } from '../../services/pickers';
import { exitToTab } from '../../services/navigation';
import { saveToPhone } from '../../services/saveToDevice';
import { formatBytes, listFiles, type StoredFile } from '../../services/storage';
import {
  DEFAULT_OPTIONS,
  MAX_CROP_PERCENT,
  MAX_SIGNATURE_TEXT,
  runTool,
  validateOptions,
  type CompressLevel,
  type CropEdge,
  type NumberFormat,
  type NumberPosition,
  type RotateAngle,
  type SignPages,
  type SignPlacement,
  type SignPosition,
  type SignSpot,
  type Stroke,
  type ToolOptions,
  type ToolProgress,
  type ToolRunResult,
} from '../../services/toolRunner';
import { useTheme } from '../../theme/ThemeContext';

const OUTPUT_LABEL: Record<string, string> = {
  docx: 'Word',
  pptx: 'PowerPoint',
  xlsx: 'Excel',
  txt: 'Text',
  jpg: 'JPG',
  png: 'PNG',
  webp: 'WebP',
  pdf: 'PDF',
};

function actionLabel(tool: Tool, n: number): string {
  const plural = (word: string) => (n > 1 ? `${n} ${word}s` : word);
  switch (tool.id) {
    case 'merge-pdf':
      return n >= 2 ? `Merge ${n} PDFs` : 'Merge PDFs';
    case 'split-pdf':
      return 'Split PDF';
    case 'compress-pdf':
      return `Compress ${plural('PDF')}`;
    case 'rotate-pdf':
      return `Rotate ${plural('PDF')}`;
    case 'jpg-to-pdf':
      return n > 1 ? `Combine ${n} images into PDF` : 'Convert to PDF';
    case 'pdf-to-pdfa':
      return n > 1 ? `Convert ${n} files to PDF/A` : 'Convert to PDF/A';
    case 'compress-image':
      return `Compress ${n > 1 ? `${n} images` : 'image'}`;
    case 'remove-pages':
      return 'Remove pages';
    case 'crop-pdf':
      return `Crop ${plural('PDF')}`;
    case 'sign-pdf':
      return 'Sign PDF';
    case 'page-numbers':
      return n > 1 ? `Number pages in ${n} PDFs` : 'Add page numbers';
    case 'unlock-pdf':
      return 'Unlock PDF';
    default: {
      const target = OUTPUT_LABEL[tool.outputFormat] ?? formatLabel(tool.outputFormat);
      return n > 1 ? `Convert ${n} files to ${target}` : `Convert to ${target}`;
    }
  }
}

function minFilesMessage(tool: Tool): string {
  const kinds = [...new Set(tool.inputTypes.map(formatLabel))].join(' / ');
  if (tool.id === 'merge-pdf') return 'Select at least 2 PDFs to merge';
  return tool.minFiles > 1 ? `Select at least ${tool.minFiles} ${kinds} files` : `Select a ${kinds} file to begin`;
}

const OPTIONS_TITLE: Record<string, string> = {
  'sign-pdf': 'Your signature',
  'unlock-pdf': 'Password',
  'remove-pages': 'Pages to remove',
  'page-numbers': 'Position & style',
  'crop-pdf': 'How to crop',
};

const NUMBER_POSITIONS: { key: NumberPosition; label: string }[] = [
  { key: 'bottom-left', label: 'Bottom left' },
  { key: 'bottom-center', label: 'Bottom center' },
  { key: 'bottom-right', label: 'Bottom right' },
  { key: 'top-left', label: 'Top left' },
  { key: 'top-center', label: 'Top center' },
  { key: 'top-right', label: 'Top right' },
];

const NUMBER_FORMATS: { key: NumberFormat; label: string }[] = [
  { key: 'n', label: '1' },
  { key: 'page-n', label: 'Page 1' },
  { key: 'n-of-total', label: '1 / 12' },
  { key: 'page-n-of-total', label: 'Page 1 of 12' },
];

const CROP_EDGES: { key: CropEdge; label: string }[] = [
  { key: 'cropTop', label: 'Top' },
  { key: 'cropBottom', label: 'Bottom' },
  { key: 'cropLeft', label: 'Left' },
  { key: 'cropRight', label: 'Right' },
];

const SIGN_PAGES: { key: SignPages; label: string }[] = [
  { key: 'last', label: 'Last page' },
  { key: 'first', label: 'First page' },
  { key: 'all', label: 'Every page' },
  { key: 'page', label: 'Choose page' },
];

const SIGN_POSITIONS: { key: SignPosition; label: string }[] = [
  { key: 'bottom-left', label: 'Bottom left' },
  { key: 'bottom-center', label: 'Bottom center' },
  { key: 'bottom-right', label: 'Bottom right' },
  { key: 'custom', label: 'Select on PDF' },
];

/** A starting spot for the placer that matches a preset corner (centre, as page fractions). */
/** Default centre for a new hand-placed signature, near the chosen corner (assumes an A4-wide page). */
function presetSpot(position: SignPosition, width: number): SignSpot {
  const half = Math.min(width / 595, 0.88) / 2;
  const x = position === 'bottom-left' ? 0.06 + half : position === 'bottom-center' ? 0.5 : 0.94 - half;
  return { x, y: 0.88 };
}

function Step({ n, title, children, done }: { n: number; title: string; children: ReactNode; done?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.step, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.stepHeader}>
        <View style={[styles.stepNum, { backgroundColor: done ? colors.success : colors.primary }]}>
          {done ? (
            <MaterialCommunityIcons name="check" size={14} color={colors.primaryText} />
          ) : (
            <Text style={[styles.stepNumText, { color: colors.primaryText }]}>{n}</Text>
          )}
        </View>
        <Text style={[styles.stepTitle, { color: colors.text }]}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function initialFiles(tool: Tool | undefined, namesJson?: string, kind?: string): StoredFile[] {
  if (!tool || !namesJson) return [];
  try {
    const names: string[] = JSON.parse(namesJson);
    const folder = listFiles(kind === 'output' ? 'output' : 'requested');
    return names
      .map((name) => folder.find((f) => f.name === name))
      .filter((f): f is StoredFile => !!f && tool.inputTypes.includes(f.format))
      .slice(0, tool.maxFiles);
  } catch {
    return [];
  }
}

export default function ToolScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ id: string; files?: string; kind?: string }>();
  const tool = getTool(params.id);
  const navigation = useNavigation();

  const [files, setFiles] = useState<StoredFile[]>(() => initialFiles(tool, params.files, params.kind));
  const [options, setOptions] = useState<ToolOptions>(DEFAULT_OPTIONS);
  const [library, setLibrary] = useState(false);
  const [adding, setAdding] = useState(false);
  const [progress, setProgress] = useState<ToolProgress | null>(null);
  const [result, setResult] = useState<ToolRunResult | null>(null);
  // Kept outside `options` so the signature pad gets stable state setters.
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [placing, setPlacing] = useState(false);
  /** Width / height of the typed signature, measured on screen. */
  const [typedAspect, setTypedAspect] = useState<number | null>(null);
  const { health } = useServerHealth();

  const setOption = <K extends keyof ToolOptions>(key: K, value: ToolOptions[K]) =>
    setOptions((prev) => ({ ...prev, [key]: value }));

  const fullOptions = useMemo<ToolOptions>(() => ({ ...options, signStrokes: strokes }), [options, strokes]);
  const optionError = useMemo(() => (tool ? validateOptions(tool, fullOptions) : null), [tool, fullOptions]);

  if (!tool) {
    return (
      <View style={[styles.centerScreen, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ title: 'Tool not found' }} />
        <MaterialCommunityIcons name="tools" size={48} color={colors.textMuted} />
        <Text style={[styles.emptyTitle, { color: colors.text }]}>This tool doesn’t exist</Text>
        <PrimaryButton label="Back to tools" onPress={() => exitToTab(navigation, 'tools')} />
      </View>
    );
  }

  const running = progress !== null;
  const enough = files.length >= tool.minFiles;
  const remoteOffline = tool.processingMode === 'remote' && (health?.state === 'offline' || health?.state === 'unset');
  const canRun = enough && !optionError && !running;
  const kinds = [...new Set(tool.inputTypes.map(formatLabel))].join(', ');
  const reorderable = tool.combine && files.length > 1;

  // Hand-placed signatures belong to one PDF's pages; a different PDF starts fresh.
  const forgetPlacements = () =>
    setOptions((prev) => (prev.signPlacements.length > 0 ? { ...prev, signPlacements: [] } : prev));

  const addFiles = (incoming: StoredFile[]) => {
    const valid = incoming.filter((f) => tool.inputTypes.includes(f.format));
    if (valid.length === 0) return;
    if (tool.maxFiles === 1 && valid[0].uri !== files[0]?.uri) forgetPlacements();
    setFiles((prev) => {
      if (tool.maxFiles === 1) return [valid[0]];
      const merged = [...prev];
      for (const f of valid) if (!merged.some((m) => m.uri === f.uri)) merged.push(f);
      if (merged.length > tool.maxFiles) {
        toast(`${tool.title} takes up to ${tool.maxFiles} files — extra files were left out`, 'warning');
        return merged.slice(0, tool.maxFiles);
      }
      return merged;
    });
  };

  const pick = async (from: 'device' | 'gallery') => {
    setAdding(true);
    try {
      const multiple = tool.maxFiles > 1;
      const picked =
        from === 'gallery'
          ? await pickFromGallery({ multiple, accept: tool.inputTypes })
          : await pickDocuments({ multiple, accept: tool.inputTypes });
      addFiles(picked);
    } catch (error) {
      showError('Could not add files', error);
    } finally {
      setAdding(false);
    }
  };

  const move = (index: number, delta: -1 | 1) =>
    setFiles((prev) => {
      const next = [...prev];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const remove = (uri: string) => {
    if (uri === files[0]?.uri) forgetPlacements();
    setFiles((prev) => prev.filter((f) => f.uri !== uri));
  };

  const run = async () => {
    if (!enough) {
      showDialog({ title: minFilesMessage(tool), tone: 'info' });
      return;
    }
    if (optionError) {
      showDialog({ title: 'Check the options', message: optionError, tone: 'warning' });
      return;
    }
    setProgress({ index: 0, total: tool.combine ? 1 : files.length, label: 'Starting' });
    try {
      const outcome = await runTool(tool, files, fullOptions, setProgress);
      setResult(outcome);
    } catch (error) {
      showDialog({ title: `${tool.title} failed`, message: errorMessage(error), tone: 'error' });
    } finally {
      setProgress(null);
    }
  };

  const showPageInput = tool.id === 'split-pdf' ? options.splitMode === 'range' : !options.pdfAllPages;

  const hasSignature = options.signMode === 'draw' ? strokes.some((s) => s.length > 0) : options.signText.trim().length > 0;
  const signPageSpec = options.signPages === 'page' ? String(options.pdfPage) : options.signPages;

  const openPlacer = () => {
    if (files.length === 0) {
      showDialog({ title: 'Add a PDF first', message: 'Choose the PDF you want to sign, then place your signature on it.', tone: 'info' });
      return;
    }
    if (!hasSignature) {
      showDialog({
        title: options.signMode === 'draw' ? 'Draw your signature first' : 'Type your name first',
        message: 'Then you can place it anywhere on the page.',
        tone: 'info',
      });
      return;
    }
    setPlacing(true);
  };

  const finishPlacing = (placements: SignPlacement[]) => {
    setPlacing(false);
    setOptions((prev) => ({ ...prev, signPosition: 'custom', signPlacements: placements }));
  };

  const placedCount = options.signPlacements.length;
  const placedPages = [...new Set(options.signPlacements.map((p) => p.page))].sort((a, b) => a - b);
  // The signature's proportions, so the height in px can follow the width.
  const typedText = options.signText.trim();
  const extent = strokesExtent(strokes);
  const signAspect =
    options.signMode === 'draw' ? (hasSignature ? extent.spanX / extent.spanY : null) : typedText ? typedAspect : null;
  // With hand-placed signatures the size field edits all of them at once.
  const placedWidths = options.signPosition === 'custom' && placedCount > 0 ? options.signPlacements.map((p) => p.width) : null;
  const mixedWidths = !!placedWidths && placedWidths.some((w) => Math.abs(w - placedWidths[0]) >= 0.5);
  const shownWidth = placedWidths ? placedWidths[0] : options.signWidth;
  const applyWidth = (value: number) =>
    setOptions((prev) => ({
      ...prev,
      signWidth: value,
      signPlacements: prev.signPlacements.map((p) => ({ ...p, width: value })),
    }));

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen options={{ title: tool.title }} />
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!drawing}
      >
        {/* Intro */}
        <View style={styles.intro}>
          <View style={[styles.introIcon, { backgroundColor: `${tool.accentColor}1F` }]}>
            <MaterialCommunityIcons name={tool.icon} size={30} color={tool.accentColor} />
          </View>
          <View style={styles.introText}>
            <Text style={[styles.introDesc, { color: colors.text }]}>{tool.description}</Text>
            <View style={styles.introMeta}>
              <Badge label={tool.processingMode === 'local' ? 'ON-DEVICE' : 'SERVER'} tone="muted" />
              <Text style={[styles.metaText, { color: colors.textMuted }]}>
                {kinds} → {OUTPUT_LABEL[tool.outputFormat] ?? formatLabel(tool.outputFormat)}
              </Text>
            </View>
          </View>
        </View>

        {remoteOffline ? (
          <View style={[styles.notice, { backgroundColor: `${colors.warning}1A`, borderColor: `${colors.warning}66` }]}>
            <MaterialCommunityIcons name="cloud-off-outline" size={18} color={colors.warning} />
            <Text style={[styles.noticeText, { color: colors.text }]}>
              This tool needs the conversion server, which isn’t reachable right now.
            </Text>
          </View>
        ) : null}

        {/* Step 1 */}
        <Step n={1} title={tool.maxFiles > 1 ? 'Select files' : 'Select a file'} done={enough}>
          <Text style={[styles.hint, { color: colors.textMuted }]}>
            {kinds} ·{' '}
            {tool.minFiles === tool.maxFiles
              ? `${tool.maxFiles} file`
              : tool.minFiles > 1
                ? `${tool.minFiles}–${tool.maxFiles} files`
                : `up to ${tool.maxFiles} files`}
            {reorderable ? ' · use the arrows to set the order' : ''}
          </Text>

          {files.map((file, i) => (
            <View key={file.uri} style={[styles.fileRow, { backgroundColor: colors.surfaceAlt }]}>
              {reorderable ? (
                <Text style={[styles.order, { color: colors.primary }]}>{i + 1}</Text>
              ) : null}
              {isImage(file.format) ? (
                <Image source={{ uri: file.uri }} style={styles.thumb} />
              ) : (
                <View style={[styles.thumb, styles.iconThumb, { backgroundColor: colors.surface }]}>
                  <MaterialCommunityIcons name={iconFor(file.format)} size={22} color={colors.primary} />
                </View>
              )}
              <View style={styles.fileInfo}>
                <Text numberOfLines={1} style={[styles.fileName, { color: colors.text }]}>
                  {file.name}
                </Text>
                <Text style={[styles.metaText, { color: colors.textMuted }]}>
                  {formatLabel(file.format)} · {formatBytes(file.size)}
                </Text>
              </View>
              {reorderable ? (
                <View style={styles.arrows}>
                  <Pressable
                    disabled={i === 0 || running}
                    onPress={() => move(i, -1)}
                    hitSlop={6}
                    accessibilityLabel={`Move ${file.name} up`}
                  >
                    <MaterialCommunityIcons name="arrow-up" size={20} color={i === 0 ? colors.border : colors.text} />
                  </Pressable>
                  <Pressable
                    disabled={i === files.length - 1 || running}
                    onPress={() => move(i, 1)}
                    hitSlop={6}
                    accessibilityLabel={`Move ${file.name} down`}
                  >
                    <MaterialCommunityIcons
                      name="arrow-down"
                      size={20}
                      color={i === files.length - 1 ? colors.border : colors.text}
                    />
                  </Pressable>
                </View>
              ) : null}
              <Pressable
                disabled={running}
                onPress={() => remove(file.uri)}
                hitSlop={8}
                accessibilityLabel={`Remove ${file.name}`}
              >
                <MaterialCommunityIcons name="close-circle" size={22} color={colors.textMuted} />
              </Pressable>
            </View>
          ))}

          {!enough ? (
            <View style={[styles.requirement, { borderColor: colors.border }]}>
              <MaterialCommunityIcons name="information-outline" size={18} color={colors.primary} />
              <Text style={[styles.requirementText, { color: colors.text }]}>
                {files.length > 0 && tool.minFiles > 1
                  ? `${minFilesMessage(tool)} — ${tool.minFiles - files.length} more needed`
                  : minFilesMessage(tool)}
              </Text>
            </View>
          ) : null}

          {files.length < tool.maxFiles || tool.maxFiles === 1 ? (
            <View style={styles.addRow}>
              <AddButton
                icon="file-upload-outline"
                label={tool.maxFiles === 1 && files.length ? 'Replace' : 'From device'}
                onPress={() => pick('device')}
                disabled={adding || running}
              />
              {acceptsImages(tool.inputTypes) ? (
                <AddButton icon="image-multiple-outline" label="Gallery" onPress={() => pick('gallery')} disabled={adding || running} />
              ) : null}
              <AddButton icon="folder-outline" label="My files" onPress={() => setLibrary(true)} disabled={adding || running} />
            </View>
          ) : null}
          {adding ? <ActivityIndicator color={colors.primary} /> : null}
        </Step>

        {/* Step 2 */}
        {tool.options.length > 0 ? (
          <Step n={2} title={OPTIONS_TITLE[tool.id] ?? 'Options'}>
            {tool.options.includes('splitRange') ? (
              <>
                <SegmentedControl<'range' | 'all'>
                  segments={[
                    { key: 'range', label: 'Page range' },
                    { key: 'all', label: 'Extract all pages' },
                  ]}
                  value={options.splitMode}
                  onChange={(v) => setOption('splitMode', v)}
                />
                {showPageInput ? (
                  <>
                    <TextInput
                      value={options.ranges}
                      onChangeText={(v) => setOption('ranges', v)}
                      placeholder="e.g. 1-3, 5"
                      placeholderTextColor={colors.textMuted}
                      keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
                      autoCorrect={false}
                      style={[
                        styles.input,
                        { color: colors.text, backgroundColor: colors.surfaceAlt, borderColor: optionError ? colors.danger : colors.border },
                      ]}
                    />
                    <Text style={[styles.hint, { color: optionError && options.ranges ? colors.danger : colors.textMuted }]}>
                      {optionError && options.ranges ? optionError : 'The selected pages are saved as one new PDF.'}
                    </Text>
                  </>
                ) : (
                  <Text style={[styles.hint, { color: colors.textMuted }]}>
                    Every page becomes its own PDF, bundled in a ZIP.
                  </Text>
                )}
              </>
            ) : null}

            {tool.options.includes('compressLevel') ? (
              <View style={styles.chips}>
                {(
                  [
                    { key: 'low', label: 'Low', hint: 'Best quality' },
                    { key: 'balanced', label: 'Balanced', hint: 'Recommended' },
                    { key: 'strong', label: 'Strong', hint: 'Smallest file' },
                  ] as { key: CompressLevel; label: string; hint: string }[]
                ).map((c) => (
                  <Chip
                    key={c.key}
                    label={c.label}
                    hint={c.hint}
                    active={options.compressLevel === c.key}
                    onPress={() => setOption('compressLevel', c.key)}
                  />
                ))}
              </View>
            ) : null}

            {tool.options.includes('rotate') ? (
              <View style={styles.chips}>
                {([90, 180, 270] as RotateAngle[]).map((a) => (
                  <Chip
                    key={a}
                    label={`${a}°`}
                    hint={a === 90 ? 'Clockwise' : a === 180 ? 'Upside down' : 'Counter-clockwise'}
                    active={options.angle === a}
                    onPress={() => setOption('angle', a)}
                  />
                ))}
              </View>
            ) : null}

            {tool.options.includes('quality') ? (
              <>
                <View style={styles.sliderHeader}>
                  <Text style={[styles.label, { color: colors.text }]}>Quality</Text>
                  <Text style={[styles.sliderValue, { color: colors.primary }]}>{Math.round(options.quality * 100)}%</Text>
                </View>
                <Slider
                  minimumValue={0.1}
                  maximumValue={1}
                  step={0.05}
                  value={options.quality}
                  onValueChange={(v) => setOption('quality', Math.round(v * 100) / 100)}
                  minimumTrackTintColor={colors.primary}
                  maximumTrackTintColor={colors.border}
                  thumbTintColor={colors.primary}
                  accessibilityLabel="Quality"
                />
                <View style={styles.sliderLegend}>
                  <Text style={[styles.hint, { color: colors.textMuted }]}>Smaller file</Text>
                  <Text style={[styles.hint, { color: colors.textMuted }]}>Better quality</Text>
                </View>
              </>
            ) : null}

            {tool.options.includes('pdfPages') ? (
              <>
                <SegmentedControl<'one' | 'all'>
                  segments={[
                    { key: 'one', label: 'One page' },
                    { key: 'all', label: 'All pages (ZIP)' },
                  ]}
                  value={options.pdfAllPages ? 'all' : 'one'}
                  onChange={(v) => setOption('pdfAllPages', v === 'all')}
                />
                {showPageInput ? (
                  <View style={styles.pageRow}>
                    <Text style={[styles.label, { color: colors.text }]}>Page number</Text>
                    <TextInput
                      value={options.pdfPage ? String(options.pdfPage) : ''}
                      onChangeText={(v) => setOption('pdfPage', parseInt(v.replace(/\D/g, ''), 10) || 0)}
                      keyboardType="number-pad"
                      maxLength={4}
                      style={[
                        styles.input,
                        styles.pageInput,
                        { color: colors.text, backgroundColor: colors.surfaceAlt, borderColor: optionError ? colors.danger : colors.border },
                      ]}
                    />
                  </View>
                ) : null}
              </>
            ) : null}
            {tool.options.includes('removePages') ? (
              <>
                <TextInput
                  value={options.removeRanges}
                  onChangeText={(v) => setOption('removeRanges', v)}
                  placeholder="e.g. 2, 5-7"
                  placeholderTextColor={colors.textMuted}
                  keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
                  autoCorrect={false}
                  editable={!running}
                  style={[
                    styles.input,
                    {
                      color: colors.text,
                      backgroundColor: colors.surfaceAlt,
                      borderColor: optionError && options.removeRanges ? colors.danger : colors.border,
                    },
                  ]}
                />
                <Text style={[styles.hint, { color: optionError && options.removeRanges ? colors.danger : colors.textMuted }]}>
                  {optionError && options.removeRanges
                    ? optionError
                    : 'These pages are deleted; every other page is kept, in order, in a new PDF.'}
                </Text>
              </>
            ) : null}

            {tool.options.includes('crop') ? (
              <>
                <SegmentedControl<'auto' | 'margins'>
                  segments={[
                    { key: 'auto', label: 'Auto trim' },
                    { key: 'margins', label: 'Custom margins' },
                  ]}
                  value={options.cropMode}
                  onChange={(v) => setOption('cropMode', v)}
                />
                {options.cropMode === 'auto' ? (
                  <Text style={[styles.hint, { color: colors.textMuted }]}>
                    Removes the blank white margins around the content of every page.
                  </Text>
                ) : (
                  <>
                    <View style={styles.grid}>
                      {CROP_EDGES.map((edge) => (
                        <View key={edge.key} style={styles.gridCell}>
                          <Text style={[styles.label, { color: colors.text }]}>{edge.label}</Text>
                          <View style={[styles.suffixInput, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                            <TextInput
                              value={options[edge.key] ? String(options[edge.key]) : ''}
                              onChangeText={(v) => setOption(edge.key, parseInt(v.replace(/\D/g, ''), 10) || 0)}
                              placeholder="0"
                              placeholderTextColor={colors.textMuted}
                              keyboardType="number-pad"
                              maxLength={2}
                              editable={!running}
                              accessibilityLabel={`Trim ${edge.label.toLowerCase()} edge, percent`}
                              style={[styles.suffixField, { color: colors.text }]}
                            />
                            <Text style={[styles.suffix, { color: colors.textMuted }]}>%</Text>
                          </View>
                        </View>
                      ))}
                    </View>
                    <Text style={[styles.hint, { color: colors.textMuted }]}>
                      Percent of the page to cut from each edge (0–{MAX_CROP_PERCENT}%), applied to every page.
                    </Text>
                  </>
                )}
              </>
            ) : null}

            {tool.options.includes('pageNumbers') ? (
              <>
                <Text style={[styles.label, { color: colors.text }]}>Position</Text>
                <View style={styles.chips}>
                  {NUMBER_POSITIONS.map((p) => (
                    <Chip
                      key={p.key}
                      label={p.label}
                      active={options.numberPosition === p.key}
                      onPress={() => setOption('numberPosition', p.key)}
                    />
                  ))}
                </View>
                <Text style={[styles.label, { color: colors.text }]}>Style</Text>
                <View style={styles.chips}>
                  {NUMBER_FORMATS.map((f) => (
                    <Chip
                      key={f.key}
                      label={f.label}
                      active={options.numberFormat === f.key}
                      onPress={() => setOption('numberFormat', f.key)}
                    />
                  ))}
                </View>
              </>
            ) : null}

            {tool.options.includes('password') ? (
              <>
                <View style={[styles.suffixInput, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                  <MaterialCommunityIcons name="lock-outline" size={18} color={colors.textMuted} />
                  <TextInput
                    value={options.password}
                    onChangeText={(v) => setOption('password', v)}
                    placeholder="PDF password"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="off"
                    editable={!running}
                    style={[styles.suffixField, { color: colors.text }]}
                  />
                  <Pressable
                    onPress={() => setShowPassword((v) => !v)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <MaterialCommunityIcons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={colors.textMuted}
                    />
                  </Pressable>
                </View>
                <Text style={[styles.hint, { color: colors.textMuted }]}>
                  Enter the password you use to open this PDF. If it opens without one, leave this empty to remove
                  its editing and printing restrictions.
                </Text>
              </>
            ) : null}

            {tool.options.includes('signature') ? (
              <>
                <SegmentedControl<'draw' | 'type'>
                  segments={[
                    { key: 'draw', label: 'Draw' },
                    { key: 'type', label: 'Type' },
                  ]}
                  value={options.signMode}
                  onChange={(v) => setOption('signMode', v)}
                />
                {options.signMode === 'draw' ? (
                  <SignaturePad
                    strokes={strokes}
                    setStrokes={setStrokes}
                    setDrawing={setDrawing}
                    ink={INK[options.signColor]}
                    disabled={running}
                  />
                ) : (
                  <>
                    <TextInput
                      value={options.signText}
                      onChangeText={(v) => setOption('signText', v)}
                      placeholder="Your full name"
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="words"
                      autoCorrect={false}
                      maxLength={MAX_SIGNATURE_TEXT}
                      editable={!running}
                      style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
                    />
                    <View style={[styles.typedPreview, { borderColor: colors.border }]}>
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={[
                          styles.typedText,
                          { color: options.signText.trim() ? INK[options.signColor] : '#ADB5BD', fontFamily: SIGNATURE_FONT },
                        ]}
                      >
                        {options.signText.trim() || 'Your signature'}
                      </Text>
                    </View>
                  </>
                )}

                <Text style={[styles.label, { color: colors.text }]}>Ink</Text>
                <View style={styles.chips}>
                  {(['blue', 'black'] as const).map((c) => (
                    <Chip
                      key={c}
                      label={c === 'blue' ? 'Blue' : 'Black'}
                      active={options.signColor === c}
                      onPress={() => setOption('signColor', c)}
                    />
                  ))}
                </View>

                <Text style={[styles.label, { color: colors.text }]}>Position</Text>
                <View style={styles.chips}>
                  {SIGN_POSITIONS.map((p) => (
                    <Chip
                      key={p.key}
                      label={p.label}
                      active={options.signPosition === p.key}
                      onPress={() => (p.key === 'custom' ? openPlacer() : setOption('signPosition', p.key))}
                    />
                  ))}
                </View>
                {options.signPosition === 'custom' ? (
                  <Pressable
                    onPress={openPlacer}
                    disabled={running}
                    style={[styles.placedCard, { borderColor: colors.primary, backgroundColor: `${colors.primary}14` }]}
                    accessibilityRole="button"
                    accessibilityHint="Opens the pages so you can add, move, resize or remove signatures"
                  >
                    <MaterialCommunityIcons name="gesture-tap-hold" size={20} color={colors.primary} />
                    <View style={styles.flex}>
                      <Text style={[styles.placedTitle, { color: colors.text }]}>
                        {placedCount === 0
                          ? 'No signatures placed'
                          : `${placedCount} signature${placedCount === 1 ? '' : 's'} placed`}
                      </Text>
                      <Text style={[styles.hint, { color: colors.textMuted }]}>
                        {placedPages.length === 0
                          ? 'Tap to place them on the pages'
                          : `On page${placedPages.length === 1 ? '' : 's'} ${placedPages.join(', ')}`}
                      </Text>
                    </View>
                    <Text style={[styles.placedAction, { color: colors.primary }]}>
                      {placedCount === 0 ? 'Place' : 'Edit'}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={[styles.label, { color: colors.text }]}>Sign on</Text>
                )}
                {options.signPosition !== 'custom' ? (
                  <View style={styles.chips}>
                    {SIGN_PAGES.map((p) => (
                      <Chip
                        key={p.key}
                        label={p.label}
                        active={options.signPages === p.key}
                        onPress={() => setOption('signPages', p.key)}
                      />
                    ))}
                  </View>
                ) : null}
                {options.signPosition !== 'custom' && options.signPages === 'page' ? (
                  <View style={styles.pageRow}>
                    <Text style={[styles.label, { color: colors.text }]}>Page number</Text>
                    <TextInput
                      value={options.pdfPage ? String(options.pdfPage) : ''}
                      onChangeText={(v) => setOption('pdfPage', parseInt(v.replace(/\D/g, ''), 10) || 0)}
                      keyboardType="number-pad"
                      maxLength={4}
                      editable={!running}
                      style={[
                        styles.input,
                        styles.pageInput,
                        {
                          color: colors.text,
                          backgroundColor: colors.surfaceAlt,
                          borderColor: options.pdfPage < 1 ? colors.danger : colors.border,
                        },
                      ]}
                    />
                  </View>
                ) : null}

                <Text style={[styles.label, { color: colors.text }]}>Size</Text>
                <SignatureSizeInput
                  width={shownWidth}
                  aspect={signAspect}
                  disabled={running}
                  placeholder={mixedWidths ? 'Mixed' : undefined}
                  onChange={applyWidth}
                />
                <Text style={[styles.hint, { color: colors.textMuted }]}>
                  {options.signPosition === 'custom'
                    ? placedCount > 0
                      ? mixedWidths
                        ? 'Placed signatures have different sizes. Entering a size here changes all of them; size one on its own in “Edit”.'
                        : 'Changes every placed signature. Size one on its own in “Edit”.'
                      : 'New signatures start at this size.'
                    : 'Width × height in px (1 px = 1 PDF point; an A4 page is 595 × 842 px). The height follows your signature’s shape, and it’s shrunk if it wouldn’t fit the page.'}
                </Text>
                {options.signMode === 'type' ? <TypedAspectProbe text={typedText} onAspect={setTypedAspect} /> : null}
              </>
            ) : null}

            {optionError && (tool.id === 'crop-pdf' || tool.id === 'sign-pdf') ? (
              <View style={styles.optionError}>
                <MaterialCommunityIcons name="information-outline" size={16} color={colors.warning} />
                <Text style={[styles.hint, styles.flex, { color: colors.textMuted }]}>{optionError}</Text>
              </View>
            ) : null}
          </Step>
        ) : null}

        {/* Step 3 */}
        <Step n={tool.options.length > 0 ? 3 : 2} title="Run">
          {running ? (
            <View style={styles.progress}>
              <View style={styles.progressRow}>
                <ActivityIndicator color={colors.primary} />
                <Text style={[styles.progressText, { color: colors.text }]}>
                  {progress.total > 1 ? `File ${progress.index + 1} of ${progress.total} · ` : ''}
                  {progress.label}…
                </Text>
              </View>
              <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
                <View
                  style={[
                    styles.fill,
                    {
                      backgroundColor: colors.primary,
                      width: `${Math.max(8, ((progress.index + 0.5) / progress.total) * 100)}%`,
                    },
                  ]}
                />
              </View>
            </View>
          ) : (
            <PrimaryButton
              label={actionLabel(tool, files.length)}
              icon={tool.icon}
              onPress={run}
              disabled={!canRun}
            />
          )}
          <Text style={[styles.hint, styles.center, { color: colors.textMuted }]}>
            Inputs stay in Requested Files · results go to Output Files
          </Text>
        </Step>
      </ScrollView>

      <FileLibrarySheet
        visible={library}
        accept={tool.inputTypes}
        exclude={files.map((f) => f.uri)}
        maxSelectable={tool.maxFiles === 1 ? 1 : Math.max(1, tool.maxFiles - files.length)}
        onClose={() => setLibrary(false)}
        onAdd={(added) => {
          setLibrary(false);
          addFiles(added);
        }}
      />

      {placing && files[0] ? (
        <SignaturePlacer
          file={files[0]}
          startPage={signPageSpec}
          mode={options.signMode}
          strokes={strokes}
          text={options.signText.trim()}
          ink={INK[options.signColor]}
          initial={options.signPlacements}
          defaultSpot={presetSpot(options.signPosition, options.signWidth)}
          defaultWidth={options.signWidth}
          onCancel={() => setPlacing(false)}
          onDone={finishPlacing}
        />
      ) : null}

      <ResultSheet
        result={result}
        onOpen={(file) => previewFile(file).catch((e) => showError('Could not open file', e))}
        onShare={(file) => shareFile(file).catch((e) => showError('Could not share file', e))}
        onSave={saveToPhone}
        onViewOutput={() => {
          setResult(null);
          exitToTab(navigation, 'files', { segment: 'output', at: String(Date.now()) });
        }}
        onDone={() => {
          setResult(null);
          exitToTab(navigation, 'index');
        }}
        onClose={() => setResult(null)}
      />
    </KeyboardAvoidingView>
  );
}

function AddButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: 'file-upload-outline' | 'image-multiple-outline' | 'folder-outline';
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.addButton,
        { borderColor: colors.primary, opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
      ]}
    >
      <MaterialCommunityIcons name={icon} size={20} color={colors.primary} />
      <Text style={[styles.addText, { color: colors.primary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { padding: 16, paddingBottom: 40, gap: 14 },
  center: { textAlign: 'center' },
  centerScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 8 },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  introIcon: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  introText: { flex: 1, gap: 6 },
  introDesc: { fontSize: 15, lineHeight: 21, fontWeight: '500' },
  introMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaText: { fontSize: 12 },
  notice: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, borderRadius: 14, borderWidth: 1 },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 18 },
  step: { borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, padding: 16, gap: 12 },
  stepHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepNum: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontSize: 13, fontWeight: '800' },
  stepTitle: { fontSize: 16, fontWeight: '800' },
  hint: { fontSize: 12, lineHeight: 17 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14 },
  order: { width: 16, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  thumb: { width: 40, height: 40, borderRadius: 8 },
  iconThumb: { alignItems: 'center', justifyContent: 'center' },
  fileInfo: { flex: 1, gap: 2 },
  fileName: { fontSize: 14, fontWeight: '600' },
  arrows: { flexDirection: 'row', gap: 6 },
  requirement: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  requirementText: { flex: 1, fontSize: 13, fontWeight: '600' },
  addRow: { flexDirection: 'row', gap: 8 },
  addButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  addText: { fontSize: 13, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 },
  label: { fontSize: 14, fontWeight: '700' },
  sliderHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sliderValue: { fontSize: 16, fontWeight: '800' },
  sliderLegend: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -6 },
  pageRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  pageInput: { width: 90, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gridCell: { width: '47%', flexGrow: 1, gap: 6 },
  suffixInput: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  suffixField: { flex: 1, paddingVertical: 12, fontSize: 16 },
  suffix: { fontSize: 15, fontWeight: '700' },
  typedPreview: {
    height: 84,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  typedText: { fontSize: 34, fontStyle: 'italic' },
  placedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  placedTitle: { fontSize: 14, fontWeight: '700' },
  placedAction: { fontSize: 14, fontWeight: '800' },
  optionError: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  progress: { gap: 10 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressText: { fontSize: 14, fontWeight: '600', flex: 1 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  emptyTitle: { fontSize: 17, fontWeight: '700', marginVertical: 8 },
});
