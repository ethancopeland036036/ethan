import AsyncStorage from '@react-native-async-storage/async-storage';
import { PREFIX } from './storage';

/** Browsers have no keychain. The web build is for development and tests only. */
export const secureStorage = {
  getItem: (k: string) => AsyncStorage.getItem(PREFIX + k),
  setItem: (k: string, v: string) => AsyncStorage.setItem(PREFIX + k, v),
  removeItem: (k: string) => AsyncStorage.removeItem(PREFIX + k),
};
