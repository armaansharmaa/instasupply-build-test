import { useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Location from 'expo-location';

// Only these messages are shown as-is; native location errors get a friendly fallback.
class AddressError extends Error {}

export function useDeliveryAddress(locked: boolean, setError: (message: string) => void) {
  const addressVersion = useRef(0);
  const pendingAddress = useRef<string | null>(null);
  const [address, setAddress] = useState('');
  const [resolvedAddress, setResolvedAddress] = useState('');
  const [validatingAddress, setValidatingAddress] = useState(false);
  const [coordinates, setCoordinates] = useState<{ lat: number; lng: number } | null>(null);
  async function getCurrentLocation() {
    const version = ++addressVersion.current;
    pendingAddress.current = null;
    setValidatingAddress(true);
    setCoordinates(null);
    setResolvedAddress('');
    setError('');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted)
        throw new AddressError('Location permission was denied. Enter your address instead.');
      const position = await Location.getCurrentPositionAsync({});
      const result = await Location.reverseGeocodeAsync(position.coords);
      const place = result[0];
      const value =
        place &&
        [place.streetNumber, place.street, place.city, place.region, place.postalCode]
          .filter(Boolean)
          .join(' ');
      if (!value || value.length < 5)
        throw new AddressError('Could not find your address. Enter it manually.');
      if (version !== addressVersion.current) return;
      setAddress(value.slice(0, 200));
      setResolvedAddress(value.slice(0, 200));
      setCoordinates({ lat: position.coords.latitude, lng: position.coords.longitude });
    } catch (error) {
      if (version === addressVersion.current) {
        setError(
          error instanceof AddressError
            ? error.message
            : 'Couldn’t get your location. Enter your address instead.',
        );
      }
    } finally {
      if (version === addressVersion.current) setValidatingAddress(false);
    }
  }
  async function validateAddress() {
    const typedAddress = address.trim();
    if (locked || coordinates || !typedAddress || pendingAddress.current === typedAddress) return;
    if (typedAddress.length < 5 || typedAddress.length > 200) {
      setError('Enter a delivery address between 5 and 200 characters.');
      return;
    }
    const version = ++addressVersion.current;
    pendingAddress.current = typedAddress;
    setValidatingAddress(true);
    setError('');
    try {
      if (Platform.OS === 'android') {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted)
          throw new AddressError(
            'Location permission is needed to validate an address on Android. Please enable it and try again.',
          );
      }
      const found = (await Location.geocodeAsync(typedAddress))[0];
      if (!found)
        throw new AddressError(
          'We couldn’t find that address. Please include the city and postal code.',
        );
      let displayAddress = typedAddress;
      try {
        const place = (await Location.reverseGeocodeAsync(found))[0];
        if (place) {
          displayAddress =
            [place.streetNumber, place.street, place.city, place.region, place.postalCode]
              .filter(Boolean)
              .join(' ') || typedAddress;
        }
      } catch {
        // Forward geocoding succeeded; retain the typed address if reverse lookup is unavailable.
      }
      if (version !== addressVersion.current) return;
      setCoordinates({ lat: found.latitude, lng: found.longitude });
      setResolvedAddress(displayAddress);
    } catch (error) {
      if (version === addressVersion.current)
        setError(
          error instanceof AddressError
            ? error.message
            : 'Couldn’t validate this address. Check your connection and try again.',
        );
    } finally {
      if (version === addressVersion.current) {
        pendingAddress.current = null;
        setValidatingAddress(false);
      }
    }
  }

  function updateAddress(value: string) {
    addressVersion.current += 1;
    pendingAddress.current = null;
    setValidatingAddress(false);
    setAddress(value);
    setCoordinates(null);
    setResolvedAddress('');
  }
  return {
    address,
    coordinates,
    resolvedAddress,
    validatingAddress,
    updateAddress,
    validateAddress,
    getCurrentLocation,
  };
}
