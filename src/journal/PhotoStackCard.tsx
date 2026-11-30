import { StyleSheet } from 'react-native';
import Animated, {
  clamp,
  useAnimatedStyle,
  useReducedMotion,
  type SharedValue,
} from 'react-native-reanimated';
import { color } from '../ui';
import { photoSource, type EntryPhoto } from './entryPhotos';

export function PhotoStackCard({
  photo,
  direction,
  width,
  height,
  swipe,
  transform,
}: {
  photo: EntryPhoto;
  direction: -1 | 1;
  width: number;
  height: number;
  swipe: SharedValue<number>;
  transform: SharedValue<{ scale: number; x: number; y: number }>;
}) {
  const reducedMotion = useReducedMotion();
  const layer = useAnimatedStyle(() => {
    const headingHere = clamp((-swipe.get() * direction) / 110, 0, 1);
    const progress = reducedMotion ? 0 : headingHere;
    return {
      opacity: transform.get().scale > 1 ? 0 : 0.85 + 0.15 * progress,
      zIndex: headingHere > 0 ? 2 : 1,
      transform: [
        { translateX: direction * 19 * (1 - progress) },
        { translateY: 10 * (1 - progress) },
        { rotate: direction * 7 * (1 - progress) + 'deg' },
        { scale: 0.95 + 0.05 * progress },
      ],
    };
  });

  return (
    <Animated.Image
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no"
      pointerEvents="none"
      source={photoSource(photo)}
      style={[styles.card, { width, height }, layer]}
      resizeMode="cover"
    />
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', borderRadius: 16, backgroundColor: color.pale },
});
