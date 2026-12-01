import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  G,
  Mask,
  RadialGradient,
  Stop,
} from 'react-native-svg';

const orbRadius = 40;

const spots = [
  { left: 0, top: 0, size: 192, tint: '#7987ED' },
  { left: 66, top: 54, size: 192, tint: '#EDABDD' },
  { left: 128, top: 4, size: 174, tint: '#86CFD3' },
];

function OrbEdge() {
  return (
    <>
      <RadialGradient id="edge-fade">
        <Stop offset="0.975" stopColor="#FFFFFF" />
        <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
      </RadialGradient>
      <Mask id="orb-edge" maskType="alpha">
        <Circle cx="50" cy="50" r={orbRadius} fill="url(#edge-fade)" />
      </Mask>
    </>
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
  const [pulse] = useState(() => new Animated.Value(0));

  useFocusEffect(
    useCallback(() => {
      if (!active || reducedMotion) return;
      const timing = {
        duration: 2750,
        easing: Easing.inOut(Easing.sin),
        useNativeDriver: true,
        isInteraction: false,
      };
      const cycle = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { ...timing, toValue: 1 }),
          Animated.timing(pulse, { ...timing, toValue: 0 }),
        ]),
      );
      cycle.start();
      return () => {
        cycle.stop();
        pulse.setValue(0);
      };
    }, [active, pulse, reducedMotion]),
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
            <Svg width="100%" height="100%" viewBox="0 0 100 100">
              <Defs>
                <OrbEdge />
              </Defs>
              <Circle
                cx="50"
                cy="50"
                r={orbRadius}
                fill="#F3ECFB"
                mask="url(#orb-edge)"
              />
            </Svg>
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                {
                  transform: [
                    {
                      rotate: pulse.interpolate({
                        inputRange: [0, 1],
                        outputRange:
                          index === 1
                            ? ['34deg', '-40deg']
                            : ['-32deg', '42deg'],
                      }),
                    },
                  ],
                },
              ]}
            >
              <Svg width="100%" height="100%" viewBox="0 0 100 100">
                <Defs>
                  <OrbEdge />
                  <RadialGradient id="iris" cx="72%" cy="38%" r="68%">
                    <Stop offset="0" stopColor={spot.tint} stopOpacity={0.96} />
                    <Stop
                      offset="0.43"
                      stopColor={spot.tint}
                      stopOpacity={0.61}
                    />
                    <Stop offset="1" stopColor={spot.tint} stopOpacity={0} />
                  </RadialGradient>
                  <RadialGradient id="violet" cx="25%" cy="76%" r="57%">
                    <Stop offset="0" stopColor="#8E83EE" stopOpacity={0.94} />
                    <Stop
                      offset="0.43"
                      stopColor="#A99BF4"
                      stopOpacity={0.59}
                    />
                    <Stop offset="1" stopColor="#CFC2F7" stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <G mask="url(#orb-edge)">
                  <Circle cx="50" cy="50" r={orbRadius} fill="url(#iris)" />
                  <Circle cx="50" cy="50" r={orbRadius} fill="url(#violet)" />
                </G>
              </Svg>
            </Animated.View>
            <Svg
              width="100%"
              height="100%"
              viewBox="0 0 100 100"
              style={StyleSheet.absoluteFill}
            >
              <Defs>
                <OrbEdge />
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
                <Circle cx="50" cy="50" r={orbRadius} fill="url(#peach)" />
                <Circle cx="50" cy="50" r={orbRadius} fill="url(#sheen)" />
              </G>
            </Svg>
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
