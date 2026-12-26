import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage } from 'zustand/middleware';

/** Everything kept on the device starts with this, so "delete my data" can find all of it. */
export const PREFIX = 'tpg.';
export const jsonStorage = createJSONStorage(() => AsyncStorage);

export async function clearDevice(): Promise<void> {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
  await AsyncStorage.multiRemove(keys);
}
