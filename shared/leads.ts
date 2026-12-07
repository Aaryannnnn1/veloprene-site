import { z } from "zod";

export const leadStatusValues = ["new", "contacted", "qualified", "closed"] as const;

export type LeadStatus = (typeof leadStatusValues)[number];

const requiredText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be ${max} characters or fewer`);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Value must be ${max} characters or fewer`)
    .optional()
    .transform(value => {
      if (value === undefined) return null;
      return value.length > 0 ? value : null;
    });

export const createLeadSchema = z
  .object({
    name: requiredText("Name", 255),
    email: z
      .string()
      .trim()
      .min(1, "Email is required")
      .max(320, "Email must be 320 characters or fewer")
      .email("A valid email is required"),
    company: requiredText("Company", 255),
    phone: optionalText(64),
    country: requiredText("Country", 120),
    application: requiredText("Application", 255),
    resin: optionalText(255),
    message: optionalText(4000),
  })
  .strict();

export const updateLeadStatusSchema = z
  .object({
    status: z.enum(leadStatusValues),
  })
  .strict();

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type UpdateLeadStatusInput = z.infer<typeof updateLeadStatusSchema>;
