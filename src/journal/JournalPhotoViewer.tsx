import {
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  X,
  Square,
} from 'lucide-react-native';
import { useLayoutEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Animated, {
  clamp,
  interpolate,
  useReducedMotion,
  withTiming,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { color, styles } from '../ui';
import { photoSource, type EntryPhoto } from './entryPhotos';

const MAX_ZOOM = 4;
const VIEWER_PADDING = 16;

export function JournalPhotoViewer({
  photos,
  initialIndex,
  onClose,
}: {
  photos: EntryPhoto[];
  initialIndex: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(initialIndex);
  const [overview, setOverview] = useState(false);
  const ModeIcon = overview ? Square : LayoutGrid;
  const photo = photos[index];
  const photoCount = photos.length;
  const reducedMotion = useReducedMotion();
  const trackX = useSharedValue(0);
  const turning = useSharedValue(false);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const insets = useSafeAreaInsets();
  const transform = useSharedValue({ scale: 1, x: 0, y: 0 });
  const pinchStart = useSharedValue({ scale: 1, x: 0, y: 0 });
  const pinching = useSharedValue(false);
  const { width, height } = viewport;
  const pageX = -index * width;
  const verticalInset = Math.min(
    Math.max(insets.top, insets.bottom) + 70,
    height * 0.24,
  );
  function fittedSize(item: EntryPhoto) {
    const fit = Math.max(
      0,
      Math.min(
        (width - VIEWER_PADDING * 2) / item.width,
        (height - verticalInset * 2) / item.height,
      ),
    );
    return { width: item.width * fit, height: item.height * fit };
  }
  const { width: imageWidth, height: imageHeight } = fittedSize(photo);

  function positionImage(scale: number, x: number, y: number) {
    'worklet';
    const limitX = Math.max(0, (imageWidth * scale - width) / 2);
    const limitY = Math.max(0, (imageHeight * scale - height) / 2);
    transform.set({
      scale,
      x: clamp(x, -limitX, limitX),
      y: clamp(y, -limitY, limitY),
    });
  }

  useLayoutEffect(() => {
    transform.set({ scale: 1, x: 0, y: 0 });
    trackX.set(pageX);
    turning.set(false);
  }, [overview, index, pageX, transform, trackX, turning]);

  const pinch = usePinchGesture({
    onActivate: ({ focalX, focalY }) => {
      if (turning.get()) return;
      trackX.set(pageX);
      const current = transform.get();
      pinching.set(true);
      pinchStart.set({
        scale: current.scale,
        x: (focalX - width / 2 - current.x) / current.scale,
        y: (focalY - height / 2 - current.y) / current.scale,
      });
    },
    onUpdate: ({ scale, focalX, focalY }) => {
      if (!pinching.get()) return;
      const start = pinchStart.get();
      const zoom = clamp(start.scale * scale, 1, MAX_ZOOM);
      positionImage(
        zoom,
        focalX - width / 2 - start.x * zoom,
        focalY - height / 2 - start.y * zoom,
      );
    },
    onFinalize: () => pinching.set(false),
  });
  const pan = usePanGesture({
    maxPointers: 1,
    onUpdate: ({ changeX, changeY, translationX, numberOfPointers }) => {
      if (pinching.get() || turning.get() || numberOfPointers !== 1) return;
      const current = transform.get();
      if (current.scale > 1) {
        positionImage(current.scale, current.x + changeX, current.y + changeY);
      } else if (photoCount > 1) {
        const atEdge =
          (translationX > 0 && index === 0) ||
          (translationX < 0 && index === photoCount - 1);
        trackX.set(pageX + (atEdge ? translationX * 0.2 : translationX));
      }
    },
    onDeactivate: ({ velocityX, canceled }) => {
      if (turning.get()) return;
      const distance = trackX.get() - pageX;
      const direction = distance < 0 ? 1 : -1;
      const next = index + direction;
      if (
        !canceled &&
        Math.abs(distance) > 16 &&
        (Math.abs(distance) > 55 || Math.abs(velocityX) > 650) &&
        next >= 0 &&
        next < photoCount
      ) {
        turning.set(true);
        if (reducedMotion) scheduleOnRN(setIndex, next);
        else
          trackX.set(
            withTiming(-next * width, { duration: 185 }, (finished) => {
              if (finished) scheduleOnRN(setIndex, next);
              else turning.set(false);
            }),
          );
      } else {
        trackX.set(
          reducedMotion ? pageX : withTiming(pageX, { duration: 160 }),
        );
      }
    },
  });
  const gestures = useSimultaneousGestures(pinch, pan);
  const trackStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: reducedMotion ? pageX : trackX.get() }],
  }));
  const pages = photos.map((_, i) => i);
  const controlsY = photos.map(
    (item) => (height + fittedSize(item).height) / 2 + 8,
  );
  const navigationStyle = useAnimatedStyle(() => ({
    top:
      width && photoCount > 1
        ? interpolate(
            reducedMotion
              ? index
              : clamp(-trackX.get() / width, 0, photoCount - 1),
            pages,
            controlsY,
          )
        : 0,
    display: transform.get().scale > 1 ? 'none' : 'flex',
  }));

  function arrow(direction: -1 | 1) {
    const next = index + direction;
    const disabled = next < 0 || next >= photoCount;
    const Icon = direction < 0 ? ChevronLeft : ChevronRight;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={direction < 0 ? '이전 사진' : '다음 사진'}
        disabled={disabled}
        accessibilityState={{ disabled }}
        style={({ pressed }) => [
          photoStyles.arrow,
          { opacity: disabled ? 0.22 : pressed ? 0.55 : 1 },
        ]}
        onPress={() => {
          if (turning.get()) return;
          if (reducedMotion) {
            setIndex(next);
            return;
          }
          turning.set(true);
          trackX.set(
            withTiming(-next * width, { duration: 185 }, (finished) => {
              if (finished) scheduleOnRN(setIndex, next);
              else turning.set(false);
            }),
          );
        }}
      >
        <Icon size={22} color={color.ink} accessible={false} />
      </Pressable>
    );
  }

  const zoomStyle = useAnimatedStyle(() => {
    const { scale, x, y } = transform.get();
    return { transform: [{ translateX: x }, { translateY: y }, { scale }] };
  });
  const neighborStyle = useAnimatedStyle(() => ({
    opacity: transform.get().scale > 1 ? 0 : 1,
  }));

  return (
    <GestureHandlerRootView style={styles.safe}>
      <SafeAreaView
        edges={['top', 'left', 'right']}
        pointerEvents="box-none"
        style={[photoStyles.viewerControls, !overview && photoStyles.overlay]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="사진 닫기"
          onPress={onClose}
          style={({ pressed }) => [
            photoStyles.iconButton,
            pressed && { opacity: 0.55 },
          ]}
        >
          <X size={22} color={color.ink} accessible={false} />
        </Pressable>
        {photoCount > 1 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              overview ? '사진 한 장씩 보기' : '사진 모아보기'
            }
            onPress={() => setOverview(!overview)}
            style={({ pressed }) => [
              photoStyles.iconButton,
              pressed && { opacity: 0.55 },
            ]}
          >
            <ModeIcon size={21} color={color.ink} accessible={false} />
          </Pressable>
        )}
      </SafeAreaView>
      {overview ? (
        <PhotoOverview
          photos={photos}
          onSelect={(position) => {
            setIndex(position);
            setOverview(false);
          }}
        />
      ) : (
        <GestureDetector gesture={gestures}>
          <View
            style={photoStyles.viewer}
            onLayout={({ nativeEvent }) => setViewport(nativeEvent.layout)}
          >
            <Animated.View style={[StyleSheet.absoluteFill, trackStyle]}>
              {imageWidth > 0 &&
                photos.map((item, position) => {
                  const current = position === index;
                  const size = fittedSize(item);
                  return (
                    <Animated.Image
                      key={item.id}
                      accessible={current}
                      accessibilityElementsHidden={!current}
                      importantForAccessibility={current ? 'yes' : 'no'}
                      accessibilityLabel={`첨부 사진 ${position + 1}/${photoCount}`}
                      accessibilityRole="adjustable"
                      accessibilityActions={[
                        { name: 'increment', label: '확대' },
                        { name: 'decrement', label: '축소' },
                      ]}
                      onAccessibilityAction={({ nativeEvent }) => {
                        const step =
                          nativeEvent.actionName === 'increment' ? 0.5 : -0.5;
                        const scale = clamp(
                          transform.get().scale + step,
                          1,
                          MAX_ZOOM,
                        );
                        positionImage(scale, 0, 0);
                      }}
                      source={photoSource(item)}
                      style={[
                        photoStyles.frontCard,
                        size,
                        {
                          left: position * width + (width - size.width) / 2,
                          top: (height - size.height) / 2,
                        },
                        current ? zoomStyle : neighborStyle,
                      ]}
                      resizeMode="contain"
                    />
                  );
                })}
            </Animated.View>
          </View>
        </GestureDetector>
      )}
      {!overview && photoCount > 1 && imageWidth > 0 && (
        <Animated.View
          style={[photoStyles.navigation, navigationStyle]}
          pointerEvents="box-none"
        >
          {arrow(-1)}
          <View
            accessible
            accessibilityLabel={`사진 ${photoCount}장 중 ${index + 1}번째`}
            accessibilityLiveRegion="polite"
            style={photoStyles.dots}
          >
            {photos.map((item, i) => (
              <View
                key={item.id}
                style={[photoStyles.dot, { opacity: i === index ? 1 : 0.25 }]}
              />
            ))}
          </View>
          {arrow(1)}
        </Animated.View>
      )}
    </GestureHandlerRootView>
  );
}

const GAP = 12;
function PhotoOverview({
  photos,
  onSelect,
}: {
  photos: EntryPhoto[];
  onSelect: (position: number) => void;
}) {
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const totalRatio = photos.reduce(
    (sum, item) => sum + item.height / item.width,
    0,
  );
  const width = Math.min(
    bounds.width,
    (bounds.height - GAP * (photos.length - 1)) / totalRatio,
  );
  return (
    <SafeAreaView
      edges={['bottom', 'left', 'right']}
      style={photoStyles.overview}
    >
      <View
        style={photoStyles.column}
        onLayout={({ nativeEvent }) => setBounds(nativeEvent.layout)}
      >
        {width > 0 &&
          photos.map((item, i) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`사진 ${i + 1} 크게 보기`}
              onPress={() => onSelect(i)}
              style={{ width, aspectRatio: item.width / item.height }}
            >
              <Image
                source={photoSource(item)}
                resizeMode="contain"
                style={[StyleSheet.absoluteFill, { borderRadius: 16 }]}
              />
            </Pressable>
          ))}
      </View>
    </SafeAreaView>
  );
}
const photoStyles = StyleSheet.create({
  viewer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  frontCard: {
    borderRadius: 16,
    position: 'absolute',
    backgroundColor: color.pale,
  },
  navigation: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  arrow: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: { flexDirection: 'row', gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: color.ink },
  overview: {
    flex: 1,
    paddingHorizontal: VIEWER_PADDING,
    paddingBottom: VIEWER_PADDING,
  },
  column: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: GAP },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.canvas,
    borderColor: color.line,
    borderWidth: 1,
  },
  viewerControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: VIEWER_PADDING,
  },
  overlay: { zIndex: 1, position: 'absolute', top: 0, left: 0, right: 0 },
});
