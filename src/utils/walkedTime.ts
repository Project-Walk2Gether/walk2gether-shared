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
 * finished. Nobody finishes an in-person GROUP walk, so for whoever was there it
 * runs to the walk's end time, or to when they said they couldn't stay
 * (inPersonGroupMinutes).
 *
 * Never past walk.endedAt, and otherwise never the scheduled end. Null when it
 * isn't known, or not yet (they're still in a call, or still walking).
 */
type WalkedWalk = Pick<
  Walk,
  | "type"
  | "date"
  | "startedAt"
  | "endTime"
  | "endedAt"
  | "callsBeganAt"
  | "meetupType"
>;
type WalkedParticipant = Pick<
  BaseParticipant,
  | "status"
  | "cancelledAt"
  | "startedAt"
  | "finishedAt"
  | "callJoinedAt"
  | "callLeftAt"
>;

/** Shown when the time isn't known. */
export const UNKNOWN_WALKED_TIME = "—";

type TimestampLike = { toMillis?: () => number } | null | undefined;

// A just-written server timestamp reads as null until it lands.
const ms = (value: unknown): number | null =>
  (value as TimestampLike)?.toMillis?.() ?? null;

/**
 * An in-person group walk with no finish recorded: from Start walk (or the
 * scheduled start, if nobody tapped it) to the stored end time, which moves when
 * a walk starts late. walk.endedAt alone is no end: the backend stamps it an
 * hour after the end time. Null for someone who never came.
 */
function inPersonGroupMinutes(
  walk: WalkedWalk,
  participant: WalkedParticipant,
  now: Date,
): number | null {
  const wasThere =
    ms(participant.startedAt) != null ||
    participant.status === "arrived" ||
    participant.status === "ready" ||
    participant.status === "connected";
  const start = ms(walk.startedAt) ?? ms(walk.date);
  const endTime = ms(walk.endTime);
  if (!wasThere || start == null || endTime == null) return null;

  const endedAt = ms(walk.endedAt);
  if (endedAt == null && now.getTime() < endTime) return null;
  const end = Math.min(
    endTime,
    endedAt ?? endTime,
    ms(participant.cancelledAt) ?? endTime,
  );
  return end > start ? Math.floor((end - start) / 60_000) : null;
}

/** Whole minutes this person walked, rounded down; null when not known. */
export function getWalkedMinutes(
  walk: WalkedWalk | null | undefined,
  participant: WalkedParticipant | null | undefined,
  now: Date = new Date(),
): number | null {
  if (!walk || !participant) return null;
  if (
    walk.type === "group" &&
    walk.meetupType === "inPerson" &&
    ms(participant.finishedAt) == null
  ) {
    return inPersonGroupMinutes(walk, participant, now);
  }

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
  now: Date = new Date(),
): number | null {
  let total: number | null = null;
  for (const walk of walks) {
    const minutes = userId
      ? getWalkedMinutes(walk, walk.participantsById?.[userId], now)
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
