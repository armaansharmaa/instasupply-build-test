import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import MapView, { Marker, type LatLng } from 'react-native-maps';
import { Text } from '../../ui/Text';
import { AnimatedDriverMarker } from './AnimatedDriverMarker';
import type { DriverLocation } from './useDriverLocation';

const mutedStyle = [
  { elementType: 'geometry', stylers: [{ color: '#ebece8' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#6a746e' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ebece8' }] },
  { featureType: 'poi', stylers: [{ visibility: 'off' }] },
  { featureType: 'transit', stylers: [{ visibility: 'off' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#cbdde1' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
];

type Props = {
  pickup: LatLng;
  dropoff: LatLng;
  location?: DriverLocation | null;
  showsUserLocation?: boolean;
  height: number;
};
export function TrackingMap({
  pickup,
  dropoff,
  location,
  showsUserLocation = false,
  height,
}: Props) {
  const map = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const [following, setFollowing] = useState(true);
  const { latitude: pickupLat, longitude: pickupLng } = pickup;
  const { latitude: dropoffLat, longitude: dropoffLng } = dropoff;
  const driverLat = location?.lat;
  const driverLng = location?.lng;
  const fit = useCallback(() => {
    if (!ready) return;
    map.current?.fitToCoordinates(
      driverLat != null && driverLng != null
        ? [
            { latitude: driverLat, longitude: driverLng },
            { latitude: dropoffLat, longitude: dropoffLng },
          ]
        : [
            { latitude: pickupLat, longitude: pickupLng },
            { latitude: dropoffLat, longitude: dropoffLng },
          ],
      {
        edgePadding: { top: 80, right: 60, bottom: 80, left: 60 },
        animated: true,
      },
    );
  }, [ready, pickupLat, pickupLng, dropoffLat, dropoffLng, driverLat, driverLng]);
  useEffect(() => {
    if (following) fit();
  }, [following, fit]);
  return (
    <View style={[styles.container, { height }]}>
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        initialRegion={{ ...pickup, latitudeDelta: 0.06, longitudeDelta: 0.06 }}
        onMapReady={() => setReady(true)}
        onPanDrag={() => setFollowing(false)}
        showsUserLocation={showsUserLocation}
        maxZoomLevel={15}
        customMapStyle={Platform.OS === 'android' ? mutedStyle : undefined}
      >
        <Marker coordinate={pickup} title="Depot" pinColor="#17693A" />
        <Marker coordinate={dropoff} title="Drop-off" pinColor="#D92D20" />
        {location && <AnimatedDriverMarker location={location} />}
      </MapView>
      {!following && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setFollowing(true)}
          style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
        >
          <Text variant="small">Re-centre</Text>
        </Pressable>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  container: { overflow: 'hidden', backgroundColor: '#ebece8' },
  pressed: { opacity: 0.65 },
  chip: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    elevation: 3,
  },
});
