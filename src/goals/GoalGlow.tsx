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
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';

const spots = [
  { left: 0, top: 0, size: 192, tint: '#8C84EF' },
  { left: 66, top: 54, size: 192, tint: '#EDABDD' },
  { left: 128, top: 4, size: 174, tint: '#86CFD3' },
];

const sparkleGroups = [
  [
    { x: 49, y: 63, size: 8, tint: '#E4C2C4' },
    { x: 252, y: 178, size: 10, tint: '#DDC5BA' },
    { x: 115, y: 226, size: 6, tint: '#CEB9E0' },
  ],
  [
    { x: 255, y: 67, size: 6, tint: '#CEB9E0' },
    { x: 40, y: 151, size: 7, tint: '#DDC5BA' },
  ],
];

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
                <RadialGradient id="halo">
                  <Stop
                    offset="0.62"
                    stopColor={spot.tint}
                    stopOpacity={0.22}
                  />
                  <Stop offset="1" stopColor={spot.tint} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle cx="50" cy="50" r="50" fill="url(#halo)" />
              <Circle cx="50" cy="50" r="41" fill="#F3ECFB" />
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
                    <Stop offset="0" stopColor="#9A8AF2" stopOpacity={0.94} />
                    <Stop
                      offset="0.43"
                      stopColor="#ABA0F5"
                      stopOpacity={0.59}
                    />
                    <Stop offset="1" stopColor="#CFC2F7" stopOpacity={0} />
                  </RadialGradient>
                </Defs>
                <Circle cx="50" cy="50" r="41" fill="url(#iris)" />
                <Circle cx="50" cy="50" r="41" fill="url(#violet)" />
              </Svg>
            </Animated.View>
            <Svg
              width="100%"
              height="100%"
              viewBox="0 0 100 100"
              style={StyleSheet.absoluteFill}
            >
              <Defs>
                <RadialGradient id="peach" cx="49%" cy="61%" r="53%">
                  <Stop offset="0" stopColor="#FFF5E9" stopOpacity={0.96} />
                  <Stop offset="0.41" stopColor="#FCD9EA" stopOpacity={0.72} />
                  <Stop offset="1" stopColor="#F7CEE9" stopOpacity={0} />
                </RadialGradient>
                <RadialGradient id="sheen" cx="25%" cy="12%" r="59%">
                  <Stop offset="0" stopColor="#FFFFFF" />
                  <Stop offset="0.39" stopColor="#FFFDFE" stopOpacity={0.66} />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
                </RadialGradient>
                <LinearGradient id="rim" x1="5%" y1="0%" x2="86%" y2="100%">
                  <Stop offset="0" stopColor="#FFFFFF" />
                  <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.49} />
                  <Stop offset="1" stopColor="#FFF7F2" />
                </LinearGradient>
              </Defs>
              <Circle cx="50" cy="50" r="41" fill="url(#peach)" />
              <Circle cx="50" cy="50" r="41" fill="url(#sheen)" />
              <Circle
                cx="50"
                cy="50"
                r="40.5"
                fill="none"
                stroke="url(#rim)"
                strokeWidth="1.35"
              />
            </Svg>
          </View>
        );
      })}
      {sparkleGroups.map((sparkles, index) => (
        <Animated.View
          key={sparkles[0].x}
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: reducedMotion
                ? 1
                : pulse.interpolate({
                    inputRange: [0, 1],
                    outputRange: index === 0 ? [1, 0] : [0, 1],
                  }),
            },
          ]}
        >
          <Svg width="100%" height="100%" viewBox="0 0 302 245">
            {sparkles.map(({ x, y, size, tint }) => (
              <Path
                key={x}
                d="M0 -5 Q0.65 -0.65 5 0 Q0.65 0.65 0 5 Q-0.65 0.65 -5 0 Q-0.65 -0.65 0 -5Z"
                transform={`translate(${x}, ${y}) scale(${size / 10})`}
                fill="#FFFDF7"
                stroke={tint}
                strokeWidth={0.7}
              />
            ))}
          </Svg>
        </Animated.View>
      ))}
    </View>
  );
}

const glowStyles = StyleSheet.create({
  frame: { alignSelf: 'center' },
  spot: { position: 'absolute' },
});
