import { createContext, useContext } from 'react';
import { defaults, matchKey } from '../config.js';
import type { Action, Config } from '../config.js';

export const ConfigContext = createContext<Config>(defaults());

export function useConfig() {
  const config = useContext(ConfigContext);
  const is = (action: Action, input: string, key: Parameters<typeof matchKey>[2]) => matchKey(config.keys[action], input, key);
  return { ...config, is };
}
