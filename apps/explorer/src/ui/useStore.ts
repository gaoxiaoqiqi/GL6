import { useSyncExternalStore } from 'react';
import { store } from '../store/store';

/** Re-render on every store change. The store is small and changes in coarse steps. */
export function useStore() {
  useSyncExternalStore(store.subscribe, store.getVersion);
  return store;
}
