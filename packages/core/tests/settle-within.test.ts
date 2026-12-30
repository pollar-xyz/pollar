// settleWithin bounds a wait on the app's own storage or key manager without
// cancelling it. Run with `npm test` in packages/core.
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { settleWithin, TIMED_OUT } from '../src/lib/settle-within';

const turns = async () => {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
};

test('work that answers in time gives its value, and its rejection is passed on', async () => {
  assert.equal(await settleWithin(async () => 'value', 50), 'value');
  assert.equal(await settleWithin(async () => null, 50), null, 'an empty answer is an answer, not a timeout');
  await assert.rejects(
    settleWithin(async () => {
      throw new Error('locked');
    }, 50),
    /locked/,
  );
});

test('work that throws before it returns a promise rejects at once and waits for nothing', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const outcome = settleWithin(() => {
      throw new Error('no store');
    }, 5_000);
    await assert.rejects(outcome, /no store/);
  } finally {
    mock.timers.reset();
  }
});

test('the wait ends exactly at its bound, and not one millisecond sooner', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let answer: unknown = 'pending';
    void settleWithin(() => new Promise(() => {}), 1_000).then((value) => (answer = value));
    mock.timers.tick(999);
    await turns();
    assert.equal(answer, 'pending');
    mock.timers.tick(1);
    await turns();
    assert.equal(answer, TIMED_OUT);
  } finally {
    mock.timers.reset();
  }
});

test('work that settles after the bound changes nothing, and its late rejection is not left unhandled', async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    let fail!: (err: Error) => void;
    const outcome = settleWithin(() => new Promise<string>((_, reject) => (fail = reject)), 5);
    assert.equal(await outcome, TIMED_OUT);
    fail(new Error('late'));
    await turns();
    assert.equal(await outcome, TIMED_OUT);
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
