import type { CustodyMigrationModalTemplateProps as WebProps } from '../packages/react/dist/index';
import type { CustodyMigrationModalTemplateProps as NativeProps } from '../packages/react-native/dist/index';

type Assert<T extends true> = T;
type OptionalKeys<T> = { [Key in keyof T]-?: object extends Pick<T, Key> ? Key : never }[keyof T];

// An app that renders the custody move template itself, written before `waiting` existed, passes none.
export type WebWaitingIsOptional = Assert<'waiting' extends OptionalKeys<WebProps> ? true : false>;
export type NativeWaitingIsOptional = Assert<'waiting' extends OptionalKeys<NativeProps> ? true : false>;

declare const state: WebProps['state'];
const withoutWaiting = {
  theme: 'light',
  accentColor: '#005DB4',
  state,
  busy: false,
  error: null,
  blockedReasons: null,
  onMove: () => {},
  onLater: () => {},
  onLogout: () => {},
};
export const web: WebProps = withoutWaiting;
export const native: NativeProps = withoutWaiting;
export const held: WebProps & NativeProps = { ...withoutWaiting, waiting: true };
// @ts-expect-error The prop is a boolean: the template holds the move on it.
export const wrong: WebProps = { ...withoutWaiting, waiting: 'yes' };
