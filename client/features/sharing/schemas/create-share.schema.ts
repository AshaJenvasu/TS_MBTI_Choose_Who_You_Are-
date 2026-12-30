import { z } from "zod";

/** The answer of POST /api/share, 201 and 200 alike. */
export const CreateShareResponse = z.object({ shareToken: z.uuid() });

export type CreateShareResponse = z.infer<typeof CreateShareResponse>;
