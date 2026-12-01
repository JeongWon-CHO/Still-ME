import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeIn,
  FadeOut,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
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

import { goalPalette, type GlowChange, type GlowPalette } from './glowColors';
import type { Goal } from './rules';

const orbRadius = 40;
const AnimatedGradient = Animated.createAnimatedComponent(RadialGradient);

const paletteIn = FadeIn.duration(600);
const paletteOut = FadeOut.duration(600);

function Orb({
  palette,
  phase,
}: {
  palette: GlowPalette;
  phase: SharedValue<number>;
}) {
  const iris = useAnimatedProps(() => {
    const t = phase.get();
    const x = 59 + 16 * Math.sin(t) + 8 * Math.sin(2 * t + 0.4);
    const y = 40 + 13 * Math.sin(2 * t + 0.8) + 4 * Math.cos(t);
    return { cx: x, cy: y, fx: x, fy: y };
  });
  const violet = useAnimatedProps(() => {
    const t = phase.get();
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
          <Stop offset="0" stopColor={palette.primary} stopOpacity={0.96} />
          <Stop offset="0.43" stopColor={palette.primary} stopOpacity={0.61} />
          <Stop offset="1" stopColor={palette.primary} stopOpacity={0} />
        </AnimatedGradient>
        <AnimatedGradient
          id="violet"
          gradientUnits="userSpaceOnUse"
          r={46}
          animatedProps={violet}
        >
          <Stop offset="0" stopColor={palette.secondary} stopOpacity={0.94} />
          <Stop
            offset="0.43"
            stopColor={palette.secondary}
            stopOpacity={0.59}
          />
          <Stop offset="1" stopColor={palette.secondary} stopOpacity={0} />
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
  goals,
  change,
  active,
}: {
  goals: Goal[];
  change?: GlowChange;
  active: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const { width } = useWindowDimensions();
  const scale = Math.min(302, Math.max(1, width - 48)) / 302;
  const phase = useSharedValue(0);
  const highlight = useSharedValue(0);
  const highlightStyle = useAnimatedStyle(() => ({ opacity: highlight.get() }));
  const palette = goalPalette(goals);
  const size = 238 * scale;

  useEffect(() => {
    if (!change || !active || reducedMotion) return;
    if (change.kind === 'remove') {
      highlight.set(0.5);
      highlight.set(withTiming(0, { duration: 600 }));
    } else {
      highlight.set(0);
      highlight.set(
        withSequence(
          withTiming(change.kind === 'edit' ? 0.5 : 0.68, { duration: 170 }),
          withTiming(0, { duration: 430 }),
        ),
      );
    }
    return () => {
      cancelAnimation(highlight);
      highlight.set(0);
    };
  }, [active, change, highlight, reducedMotion]);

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
      <View style={[glowStyles.orb, { width: size, height: size }]}>
        <Animated.View
          key={`${palette.primary}|${palette.secondary}`}
          entering={change && !reducedMotion ? paletteIn : undefined}
          exiting={!reducedMotion ? paletteOut : undefined}
          style={StyleSheet.absoluteFill}
        >
          <Orb palette={palette} phase={phase} />
        </Animated.View>
        {change && !reducedMotion && (
          <Animated.View style={[StyleSheet.absoluteFill, highlightStyle]}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100">
              <Defs>
                <RadialGradient id="goal-change">
                  <Stop
                    offset="0"
                    stopColor="#FFFFFF"
                    stopOpacity={change.kind === 'edit' ? 0.95 : 0.55}
                  />
                  <Stop
                    offset="0.5"
                    stopColor={change.color}
                    stopOpacity={0.72}
                  />
                  <Stop offset="1" stopColor={change.color} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle cx="50" cy="50" r={orbRadius} fill="url(#goal-change)" />
            </Svg>
          </Animated.View>
        )}
      </View>
    </View>
  );
}

const glowStyles = StyleSheet.create({
  frame: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orb: { position: 'relative' },
});
