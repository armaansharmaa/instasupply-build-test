import { useEffect, useRef, useState, type ComponentType } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Truck } from 'lucide-react-native';
import { AnimatedRegion, Marker, type MapMarkerProps } from 'react-native-maps';
import { useReducedMotion } from 'react-native-reanimated';
import type { DriverLocation } from './useDriverLocation';

// The library's animated marker declaration omits its component props.
const AnimatedMarker = Marker.Animated as unknown as ComponentType<
  Omit<MapMarkerProps, 'coordinate'> & { coordinate: AnimatedRegion }
>;

export function AnimatedDriverMarker({ location }: { location: DriverLocation }) {
  const reduced = useReducedMotion();
  const [coordinate] = useState(
    () =>
      new AnimatedRegion({
        latitude: location.lat,
        longitude: location.lng,
        latitudeDelta: 0,
        longitudeDelta: 0,
      }),
  );
  const [androidPoint, setAndroidPoint] = useState(() => ({
    latitude: location.lat,
    longitude: location.lng,
  }));
  const currentPoint = useRef(androidPoint);
  useEffect(() => {
    const target = { latitude: location.lat, longitude: location.lng };
    if (Platform.OS === 'android') {
      // The native marker animator can crash if a map is removed during its animation.
      const start = currentPoint.current;
      let started: number | undefined;
      let frame = 0;
      const tick = (time: number) => {
        started ??= time;
        const progress = reduced ? 1 : Math.min((time - started) / 1000, 1);
        const next = {
          latitude: start.latitude + (target.latitude - start.latitude) * progress,
          longitude: start.longitude + (target.longitude - start.longitude) * progress,
        };
        currentPoint.current = next;
        setAndroidPoint(next);
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    }
    if (reduced) coordinate.setValue({ ...target, latitudeDelta: 0, longitudeDelta: 0 });
    else {
      const animation = coordinate.timing({
        ...target,
        latitudeDelta: 0,
        longitudeDelta: 0,
        duration: 1000,
        toValue: 0,
        useNativeDriver: false,
      });
      animation.start();
      return () => animation.stop();
    }
  }, [location.lat, location.lng, coordinate, reduced]);
  const icon = (
    <View style={[styles.icon, { transform: [{ rotate: `${location.heading ?? 0}deg` }] }]}>
      <Truck size={20} color="#FFFFFF" />
    </View>
  );
  return Platform.OS === 'android' ? (
    <Marker coordinate={androidPoint} anchor={{ x: 0.5, y: 0.5 }} title="Driver">
      {icon}
    </Marker>
  ) : (
    <AnimatedMarker coordinate={coordinate} anchor={{ x: 0.5, y: 0.5 }} title="Driver">
      {icon}
    </AnimatedMarker>
  );
}
const styles = StyleSheet.create({
  icon: {
    backgroundColor: '#1E9E5A',
    padding: 8,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});
