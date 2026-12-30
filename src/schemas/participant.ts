import * as yup from "yup";
import { documentReferenceSchema } from "../firestore/documentReference";
import { availabilitySchema } from "./availability";
import { currentLocationSchema } from "./location";
import { nameOrderSchema } from "./nameOrder";
import { timestampSchema } from "./utils/timestamp";

/**
 * Base participant schema with simplified properties that will be denormalized into the walk document.
 * These are the properties needed for rendering participant information in the UI.
 */
export const baseParticipantSchema = yup.object({
  id: yup.string(),
  userUid: yup.string().required(),
  displayName: yup.string().required(),
  // Copied from the user doc with displayName; needed to shorten it correctly.
  nameOrder: nameOrderSchema,
  photoURL: yup.string().nullable(),
  aboutMe: yup.string().optional(),
  // Denormalized from the user's includeAboutMeInIntroductions preference.
  // Gates whether aboutMe is used when generating group-walk introductions.
  // Opt-in: defaults to false unless the user turns it on.
  includeAboutMeInIntroductions: yup.boolean().default(false),
  timezone: yup.string().required(),
  availability: availabilitySchema.optional().default(undefined),
  status: yup
    .mixed<
      | "pending"
      | "on-the-way"
      | "arrived"
      | "ready"
      | "running-late"
      | "connected"
      | "disconnected"
    >()
    .oneOf([
      "pending",
      "on-the-way",
      "arrived",
      "ready",
      "running-late",
      "connected",
      "disconnected",
    ])
    .required(),
  sourceType: yup
    .mixed<"requested" | "invited" | "walk-creator">()
    .oneOf(["requested", "invited", "walk-creator"])
    .required(),
  notifiedEstimatedArrivalTime: timestampSchema.nullable(),
  acceptedAt: timestampSchema.nullable(),
  interestExpressedAt: timestampSchema.nullable(),
  deniedAt: timestampSchema.nullable(),
  cancelledAt: timestampSchema.nullable(),
  // The walk date at the time the participant last responded (accepted/declined/suggested time).
  // Compare with walk.date to detect if the response is stale after a time change.
  respondedToDate: timestampSchema.nullable(),
  statusUpdatedAt: timestampSchema.nullable(),
  suggestedDepartureTime: timestampSchema.nullable(),
  suggestedDepartureNotificationSentAt: timestampSchema.nullable().defined(),
  // When the participant actually starts and finishes their walk (used for tracking)
  startedAt: timestampSchema.nullable(),
  finishedAt: timestampSchema.nullable(),
  // When this person first entered one of the walk's calls (Jottie's room
  // included), and when they last left one. Written by the server only.
  // callLeftAt is null while they are in a call, and set again each time they
  // leave. Never use these for "has left for good" (that is finishedAt); read
  // them through getWalkedMinutes (utils/walkedTime).
  callJoinedAt: timestampSchema.nullable(),
  callLeftAt: timestampSchema.nullable(),
  // Stamped when the participant finishes with Chester (end_chat) and is being
  // matched into their next room. The app shows a brief "getting things ready"
  // loading state instead of the lobby while this is recent (~10s timeout), to
  // avoid a lobby flash between Chester and the selfie gate.
  startedProcessingAt: timestampSchema.nullable(),
  // Set the first time the end-of-walk feedback prompt is auto-shown to this
  // participant, so it's never auto-shown again (they can still re-open it
  // manually via the "Give feedback" button).
  feedbackPromptShownAt: timestampSchema.nullable(),
  // Estimated time of arrival - used when participant is running late
  eta: timestampSchema.nullable(),
  // After the user rejects a walk invitation, the invite will still be shown on their walks screen
  // until they mark it as hidden
  hiddenAt: timestampSchema.nullable(),
  // Track which location option the participant has chosen (for remote or multi-location walks)
  // Reference to locationOption document ID in subcollection
  chosenLocationOptionId: yup.string().optional(),
  // Whether this participant has opted in to sharing their location with other participants
  isLocationShared: yup.boolean().default(true),
  // Set when the Walker turned sharing on themselves inside this walk (a yes
  // for this walk only). Lets a group walk tell a real yes from a default.
  locationSharedByChoice: yup.boolean().optional(),
  // Whether there's a pending friendship request between current user and this participant
  isPending: yup.boolean().default(false),
  // GPS-derived current location, denormalized from the user's currentLocation
  // by updateParticipantInfo. Shown in the participant row to reflect where the
  // participant actually is. Also used to seed location options for remote walks.
  currentLocation: currentLocationSchema.optional().nullable().default(null),
  // Reference to the participant's current room document (waiting room or pair room)
  roomDoc: documentReferenceSchema.nullable().default(null),
  // Track which user UIDs this participant has previously been matched with in pair rooms
  matchedWithUserIds: yup
    .array()
    .of(yup.string().required())
    .optional()
    .default([]),
  // Connection requests from other participants (uid → { note?: string; notifiedAt?: Timestamp })
  // When a user swipes right on this participant, their uid is added as a key
  connectionRequests: yup
    .mixed<Record<string, { note?: string; notifiedAt?: unknown }>>()
    .default({}),
  // UIDs of users whose connection requests this participant has declined
  declinedConnectionRequestFromUids: yup
    .array()
    .of(yup.string().required())
    .optional()
    .default([]),
  // Selfie URL taken before joining the final room (used for walk collage)
  selfieUrl: yup.string().url().nullable().default(null),
  // Id of the walk-level chat message that shares this participant's selfie.
  // Tracked so that editing the selfie updates that message in place instead
  // of posting a duplicate. Optional (only set once a selfie is shared).
  selfieMessageId: yup.string().nullable(),
  // Generated polaroid image URL for this participant's selfie
  polaroidUrl: yup.string().url().nullable().default(null),
  // Pre-generated TTS audio (signed URL) played in the selfie "waiting for your
  // friend" state, e.g. "Looking good! Now feel free to walk while we wait for
  // <friend> to join". Stamped when the participant is assigned to a friends
  // main room. Optional (only set on that path), so it's absent on most docs.
  waitingForFriendAudioUrl: yup.string().url().nullable(),
  // Pre-generated TTS audio (signed URL) played in the selfie "waiting" state
  // when the friend is running late — generated lazily ~50s after the walk's
  // start time (only if the friend still hasn't arrived) and played as soon as
  // it lands, e.g. "Looks like <friend> is running a little late…". Its presence
  // also marks that the late-friend nudge (audio + push to the friend) has
  // already fired, so it isn't sent twice.
  friendLateAudioUrl: yup.string().url().nullable(),
  // Whether this participant has RSVPed for the entire recurring series
  rsvpForSeries: yup.boolean().optional().default(false),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});

/**
 * Full participant schema that extends the base schema with additional properties
 * that don't need to be denormalized.
 *
 * High-frequency fields (lastLocation, route, travelRoute) live on the
 * participantTelemetry document to avoid write contention.
 */
export const participantSchema = baseParticipantSchema.shape({
  // Navigation mode for travelRoute calculation (user preference, low-frequency)
  navigationMethod: yup
    .mixed<"driving" | "walking">()
    .oneOf(["driving", "walking"])
    .default("walking"),
  // APNs push token for this participant's iOS Live Activity (per-walk, per-device).
  // Written by the app while a Live Activity is running for the walk; read by
  // Functions to push live-activity updates. Cleared (null) when the activity ends.
  // Not denormalized onto the walk doc — kept on the subcollection participant doc.
  liveActivityPushToken: yup.string().nullable().default(null),
});

export type BaseParticipant = yup.InferType<typeof baseParticipantSchema>;
export type Participant = yup.InferType<typeof participantSchema>;
