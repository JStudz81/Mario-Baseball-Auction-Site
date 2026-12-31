const assert = require('assert');
const {
  NOMINATION_SECONDS,
  BID_COOLDOWN_MS,
  nextNominationEndsAt,
  isBidLockedOut,
  bidCooldownRemainingMs,
} = require('./auction-timer');

assert.strictEqual(NOMINATION_SECONDS, 120);
assert.strictEqual(BID_COOLDOWN_MS, 1000);

const now = 1_000_000;

assert.strictEqual(nextNominationEndsAt(now + 45_000, now), now + 45_000, 'clock should keep running when 10s or more remain');
assert.strictEqual(nextNominationEndsAt(now + 10_000, now), now + 10_000, 'exactly 10s remaining should not reset');
assert.strictEqual(nextNominationEndsAt(now + 9_999, now), now + 10_000, 'under 10s remaining should reset to 10s');
assert.strictEqual(nextNominationEndsAt(now + 1, now), now + 10_000);
assert.strictEqual(nextNominationEndsAt(null, now), null);

assert.strictEqual(isBidLockedOut(now - 999, now), true);
assert.strictEqual(isBidLockedOut(now - 1000, now), false);
assert.strictEqual(isBidLockedOut(null, now), false);
assert.strictEqual(bidCooldownRemainingMs(now - 250, now), 750);

console.log('auction timer tests passed');
