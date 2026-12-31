import { Linking } from 'react-native';

/**
 * Opens a link the server or the app's configuration sent, in the system
 * browser. Only https: any other scheme (`javascript:`, `intent:`, another
 * app's deep link) rejects without reaching the OS.
 */
export function openHttpsUrl(url: string): Promise<void> {
  if (!/^https:\/\//i.test(url.trim())) return Promise.reject(new Error('Only https links are opened.'));
  return Promise.resolve(Linking.openURL(url.trim())).then(() => undefined);
}
