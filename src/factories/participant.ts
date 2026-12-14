import { Participant } from "../schemas/participant";
import { UserData } from "../schemas/userData";

export interface ParticipantFromUserOptions {
  userId: string;
  user: UserData;
  displayNameOverride?: string;
  profilePicUrlOverride?: string | null;
  sourceType: "requested" | "invited" | "walk-creator";
  status?: "pending" | "on-the-way" | "arrived";
  acceptedAt?: unknown | null; // Can be Timestamp or Date
  navigationMethod?: "driving" | "walking";
  meetupType?: "inPerson" | "remote";
  // Used to determine isLocationShared for group walks based on user preference
  walkType?: "friends" | "group";
  allowLocationSharingForGroupWalks?: boolean | null;
}

/**
 * Creates a Participant object from UserData
 * This ensures consistent participant creation across the app
 */
export function participantFromUser(
  options: ParticipantFromUserOptions,
): Omit<Participant, "createdAt" | "updatedAt"> {
  const {
    userId,
    user,
    displayNameOverride,
    profilePicUrlOverride,
    sourceType,
    status = "pending",
    acceptedAt = null,
    navigationMethod = "walking",
    meetupType = "inPerson", // Default to inPerson if not specified
    walkType,
    allowLocationSharingForGroupWalks,
  } = options;

  // On a group walk, location is shared only on a clear yes: someone who never
  // answered (null/undefined) is not shared. Friend walks share by default.
  const isLocationShared =
    walkType === "group" ? allowLocationSharingForGroupWalks === true : true;

  // Get timezone from user data or use browser/system default
  const timezone =
    user.timezone ||
    (typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : "UTC");

  return {
    userUid: userId,
    displayName: displayNameOverride || user.name || "Anonymous",
    nameOrder: user.nameOrder ?? null,
    photoURL: profilePicUrlOverride ?? user.profilePicUrl ?? null,
    aboutMe: user.aboutMe || undefined,
    includeAboutMeInIntroductions: user.includeAboutMeInIntroductions ?? false,
    timezone,
    availability: user.availability,
    status,
    sourceType,
    notifiedEstimatedArrivalTime: null,
    acceptedAt: acceptedAt || null,
    interestExpressedAt: null,
    deniedAt: null,
    cancelledAt: null,
    respondedToDate: null,
    statusUpdatedAt: null,
    suggestedDepartureTime: null,
    suggestedDepartureNotificationSentAt: null,
    hiddenAt: null,
    chosenLocationOptionId: undefined,
    isLocationShared,
    isPending: false,
    eta: null,
    roomDoc: null,
    matchedWithUserIds: [],
    connectionRequests: {},
    declinedConnectionRequestFromUids: [],
    selfieUrl: null,
    polaroidUrl: null,
    rsvpForSeries: false,
    lastLocation: undefined,
    currentLocation: user.currentLocation ?? null,
    route: null,
    navigationMethod,
    meetupType,
    liveActivityPushToken: null,
  } as Omit<Participant, "createdAt" | "updatedAt">;
}
