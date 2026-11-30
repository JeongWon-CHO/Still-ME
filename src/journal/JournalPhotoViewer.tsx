import { useLayoutEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Animated, {
  clamp,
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
import { Button, color, styles, Text } from '../ui';
import { PhotoStackCard } from './PhotoStackCard';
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
  const photo = photos[index];
  const photoCount = photos.length;
  const reducedMotion = useReducedMotion();
  const swipe = useSharedValue(0);
  const turning = useSharedValue(false);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const insets = useSafeAreaInsets();
  const transform = useSharedValue({ scale: 1, x: 0, y: 0 });
  const pinchStart = useSharedValue({ scale: 1, x: 0, y: 0 });
  const pinching = useSharedValue(false);
  const { width, height } = viewport;
  const verticalInset = Math.min(
    Math.max(insets.top, insets.bottom) + 70,
    height * 0.24,
  );
  const fit = Math.max(
    0,
    Math.min(
      (width - VIEWER_PADDING * (photoCount > 1 ? 5 : 2)) / photo.width,
      (height - verticalInset * 2) / photo.height,
    ),
  );
  const imageWidth = photo.width * fit;
  const imageHeight = photo.height * fit;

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
    swipe.set(0);
    turning.set(false);
  }, [index, transform, swipe, turning]);

  const pinch = usePinchGesture({
    onActivate: ({ focalX, focalY }) => {
      if (turning.get()) return;
      swipe.set(0);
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
        swipe.set(atEdge ? translationX * 0.2 : translationX);
      }
    },
    onDeactivate: ({ velocityX, canceled }) => {
      if (turning.get()) return;
      const distance = swipe.get();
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
          swipe.set(
            withTiming(
              -direction * width * 1.1,
              { duration: 185 },
              (finished) => {
                if (finished) scheduleOnRN(setIndex, next);
                else turning.set(false);
              },
            ),
          );
      } else {
        swipe.set(reducedMotion ? 0 : withTiming(0, { duration: 160 }));
      }
    },
  });
  const gestures = useSimultaneousGestures(pinch, pan);
  const animatedStyle = useAnimatedStyle(() => {
    const { scale, x, y } = transform.get();
    const offset = reducedMotion ? 0 : swipe.get();
    return {
      transform: [
        { translateX: x + offset },
        { translateY: y },
        { rotate: clamp(offset / 20, -14, 14) + 'deg' },
        { scale },
      ],
    };
  });

  return (
    <GestureHandlerRootView style={styles.safe}>
      <GestureDetector gesture={gestures}>
        <View
          style={photoStyles.viewer}
          onLayout={({ nativeEvent }) => setViewport(nativeEvent.layout)}
        >
          {fit > 0 &&
            photos.map(
              (neighbor, position) =>
                Math.abs(position - index) === 1 && (
                  <PhotoStackCard
                    key={neighbor.id}
                    photo={neighbor}
                    direction={position < index ? -1 : 1}
                    width={imageWidth}
                    height={imageHeight}
                    swipe={swipe}
                    transform={transform}
                  />
                ),
            )}
          {fit > 0 && (
            <Animated.Image
              accessible
              accessibilityLabel={`첨부 사진 ${index + 1}/${photoCount}`}
              accessibilityRole="adjustable"
              accessibilityActions={[
                { name: 'increment', label: '확대' },
                { name: 'decrement', label: '축소' },
              ]}
              onAccessibilityAction={({ nativeEvent }) => {
                const step =
                  nativeEvent.actionName === 'increment' ? 0.5 : -0.5;
                const scale = clamp(transform.get().scale + step, 1, MAX_ZOOM);
                positionImage(scale, 0, 0);
              }}
              source={photoSource(photo)}
              style={[
                { width: imageWidth, height: imageHeight },
                photoStyles.frontCard,
                animatedStyle,
              ]}
              resizeMode="contain"
            />
          )}
        </View>
      </GestureDetector>
      <SafeAreaView
        edges={['top', 'left', 'right']}
        pointerEvents="box-none"
        style={photoStyles.viewerControls}
      >
        <View style={photoStyles.close}>
          <Button label="사진 닫기" onPress={onClose} />
        </View>
      </SafeAreaView>
      {photoCount > 1 && (
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={photoStyles.navigation}
          pointerEvents="box-none"
        >
          <Button
            label="이전 사진"
            disabled={index === 0}
            onPress={() => {
              if (!turning.get()) setIndex(index - 1);
            }}
          />
          <Text accessibilityLiveRegion="polite" style={styles.muted}>
            {index + 1} / {photoCount}
          </Text>
          <Button
            label="다음 사진"
            disabled={index === photoCount - 1}
            onPress={() => {
              if (!turning.get()) setIndex(index + 1);
            }}
          />
        </SafeAreaView>
      )}
    </GestureHandlerRootView>
  );
}

const photoStyles = StyleSheet.create({
  viewer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  frontCard: { borderRadius: 16, zIndex: 3, backgroundColor: color.pale },
  navigation: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: VIEWER_PADDING,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  viewerControls: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    padding: VIEWER_PADDING,
  },
  close: {
    alignSelf: 'flex-start',
    borderRadius: 30,
    backgroundColor: color.canvas,
  },
});
