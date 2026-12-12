import * as yup from "yup";

/**
 * How a person asked for their name to appear: "family-first" (Li Hua) or
 * "given-first" (Hua Li). Always the person's own choice, never guessed from
 * the surname. Absent means they have not chosen: today's given-first rule
 * (and automatic family-first for names written wholly in CJK script) applies.
 *
 * Copied next to every denormalized name, because a short name cannot be
 * worked out from the string alone: "Li Hua" shortens to "Li" when given-first
 * and stays whole when family-first.
 */
export const NAME_ORDER_OPTIONS = ["family-first", "given-first"] as const;

export type NameOrder = (typeof NAME_ORDER_OPTIONS)[number];

export const nameOrderSchema = yup
  .mixed<NameOrder>()
  .oneOf([...NAME_ORDER_OPTIONS])
  .nullable()
  .optional();
