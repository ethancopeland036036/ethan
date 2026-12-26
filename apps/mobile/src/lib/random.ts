import * as Crypto from 'expo-crypto';
import { cryptoRng } from '@tpg/core';

export const rng = cryptoRng((a) => Crypto.getRandomValues(a));
export const newId = () => Crypto.randomUUID();
