let offsetMs = 0;

/**
 * The server's current time in milliseconds: the device clock plus the offset
 * the last response's `Date` header taught, and the device clock alone until
 * one did. Deadlines the server stamps (a quote's or a signature's `expiresAt`,
 * an order's `nextPollAfter`) are compared against this, so a device clock that
 * is minutes off neither closes a payment early nor keeps a lapsed one open.
 */
export function serverNow(): number {
  return Date.now() + offsetMs;
}

/** The clients of one device share its clock, so they share the offset. */
export function setServerClockOffset(seconds: number): void {
  offsetMs = Number.isFinite(seconds) ? seconds * 1000 : 0;
}
