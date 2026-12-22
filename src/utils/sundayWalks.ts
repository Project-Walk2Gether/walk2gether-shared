import { getLocalParts, zonedWallClockToUtc } from "./timezone";

/**
 * The Sunday walks: each week everyone enrolled is matched with someone and
 * walks at the same time as everyone else, on a call while each walks where
 * they are.
 *
 * Config lives at config/sundayWalks (server-written); enrolment on
 * users/{uid}.sundayWalks, written only by the joinSundayWalks /
 * leaveSundayWalks / setSundaySlots callables.
 */

export interface SundaySlot {
  id: string;
  /** How the team names it, in the slot's own zone ("Sunday 12:00 PM ET"). */
  label: string;
  /** 0 = Sunday. */
  weekday: number;
  /** "HH:mm", 24-hour, in `timezone`. */
  localTime: string;
  /** IANA zone the slot is defined in. */
  timezone: string;
  active: boolean;
}

export interface SundayWalksConfig {
  slots: SundaySlot[];
  /** Uids of the small team who arrange the matches. */
  matchmakers: string[];
}

/** A window of a Sunday, minutes from local midnight. */
export interface SundayHoursWindow {
  startMinutes: number;
  endMinutes: number;
}

/** Sunday hours someone could walk when none of the slots suit them. */
export interface SundayPreferredHours {
  timezone: string;
  windows: SundayHoursWindow[];
}

/** users/{uid}.sundayWalks */
export interface SundayWalksEnrolment {
  enrolled: boolean;
  joinedAt?: unknown;
  leftAt?: unknown;
  slotIds: string[];
  preferredHours?: SundayPreferredHours | null;
  /** Their first slot instant; null when no slot suits them yet. */
  firstSundayDate?: unknown;
}

/** The one slot to start with: Sunday noon in New York (9:00 in California). */
export const DEFAULT_SUNDAY_SLOT: SundaySlot = {
  id: "sun-1200-america-new-york",
  label: "Sunday 12:00 PM ET",
  weekday: 0,
  localTime: "12:00",
  timezone: "America/New_York",
  active: true,
};

/** Used whenever config/sundayWalks is missing or holds no slots. */
export const DEFAULT_SUNDAY_WALKS_CONFIG: SundayWalksConfig = {
  slots: [DEFAULT_SUNDAY_SLOT],
  matchmakers: [],
};

/** People answer whether they're walking this long before the slot. */
export const SUNDAY_ANSWER_DEADLINE_HOURS = 48;

/** How long a dismissed "Join the Sunday walks" card stays hidden. */
export const SUNDAY_CARD_DISMISS_DAYS = 30;

/**
 * The version of the About me notice ("the person you're matched with for a
 * Sunday walk will see this…"). Someone's About me is only shown or used for
 * matching once they have saved or confirmed it under this version.
 */
export const ABOUT_ME_NOTICE_VERSION = 2;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The config with sane fallbacks: never an empty slot list. */
export function normalizeSundayWalksConfig(
  raw: Partial<SundayWalksConfig> | null | undefined,
): SundayWalksConfig {
  const slots = Array.isArray(raw?.slots)
    ? raw!.slots.filter(isValidSlot)
    : [];
  return {
    slots: slots.length ? slots : DEFAULT_SUNDAY_WALKS_CONFIG.slots,
    matchmakers: Array.isArray(raw?.matchmakers) ? raw!.matchmakers : [],
  };
}

function isValidSlot(slot: unknown): slot is SundaySlot {
  const s = slot as SundaySlot;
  return (
    !!s &&
    typeof s.id === "string" &&
    typeof s.timezone === "string" &&
    typeof s.localTime === "string" &&
    /^\d{1,2}:\d{2}$/.test(s.localTime) &&
    typeof s.weekday === "number"
  );
}

export function activeSundaySlots(config: SundayWalksConfig): SundaySlot[] {
  return config.slots.filter((s) => s.active !== false);
}

/** The next instant of `slot` strictly after `now`. DST-safe in the slot's zone. */
export function nextSundayFor(slot: SundaySlot, now: Date): Date {
  const [hour, minute] = slot.localTime.split(":").map(Number);
  const p = getLocalParts(now, slot.timezone);
  const localDow = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
  const ahead = (((slot.weekday - localDow) % 7) + 7) % 7;
  const at = (days: number) =>
    zonedWallClockToUtc(
      p.year,
      p.month,
      p.day + days,
      hour,
      minute,
      slot.timezone,
    );
  const candidate = at(ahead);
  return candidate.getTime() > now.getTime() ? candidate : at(ahead + 7);
}

/**
 * Someone joining now walks first on the next slot whose answer deadline
 * (48h before) has not passed; otherwise the week after. With several slots,
 * the earliest of them. Null when there are no slots.
 */
export function firstSundayFor(
  slots: SundaySlot[],
  now: Date,
): Date | null {
  let first: Date | null = null;
  for (const slot of slots) {
    let at = nextSundayFor(slot, now);
    if (at.getTime() - SUNDAY_ANSWER_DEADLINE_HOURS * 60 * 60 * 1000 <= now.getTime()) {
      at = nextSundayFor(slot, at);
    }
    if (!first || at.getTime() < first.getTime()) first = at;
  }
  return first;
}

/** The slot ids that are real and active, or the first bad one. */
export function validateSundaySlotIds(
  slotIds: unknown,
  config: SundayWalksConfig,
): { ok: true; slotIds: string[] } | { ok: false; reason: string } {
  if (!Array.isArray(slotIds)) return { ok: false, reason: "slotIds must be a list" };
  const active = new Set(activeSundaySlots(config).map((s) => s.id));
  const unique: string[] = [];
  for (const id of slotIds) {
    if (typeof id !== "string" || !active.has(id)) {
      return { ok: false, reason: `Unknown Sunday time: ${String(id)}` };
    }
    if (!unique.includes(id)) unique.push(id);
  }
  return { ok: true, slotIds: unique };
}

/** Preferred Sunday hours, checked: a zone and 1+ windows inside one day. */
export function validateSundayPreferredHours(
  raw: unknown,
): { ok: true; value: SundayPreferredHours } | { ok: false; reason: string } {
  const r = raw as SundayPreferredHours;
  if (!r || typeof r.timezone !== "string" || !r.timezone) {
    return { ok: false, reason: "preferredHours needs a timezone" };
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: r.timezone });
  } catch {
    return { ok: false, reason: `Unknown timezone: ${r.timezone}` };
  }
  if (!Array.isArray(r.windows) || r.windows.length === 0) {
    return { ok: false, reason: "preferredHours needs at least one window" };
  }
  for (const w of r.windows) {
    const ok =
      Number.isInteger(w?.startMinutes) &&
      Number.isInteger(w?.endMinutes) &&
      w.startMinutes >= 0 &&
      w.endMinutes <= 24 * 60 &&
      w.startMinutes < w.endMinutes;
    if (!ok) return { ok: false, reason: "preferredHours has a bad window" };
  }
  return {
    ok: true,
    value: {
      timezone: r.timezone,
      windows: r.windows.map((w) => ({
        startMinutes: w.startMinutes,
        endMinutes: w.endMinutes,
      })),
    },
  };
}

/** Enrolled in the Sunday walks (and so out of the daily weekday matcher). */
export function isSundayWalksEnrolled(
  user: { sundayWalks?: { enrolled?: boolean } | null } | Record<string, any> | null | undefined,
): boolean {
  return user?.sundayWalks?.enrolled === true;
}

/**
 * Whether their About me may be shown or used: saved or confirmed under the
 * current notice. Until then nothing shows it and they are never suggested.
 */
export function isAboutMeSharedWithMatches(
  user: Record<string, any> | null | undefined,
): boolean {
  return (
    !!user?.aboutMeSharedWithMatchesAt &&
    (user?.aboutMeNoticeVersion ?? 0) >= ABOUT_ME_NOTICE_VERSION
  );
}

/** Whether a dismissed card is still within its quiet period. */
export function isSundayCardDismissed(
  dismissedAt: Date | null | undefined,
  now: Date,
): boolean {
  if (!dismissedAt) return false;
  return now.getTime() - dismissedAt.getTime() < SUNDAY_CARD_DISMISS_DAYS * DAY_MS;
}

/** WhatsApp check-ins are not offered to mainland China numbers. */
export function canOfferSundayWhatsapp(phoneNumber: string | null | undefined): boolean {
  if (!phoneNumber) return false;
  return !phoneNumber.replace(/[\s-]/g, "").startsWith("+86");
}
