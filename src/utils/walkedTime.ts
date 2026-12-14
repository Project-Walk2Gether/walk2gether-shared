import type { BaseParticipant, Walk } from "../schemas";

/**
 * How long one person really walked: the ONE reader and formatter. The walk
 * summary, the Past page total, history cards and friend totals all use it, so
 * the same walk shows the same time everywhere.
 *
 * Remote walks:
 * - Start: the walk's start, or when they first entered one of its calls if
 *   that was later. Waiting in Jottie's room before the start doesn't count.
 *   If two people were already talking before the scheduled start
 *   (walk.callsBeganAt), the walk began then.
 * - End: when they last left a call, however long after the scheduled end.
 *
 * In-person walks have no calls: from when the walk was started to when it was
 * finished.
 *
 * Never past walk.endedAt, and never the scheduled end. Null when it isn't
 * known, or not yet (they're still in a call).
 */
type WalkedWalk = Pick<
  Walk,
  "date" | "startedAt" | "endedAt" | "callsBeganAt" | "meetupType"
>;
type WalkedParticipant = Pick<
  BaseParticipant,
  "startedAt" | "finishedAt" | "callJoinedAt" | "callLeftAt"
>;

/** Shown when the time isn't known. */
export const UNKNOWN_WALKED_TIME = "—";

type TimestampLike = { toMillis?: () => number } | null | undefined;

// A just-written server timestamp reads as null until it lands.
const ms = (value: unknown): number | null =>
  (value as TimestampLike)?.toMillis?.() ?? null;

/** Whole minutes this person walked, rounded down; null when not known. */
export function getWalkedMinutes(
  walk: WalkedWalk | null | undefined,
  participant: WalkedParticipant | null | undefined,
): number | null {
  if (!walk || !participant) return null;

  const joined = ms(participant.callJoinedAt);
  let start: number | null;
  let end: number | null;

  if (walk.meetupType !== "inPerson" && joined != null) {
    const scheduled = ms(walk.date);
    const began = ms(walk.callsBeganAt);
    const walkStart =
      scheduled != null && began != null
        ? Math.min(scheduled, began)
        : (scheduled ?? began);
    start = Math.max(joined, walkStart ?? joined);
    end = ms(participant.callLeftAt);
  } else {
    // In-person walks, and walks from before call times were recorded.
    const started = ms(participant.startedAt);
    start =
      started != null && walk.meetupType === "inPerson"
        ? (ms(walk.startedAt) ?? started)
        : started;
    end = ms(participant.finishedAt);
  }
  if (start == null || end == null) return null;

  const walkEnded = ms(walk.endedAt);
  if (walkEnded != null) end = Math.min(end, walkEnded);
  return Math.max(0, Math.floor((end - start) / 60_000));
}

/**
 * The sum of one person's walked minutes, so a total always adds up to the
 * walks it covers. Walks with no known time are left out; null when none has one.
 */
export function getTotalWalkedMinutes(
  walks: (WalkedWalk & Pick<Walk, "participantsById">)[],
  userId: string | null | undefined,
): number | null {
  let total: number | null = null;
  for (const walk of walks) {
    const minutes = userId
      ? getWalkedMinutes(walk, walk.participantsById?.[userId])
      : null;
    if (minutes != null) total = (total ?? 0) + minutes;
  }
  return total;
}

/** "37m", "1h", "1h 5m"; "<1m" under a minute; "—" when not known. */
export function formatWalkedMinutes(minutes: number | null): string {
  if (minutes == null) return UNKNOWN_WALKED_TIME;
  if (minutes < 1) return "<1m";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
