/** What {@link settleWithin} resolves with when the wait ran out first. */
export const TIMED_OUT = Symbol('timed out');

/**
 * `work()`'s result, or {@link TIMED_OUT} after `ms`. A storage adapter or a key
 * manager is the app's own code over a native store, and one that never settles
 * would otherwise hold its caller forever. The work is not cancelled: it may
 * still settle later, and a rejection after the timeout is swallowed.
 */
export function settleWithin<T>(work: () => Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(TIMED_OUT), ms);
    let pending: Promise<T>;
    try {
      pending = work();
    } catch (err) {
      clearTimeout(timer);
      reject(err);
      return;
    }
    pending.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}
