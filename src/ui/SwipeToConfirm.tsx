import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Text } from './Text';
import { theme } from './theme';

type Props = {
  label: string;
  accessibilityLabel: string;
  onConfirm: () => void;
  disabled?: boolean;
};
const THUMB = 56;
export function SwipeToConfirm({ label, accessibilityLabel, onConfirm, disabled }: Props) {
  const [width, setWidth] = useState(0);
  const [screenReader, setScreenReader] = useState(false);
  const position = useSharedValue(0);
  const crossed = useSharedValue(false);
  const reduced = useReducedMotion();
  const max = Math.max(0, width - THUMB - 8);
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setScreenReader);
    const listener = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (!disabled) position.set(reduced ? 0 : withSpring(0, theme.motion.spring));
  }, [disabled, position, reduced]);
  const thresholdHaptic = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {});
  };
  const gesture = Gesture.Pan()
    .enabled(!disabled && !screenReader && max > 0)
    .onUpdate((event) => {
      position.set(Math.max(0, Math.min(max, event.translationX)));
      const atThreshold = position.value >= max * 0.85;
      if (atThreshold && !crossed.value) runOnJS(thresholdHaptic)();
      crossed.value = atThreshold;
    })
    .onEnd(() => {
      if (position.value >= max * 0.85) {
        position.set(reduced ? max : withTiming(max, { duration: 150 }));
        runOnJS(onConfirm)();
      } else position.set(reduced ? 0 : withSpring(0, theme.motion.spring));
      crossed.value = false;
    })
    .onFinalize((_event, success) => {
      if (!success) position.set(reduced ? 0 : withSpring(0, theme.motion.spring));
      crossed.value = false;
    });
  const thumbStyle = useAnimatedStyle(() => ({ transform: [{ translateX: position.value }] }));
  const fillStyle = useAnimatedStyle(() => ({ width: position.value + THUMB }));
  return (
    <GestureDetector gesture={gesture}>
      <View
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={[styles.track, disabled && styles.disabled]}
      >
        <Animated.View style={[styles.fill, fillStyle]} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityState={{ disabled: !!disabled }}
          disabled={disabled || !screenReader}
          onPress={onConfirm}
          style={styles.label}
        >
          <Text variant="small" style={styles.labelText}>
            {label}
          </Text>
        </Pressable>
        <Animated.View pointerEvents="none" style={[styles.thumb, thumbStyle]}>
          <Text variant="heading" style={styles.arrow}>
            ›
          </Text>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}
const styles = StyleSheet.create({
  track: {
    height: 64,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: theme.colors.ink,
    justifyContent: 'center',
  },
  disabled: { opacity: 0.5 },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: theme.colors.green[700],
    borderRadius: 999,
  },
  label: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 52,
  },
  labelText: { color: theme.colors.white },
  thumb: {
    position: 'absolute',
    left: 4,
    width: THUMB,
    height: THUMB,
    borderRadius: 999,
    backgroundColor: theme.colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrow: { color: theme.colors.green[700], fontSize: 32 },
});
