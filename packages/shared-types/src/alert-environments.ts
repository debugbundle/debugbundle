import { z } from "zod";

export const AlertEnvironmentsSchema = z.array(z.string().trim().min(1).max(120)).max(25);
