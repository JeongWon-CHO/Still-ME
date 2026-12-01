import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  G,
  Mask,
  RadialGradient,
  Stop,
} from 'react-native-svg';

const orbRadius = 40;
const AnimatedGradient = Animated.createAnimatedComponent(RadialGradient);

const spots = [
  { left: 0, top: 0, size: 192, tint: '#7987ED' },
  { left: 66, top: 54, size: 192, tint: '#EDABDD' },
  { left: 128, top: 4, size: 174, tint: '#86CFD3' },
];

function Orb({
  tint,
  phase,
  index,
}: {
  tint: string;
  phase: SharedValue<number>;
  index: number;
}) {
  const iris = useAnimatedProps(() => {
    const t = phase.get() + index * 0.9;
    const x = 59 + 16 * Math.sin(t) + 8 * Math.sin(2 * t + 0.4);
    const y = 40 + 13 * Math.sin(2 * t + 0.8) + 4 * Math.cos(t);
    return { cx: x, cy: y, fx: x, fy: y };
  });
  const violet = useAnimatedProps(() => {
    const t = phase.get() + index * 0.9;
    const x = 40 + 15 * Math.sin(t + 2.3) + 8 * Math.cos(2 * t);
    const y = 61 + 14 * Math.cos(2 * t + 1) + 6 * Math.sin(t);
    return { cx: x, cy: y, fx: x, fy: y };
  });

  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id="edge-fade">
          <Stop offset="0.975" stopColor="#FFFFFF" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </RadialGradient>
        <Mask id="orb-edge" maskType="alpha">
          <Circle cx="50" cy="50" r={orbRadius} fill="url(#edge-fade)" />
        </Mask>
        <AnimatedGradient
          id="iris"
          gradientUnits="userSpaceOnUse"
          r={54}
          animatedProps={iris}
        >
          <Stop offset="0" stopColor={tint} stopOpacity={0.96} />
          <Stop offset="0.43" stopColor={tint} stopOpacity={0.61} />
          <Stop offset="1" stopColor={tint} stopOpacity={0} />
        </AnimatedGradient>
        <AnimatedGradient
          id="violet"
          gradientUnits="userSpaceOnUse"
          r={46}
          animatedProps={violet}
        >
          <Stop offset="0" stopColor="#8E83EE" stopOpacity={0.94} />
          <Stop offset="0.43" stopColor="#A99BF4" stopOpacity={0.59} />
          <Stop offset="1" stopColor="#CFC2F7" stopOpacity={0} />
        </AnimatedGradient>
        <RadialGradient id="peach" cx="49%" cy="61%" r="53%">
          <Stop offset="0" stopColor="#FFF5E9" stopOpacity={0.96} />
          <Stop offset="0.41" stopColor="#FACBE3" stopOpacity={0.72} />
          <Stop offset="1" stopColor="#F7CEE9" stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="sheen" cx="25%" cy="12%" r="59%">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.39" stopColor="#FFFDFE" stopOpacity={0.66} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <G mask="url(#orb-edge)">
        <Circle cx="50" cy="50" r={orbRadius} fill="#F3ECFB" />
        <Circle cx="50" cy="50" r={orbRadius} fill="url(#iris)" />
        <Circle cx="50" cy="50" r={orbRadius} fill="url(#violet)" />
        <Circle cx="50" cy="50" r={orbRadius} fill="url(#peach)" />
        <Circle cx="50" cy="50" r={orbRadius} fill="url(#sheen)" />
      </G>
    </Svg>
  );
}

export function GoalGlow({
  count,
  active,
}: {
  count: number;
  active: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const scale = Math.min(302, Math.max(1, width - 48)) / 302;
  const phase = useSharedValue(0);

  useFocusEffect(
    useCallback(() => {
      if (!active || reducedMotion) return;
      phase.set(
        withRepeat(
          withTiming(2 * Math.PI, { duration: 10500, easing: Easing.linear }),
          -1,
        ),
      );
      return () => {
        cancelAnimation(phase);
        phase.set(0);
      };
    }, [active, phase, reducedMotion]),
  );

  return (
    <View
      style={[glowStyles.frame, { width: 302 * scale, height: 245 * scale }]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {spots.slice(0, count || spots.length).map((spot, index) => {
        const single = count === 1;
        const size = (single ? 238 : spot.size) * scale;
        return (
          <View
            key={spot.tint}
            style={[
              glowStyles.spot,
              {
                top: (single ? 3 : spot.top) * scale,
                left:
                  (single ? 32 : spot.left + (count === 2 ? 24 : 0)) * scale,
                width: size,
                height: size,
                opacity: count ? 1 : 0.86,
              },
            ]}
          >
            <Orb tint={spot.tint} phase={phase} index={index} />
          </View>
        );
      })}
    </View>
  );
}

const glowStyles = StyleSheet.create({
  frame: { alignSelf: 'center' },
  spot: { position: 'absolute' },
});
