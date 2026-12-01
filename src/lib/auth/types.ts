import { z } from "zod";

// The CSP has no 'unsafe-eval'; without this zod probes `new Function` and logs a violation.
z.config({ jitless: true });

export type Role = "staff" | "manager";

export const myContextSchema = z.object({
  user_id: z.string(),
  username: z.string(),
  name: z.string(),
  role: z.enum(["staff", "manager"]),
  password_change_recommended: z.boolean(),
  today: z.string(),
  window_start: z.string(),
  // Contexts cached before this field existed still parse.
  company_name: z.string().nullable().default(null),
  accounts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      is_default: z.boolean(),
    }),
  ),
});

export type MyContext = z.infer<typeof myContextSchema>;
