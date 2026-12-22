import { z } from "zod";

// Labels are local metadata. Only the existing ASCII name is used for paths and references.
export const displayNameSchema = z.string().refine(
  (value) => /[^\s\p{Cf}]/u.test(value) && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]/u.test(value),
  "Use a nonempty single-line display name without control characters."
);
