import Constants from 'expo-constants';
import { Image, StyleSheet, Text, View } from 'react-native';
import { color } from './ui';

export function AppHeader() {
  return (
    <View style={styles.brand}>
      <Image
        source={require('../assets/still-me-logo-2.png')}
        style={styles.logo}
        resizeMode="contain"
        accessible={false}
      />
      <Text accessibilityRole="header" style={styles.appName}>
        {Constants.expoConfig?.name ?? '겹날'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 6 },
  logo: { width: 30, height: 30 },
  appName: {
    flexShrink: 1,
    color: color.ink,
    fontFamily: 'Makgeolli',
    fontSize: 24,
    transform: [{ translateY: -1.5 }],
  },
});
