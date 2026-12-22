import { z } from "zod";
import { displayNameSchema } from "./displayName.js";

export const projectFrontmatterSchema = z.object({
  name: z.string().min(1),
  display_name: displayNameSchema.optional(),
  description: z.string().default(""),
  max_tokens: z.number().int().positive().default(500),
  tags: z.array(z.string()).default([])
});

export type ProjectFrontmatter = z.infer<typeof projectFrontmatterSchema>;

export type ProjectDocument = {
  data: ProjectFrontmatter;
  body: string;
  raw: string;
};
