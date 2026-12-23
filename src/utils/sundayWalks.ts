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

// ---------------------------------------------------------------------------
// The weekly answer: "are you walking this Sunday?"
// ---------------------------------------------------------------------------

/**
 * users/{uid}/sundayWeeks/{sundayDate}, sundayDate being "YYYY-MM-DD" of that
 * Sunday. Written by the server: the Thursday check-in job and the
 * answerSundayWeek callable, which holds answers to the deadline.
 */
export interface SundayWeek {
  /** When we asked; null when they answered on the card first. */
  askedAt: unknown | null;
  /** How we asked; null when no channel reached them (the card still asks). */
  channel: "whatsapp" | "push" | null;
  answer: "yes" | "skip" | null;
  /** The Sunday times they said yes to. */
  slotIds: string[];
  answeredAt: unknown | null;
  answeredVia: "app" | "push" | "whatsapp" | null;
  remindedAt: unknown | null;
}

const HOUR_MS = 60 * 60 * 1000;
/** Thursday, local hour, from which we ask. */
export const SUNDAY_ASK_HOUR = 17;
/** Everyone reminded has at least this long left to answer. */
export const SUNDAY_REMINDER_MIN_LEAD_HOURS = 3;
/** Nothing is sent before 7:00 or from 21:00, local. */
export const SUNDAY_QUIET_UNTIL_HOUR = 7;
export const SUNDAY_QUIET_FROM_HOUR = 21;

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

const dateKey = (d: Date) => d.toISOString().slice(0, 10);

/** Local wall-clock `hour`:00 on the day `days` after `sundayDate`. */
function localHourNear(
  sundayDate: string,
  days: number,
  hour: number,
  timeZone: string,
): Date {
  const [y, m, d] = sundayDate.split("-").map(Number);
  return zonedWallClockToUtc(y, m, d + days, hour, 0, timeZone);
}

/** A real calendar date that is a Sunday. */
export function isSundayDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_KEY.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && dateKey(d) === value && d.getUTCDay() === 0;
}

/** The Sunday an instant of `slot` belongs to, by the slot's own calendar. */
export function sundayDateOf(slot: SundaySlot, at: Date): string {
  const p = getLocalParts(at, slot.timezone);
  return dateKey(new Date(Date.UTC(p.year, p.month - 1, p.day)));
}

/** When `slot` happens on `sundayDate`. DST-safe in the slot's zone. */
export function sundaySlotAt(slot: SundaySlot, sundayDate: string): Date {
  const [hour, minute] = slot.localTime.split(":").map(Number);
  const [y, m, d] = sundayDate.split("-").map(Number);
  return zonedWallClockToUtc(y, m, d, hour, minute, slot.timezone);
}

/** The moment answers for a slot close. */
export function sundayAnswersCloseAt(startsAt: Date): Date {
  return new Date(startsAt.getTime() - SUNDAY_ANSWER_DEADLINE_HOURS * HOUR_MS);
}

/** The slots still open for an answer about `sundayDate`, earliest first. */
export function openSundaySlots(
  slots: SundaySlot[],
  sundayDate: string,
  now: Date,
): SundaySlot[] {
  const at = (s: SundaySlot) => sundaySlotAt(s, sundayDate).getTime();
  return slots
    .filter((s) => sundayAnswersCloseAt(new Date(at(s))).getTime() > now.getTime())
    .sort((a, b) => at(a) - at(b));
}

/** The Sunday to ask about now: only on a Thursday from 17:00 local. */
export function sundayToAskAbout(now: Date, timeZone: string): string | null {
  const p = getLocalParts(now, timeZone);
  const today = new Date(Date.UTC(p.year, p.month - 1, p.day));
  if (today.getUTCDay() !== 4 || p.hour < SUNDAY_ASK_HOUR) return null;
  return dateKey(new Date(today.getTime() + 3 * DAY_MS));
}

/** The coming Sunday by the local calendar (today, when it is Sunday). */
export function comingSundayDate(now: Date, timeZone: string): string {
  const p = getLocalParts(now, timeZone);
  const today = new Date(Date.UTC(p.year, p.month - 1, p.day));
  return dateKey(new Date(today.getTime() + ((7 - today.getUTCDay()) % 7) * DAY_MS));
}

/**
 * When the This Sunday card starts asking: Thursday 17:00 local, like the
 * message. Where that is already past the deadline, a day before the deadline.
 */
export function sundayCardAsksFrom(
  sundayDate: string,
  closesAt: Date,
  timeZone: string,
): Date {
  const ask = localHourNear(sundayDate, -3, SUNDAY_ASK_HOUR, timeZone);
  return ask.getTime() < closesAt.getTime()
    ? ask
    : new Date(closesAt.getTime() - DAY_MS);
}

/**
 * When to remind someone who hasn't answered: Friday 08:00 local if that
 * leaves 3 hours or more before answers close, else Thursday 20:00 if that
 * does, else never. Both are inside waking hours by construction.
 */
export function sundayReminderAt(
  sundayDate: string,
  closesAt: Date,
  timeZone: string,
): Date | null {
  const leaves = (at: Date) =>
    closesAt.getTime() - at.getTime() >= SUNDAY_REMINDER_MIN_LEAD_HOURS * HOUR_MS;
  const friday = localHourNear(sundayDate, -2, 8, timeZone);
  if (leaves(friday)) return friday;
  const thursday = localHourNear(sundayDate, -3, 20, timeZone);
  return leaves(thursday) ? thursday : null;
}

/** Whether a push may go out now, by the local clock. */
export function isSundayWakingHour(now: Date, timeZone: string): boolean {
  const { hour } = getLocalParts(now, timeZone);
  return hour >= SUNDAY_QUIET_UNTIL_HOUR && hour < SUNDAY_QUIET_FROM_HOUR;
}

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/** The local weekday of an instant ("Friday"). */
export function weekdayInZone(at: Date, timeZone: string): string {
  const p = getLocalParts(at, timeZone);
  return WEEKDAYS[new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()];
}

/** The local time of an instant ("9:00 AM"). */
export function timeInZone(at: Date, timeZone: string): string {
  const { hour, minute } = getLocalParts(at, timeZone);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}
