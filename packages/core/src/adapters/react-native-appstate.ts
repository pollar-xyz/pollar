import * as ReactNative from 'react-native';
import type { VisibilityProvider } from '../visibility/types';

/**
 * `AppState`-backed {@link VisibilityProvider} for React Native.
 *
 * Wire it into the silent-refresh scheduler so proactive token renewals are
 * skipped while the app is backgrounded and run the moment it returns to the
 * foreground - matching the web `visibilitychange` behavior and sidestepping
 * RN's aggressive background timer throttling.
 *
 * `react-native` is the consumer's framework (an optional peer of this SDK),
 * imported statically and only from this entry, which web code never imports.
 * Do not load it with `import()`: Metro bundles a dynamic import apart, with a
 * second copy of React Native, and the app crashes with "new
 * NativeEventEmitter() requires a non-null argument". The factory stays async,
 * like `createSecureStoreAdapter`:
 *
 *   import { createAppStateVisibilityProvider } from '@pollar/core/adapters/react-native-appstate';
 *   const visibilityProvider = await createAppStateVisibilityProvider();
 *   new PollarClient({ apiKey, storage, visibilityProvider });
 */

/**
 * Minimal structural type for the slice of `react-native`'s `AppState` we use.
 * Typed here instead of importing the package's types because `react-native`
 * is an optional peer the SDK is not type-checked against.
 */
type AppStateApi = {
  currentState: string;
  addEventListener: (type: 'change', handler: (state: string) => void) => { remove: () => void };
};

function appState(): AppStateApi {
  const mod = ReactNative as unknown as { AppState?: AppStateApi; default?: { AppState?: AppStateApi } };
  const AppState = mod.AppState ?? mod.default?.AppState;
  if (!AppState) {
    throw new Error(
      "[PollarClient:visibility] 'react-native' exposes no AppState export. This adapter only runs inside a React Native app.",
    );
  }
  return AppState;
}

/**
 * Create a `VisibilityProvider` backed by React Native's `AppState`.
 *
 * Rejects when the loaded `react-native` has no `AppState`.
 */
export async function createAppStateVisibilityProvider(): Promise<VisibilityProvider> {
  const AppState = appState();

  const isActive = (state: string): boolean => state === 'active';

  return {
    isVisible: () => isActive(AppState.currentState),
    onChange: (cb) => {
      // Filter duplicate notifications - listeners only see real transitions,
      // matching the web provider's contract. RN also emits 'inactive'
      // (iOS transition state) which we collapse into "not visible".
      let last = isActive(AppState.currentState);
      const subscription = AppState.addEventListener('change', (state) => {
        const next = isActive(state);
        if (next !== last) {
          last = next;
          cb(next);
        }
      });
      return () => subscription.remove();
    },
  };
}
