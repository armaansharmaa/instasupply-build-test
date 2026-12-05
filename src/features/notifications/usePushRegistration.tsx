import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Button, Sheet, Text } from '../../ui';
import { registerForPush } from './register';
import { registrationGeneration, resumePushRegistration, savePushRegistration } from './pushTokens';

export function usePushRegistration(uid: string | undefined) {
  const [phase, setPhase] = useState<{ uid: string; value: 'primer' | 'allowed' } | null>(null);
  const allowed = phase?.uid === uid && phase?.value === 'allowed';
  const primer = phase?.uid === uid && phase?.value === 'primer';
  useEffect(() => {
    let active = true;
    if (!uid) return;
    resumePushRegistration();
    void AsyncStorage.getItem(`push:primer:${uid}`)
      .then((seen) => {
        if (!active) return;
        setPhase({ uid, value: seen ? 'allowed' : 'primer' });
      })
      .catch(() => {
        if (active) setPhase({ uid, value: 'primer' });
      });
    return () => {
      active = false;
    };
  }, [uid]);
  useEffect(() => {
    if (!uid || !allowed) return;
    let active = true;
    let running = false;
    let rerun = false;
    const register = async () => {
      if (running) {
        rerun = true;
        return;
      }
      running = true;
      const version = registrationGeneration();
      try {
        const { expoToken, deviceToken } = await registerForPush();
        if (active && expoToken)
          await savePushRegistration(
            uid,
            version,
            expoToken,
            Platform.OS,
            deviceToken?.data ?? null,
            () => active,
          );
      } catch {
        console.warn('[push] Could not register this device.');
      } finally {
        running = false;
        if (rerun && active) {
          rerun = false;
          void register();
        }
      }
    };
    void register();
    const listener = Notifications.addPushTokenListener(() => {
      void register();
    });
    return () => {
      active = false;
      listener.remove();
    };
  }, [uid, allowed]);
  const continueRegistration = () => {
    if (!uid) return;
    void AsyncStorage.setItem(`push:primer:${uid}`, '1').catch(() => {});
    setPhase({ uid, value: 'allowed' });
  };
  return <PermissionPrimer open={primer} onContinue={continueRegistration} />;
}

function PermissionPrimer({ open, onContinue }: { open: boolean; onContinue: () => void }) {
  return (
    <Sheet open={open} onClose={onContinue}>
      <Text variant="heading">Stay ready for deliveries</Text>
      <Text>New deliveries reach you instantly, even when the app is closed.</Text>
      <Button title="Continue" onPress={onContinue} />
    </Sheet>
  );
}
