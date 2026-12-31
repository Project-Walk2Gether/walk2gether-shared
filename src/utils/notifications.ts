export const WALK_REMINDERS_CHANNEL_ID = "walk-reminders" as const;
export const WALK_NOTIFICATIONS_CHANNEL_ID = "walk_notifications" as const;

/**
 * Notification category + action identifiers for the "Going / Can't make it"
 * quick-action buttons on walk invitation (and reminder) push notifications.
 *
 * Single source of truth shared by:
 *  - the Expo app, which registers the category via setNotificationCategoryAsync
 *  - the Cloud Functions, which set `categoryId` on the Expo push payload
 *  - the app's action handler, which branches on the action identifiers
 */
export const WALK_INVITE_CATEGORY_ID = "walk-invite-actions" as const;
export const WALK_INVITE_ACTION_GOING = "GOING" as const;
export const WALK_INVITE_ACTION_CANT = "CANT_MAKE_IT" as const;

/**
 * The buttons on the Thursday "are you walking this Sunday?" push and its
 * reminder. Both open the app: iOS suspends a backgrounded app before an answer
 * has reached the server, and it would only be saved the next time they opened
 * it, perhaps after answers had closed.
 */
export const SUNDAY_CHECKIN_CATEGORY_ID = "sunday-checkin-actions" as const;
export const SUNDAY_CHECKIN_ACTION_YES = "SUNDAY_YES" as const;
export const SUNDAY_CHECKIN_ACTION_SKIP = "SUNDAY_SKIP" as const;
