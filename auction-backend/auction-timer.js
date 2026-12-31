const NOMINATION_SECONDS = 120;
const BID_COOLDOWN_MS = 1000;
const CLOCK_RESET_THRESHOLD_MS = 10000;
const CLOCK_RESET_MS = 10000;

function remainingNominationMs(endsAt, now = Date.now()) {
  if (endsAt == null || endsAt === '') {
    return 0;
  }
  return Math.max(0, Number(endsAt) - now);
}

function nextNominationEndsAt(endsAt, now = Date.now()) {
  if (endsAt == null || endsAt === '') {
    return null;
  }
  const remaining = remainingNominationMs(endsAt, now);
  if (remaining < CLOCK_RESET_THRESHOLD_MS) {
    return now + CLOCK_RESET_MS;
  }
  return Number(endsAt);
}

function bidCooldownRemainingMs(lastBidAt, now = Date.now()) {
  if (lastBidAt == null || lastBidAt === '') {
    return 0;
  }
  return Math.max(0, Number(lastBidAt) + BID_COOLDOWN_MS - now);
}

function isBidLockedOut(lastBidAt, now = Date.now()) {
  return bidCooldownRemainingMs(lastBidAt, now) > 0;
}

module.exports = {
  NOMINATION_SECONDS,
  BID_COOLDOWN_MS,
  CLOCK_RESET_THRESHOLD_MS,
  CLOCK_RESET_MS,
  remainingNominationMs,
  nextNominationEndsAt,
  bidCooldownRemainingMs,
  isBidLockedOut,
};
