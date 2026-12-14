import * as yup from "yup";
import { objectOf } from "../utils/objectOf";
import { nameOrderSchema } from "./nameOrder";
import { timestampSchema } from "./utils/timestamp";

export const FRIEND_TAG_OPTIONS = [
  "just-met",
  "close-friends",
  "regular-walkers",
  "family",
] as const;

export type FriendTag = (typeof FRIEND_TAG_OPTIONS)[number];

export const FRIEND_TAG_LABELS: Record<FriendTag, string> = {
  "just-met": "Just met",
  "close-friends": "Close friends",
  "regular-walkers": "Regular walkers",
  family: "Family",
};

export const FRIENDSHIP_STATUS_OPTIONS = ["requested", "accepted", "introduced"] as const;

export type FriendshipStatus = (typeof FRIENDSHIP_STATUS_OPTIONS)[number];

export const friendshipSchema = yup.object({
  id: yup.string(),
  uids: yup
    .array()
    .of(yup.string().required())
    .required()
    .min(2, "A friendship must have 2 users")
    .max(2, "A friendship cannot have more than 2 users")
    .test("unique-uids", "User IDs must be unique in a friendship", (uids) => {
      if (!uids) return true;
      const uniqueUids = [...new Set(uids)];
      return uniqueUids.length === uids.length;
    })
    .test(
      "different-users",
      "Cannot create a friendship with yourself",
      (uids) => {
        if (!uids || uids.length !== 2) return true;
        return uids[0] !== uids[1];
      },
    ),
  status: yup
    .string()
    .oneOf(FRIENDSHIP_STATUS_OPTIONS)
    .required()
    .default("accepted"),
  // Simplified schema specifically for friendship user data
  userDataByUid: objectOf(
    yup.object({
      name: yup.string().nullable().defined(),
      nameOrder: nameOrderSchema,
      profilePicUrl: yup.string().nullable(),
      _isSettingUp: yup.boolean().optional(),
    }),
  ),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
  createdByUid: yup.string().required(),
  acceptedAt: timestampSchema.nullable().defined(),
  rejectedAt: timestampSchema.nullable().defined(),
  shouldNotify: yup.boolean().required().default(false),
  notificationSentAt: timestampSchema.nullable().defined(),
  deletedAt: timestampSchema.nullable().defined(),
  deletedByUid: yup.string().optional(),
  reportedAt: timestampSchema.nullable().defined(),
  reportedByUid: yup.string().optional(),
  reportReason: yup.string().optional(),
  lastMessageAt: timestampSchema.nullable().defined(),
  lastMessagePreview: yup.string().optional(),
  totalMilesWalked: yup.number(),
  // NOTE: steps walked together live in sharedSteps/{pairId} (see
  // sharedSteps.ts), keyed by pair rather than friendship so counts accrue
  // between users who aren't friends yet.
  introductionId: yup.string().nullable().optional(),
  introReason: yup.string().nullable().optional(),
  introducedByName: yup.string().nullable().optional(),
  // Tags are stored per-user, keyed by uid
  tagsByUid: objectOf(
    yup.array().of(yup.string().oneOf(FRIEND_TAG_OPTIONS).required()).defined(),
  ).optional(),
  // Per-user switch for auto-matching within THIS friendship, keyed by uid.
  // Default true everywhere: absent (or an absent key) means enabled; only an
  // explicit `false` excludes the pair from that user's friend matching. Only
  // meaningful for users whose user-level friendMatchingEnabled is on.
  matchingEnabledByUid: objectOf(yup.boolean().defined()).optional(),
});

export type Friendship = yup.InferType<typeof friendshipSchema>;
