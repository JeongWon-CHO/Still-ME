import type { EntryWithPhotos } from '../store';
import { useJournalDiscard } from './useJournalDiscard';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  initialWindowMetrics,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { dateLabel } from '../dates';
import { Button, color, Page, styles, Text } from '../ui';
import { EntryEditor } from './EntryEditor';
import { useJournalEditor } from './useJournalEditor';
import {
  initialEdit,
  type EditorState,
  type JournalEdit,
} from './journalEditor';

type Props = {
  date: string;
  busy: boolean;
  photosEnabled: boolean;
  onClose: () => void;
  onSave: (
    content: JournalEdit,
    read: () => EditorState,
  ) => Promise<string | undefined>;
};

export function JournalWriteSheet({
  date,
  busy,
  photosEnabled,
  onClose,
  onSave,
}: Props) {
  const [state, editor] = useJournalEditor<EditorState>({
    date,
    content: initialEdit(),
  });
  const content = state.date === date ? state.content : undefined;
  const { body, photos } = content ?? initialEdit();
  const [expanded, setExpanded] = useState(false);
  const [height, setHeight] = useState(0);
  const [progress] = useState(() => new Animated.Value(0));
  const reduceMotion = useRef(false);
  const closing = useRef(false);
  const created = useRef<EntryWithPhotos | null>(null);
  const discard = useJournalDiscard(editor.read);
  const insets = useSafeAreaInsets();
  const bottomInset = initialWindowMetrics?.insets.bottom ?? insets.bottom;
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const screenHeight = height || windowHeight;
  const previewHeight = Math.min(
    screenHeight,
    162 + bottomInset + Math.max(0, fontScale - 1) * 100,
  );
  const cornerRadius = progress.interpolate({
    inputRange: [0, 1, 2],
    outputRange: [24, 24, 0],
  });

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      reduceMotion.current = enabled;
    });
    return () => progress.stopAnimation();
  }, [progress]);

  function animate(
    toValue: number,
    onFinish?: (result: { finished: boolean }) => void,
  ) {
    Animated.timing(progress, {
      toValue,
      duration: reduceMotion.current ? 0 : 250,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(onFinish);
  }

  function dismiss() {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    animate(0, ({ finished }) => {
      if (finished) onClose();
    });
  }

  function cancel() {
    if (busy || closing.current) return;
    if (!expanded || !content) dismiss();
    else
      discard.request(created.current, () => {
        editor.finish();
        dismiss();
      });
  }

  function expand() {
    if (closing.current) return;
    setExpanded(true);
    animate(2);
  }

  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      onShow={() => animate(1)}
      onRequestClose={cancel}
    >
      <View
        style={sheetStyles.viewport}
        onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
      >
        <Animated.View
          pointerEvents={expanded ? 'none' : 'auto'}
          style={[
            sheetStyles.backdrop,
            {
              opacity: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 0.38],
                extrapolate: 'clamp',
              }),
            },
          ]}
        >
          <Pressable
            accessible={false}
            style={StyleSheet.absoluteFill}
            onPress={cancel}
          />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          onAccessibilityEscape={cancel}
          style={[
            sheetStyles.panel,
            {
              borderTopLeftRadius: cornerRadius,
              borderTopRightRadius: cornerRadius,
              transform: [
                {
                  translateY: progress.interpolate({
                    inputRange: [0, 1, 2],
                    outputRange: [
                      screenHeight,
                      screenHeight - previewHeight,
                      0,
                    ],
                  }),
                },
              ],
            },
          ]}
        >
          {expanded ? (
            <KeyboardAvoidingView
              style={styles.safe}
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
              <Page modal>
                <View style={styles.card}>
                  <Text style={styles.heading} accessibilityRole="header">
                    일기 쓰기
                  </Text>
                  <Text style={styles.muted}>{dateLabel(date)}</Text>
                  <EntryEditor
                    body={body}
                    photos={photos}
                    photosEnabled={photosEnabled}
                    busy={busy || !content}
                    placeholder="그날의 하루를 기록해 보세요"
                    onChange={(body) => editor.change(date, { body })}
                    onChangePhotos={(photos) => editor.change(date, { photos })}
                    onCancel={cancel}
                    onSave={async () => {
                      if (!content || closing.current) return;
                      const complete = editor.trackSave(content);
                      const version = await onSave(content, editor.read);
                      if (!version) return;
                      const outcome = complete(version);
                      if (outcome === 'continued')
                        created.current = {
                          date,
                          body: body.trim(),
                          photos,
                          updatedAt: version,
                        };
                      if (outcome === 'unchanged') dismiss();
                    }}
                  />
                </View>
              </Page>
            </KeyboardAvoidingView>
          ) : (
            <ScrollView
              bounces={false}
              style={{ maxHeight: previewHeight }}
              contentContainerStyle={[
                styles.content,
                sheetStyles.preview,
                { paddingBottom: Math.max(16, bottomInset) },
              ]}
            >
              <Text style={styles.heading} accessibilityRole="header">
                아직 일기가 없어요.
              </Text>
              <Text style={styles.muted}>{dateLabel(date)}</Text>
              <View style={[styles.row, sheetStyles.actions]}>
                <Button label="닫기" onPress={cancel} />
                <Button label="일기 쓰기" primary onPress={expand} />
              </View>
            </ScrollView>
          )}
        </Animated.View>
      </View>
      {discard.dialog}
    </Modal>
  );
}

const sheetStyles = StyleSheet.create({
  viewport: { flex: 1, overflow: 'hidden' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: color.ink },
  panel: {
    ...StyleSheet.absoluteFill,
    backgroundColor: color.canvas,
    overflow: 'hidden',
  },
  preview: { paddingTop: 24, gap: 12 },
  actions: { flexWrap: 'wrap' },
});
