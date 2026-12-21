import { z } from 'zod';

export const VISIT_KINDS = [
  'general',
  'checkup',
  'acute',
  'follow_up',
  'vaccination',
  'prescription',
] as const;

/**
 * What the LLM extracts from the (German) conversation. It holds relative
 * expressions ("next week") and raw strings, never computed dates: date
 * arithmetic happens in `resolveDraft`, in code. Plain shapes only (nullable,
 * no refinements): this is sent to the provider as JSON Schema, and
 * everything is validated afterwards.
 */
export const draftSchema = z.object({
  when: z.object({
    kind: z.enum(['unknown', 'this_week', 'next_week', 'in_weeks', 'date_range', 'single_date']),
    /** For `in_weeks`: 2 = the week after next. */
    weeks: z.number().int().nullable(),
    /** YYYY-MM-DD, only for explicit calendar dates the user named. */
    from: z.string().nullable(),
    to: z.string().nullable(),
    date: z.string().nullable(),
  }),
  /** HH:mm, 24h. */
  earliestStart: z.string().nullable(),
  latestStart: z.string().nullable(),
  /** ISO weekdays, 1 = Monday. */
  excludedWeekdays: z.array(z.number().int()),
  excludedDates: z.array(z.string()),
  visitKind: z.enum(VISIT_KINDS).nullable(),
  newPatient: z.boolean().nullable(),
  /** Reason for the visit, in German, close to the user's words. */
  detailDe: z.string().nullable(),
  /** Whether the user allowed telling the practice the reason; null = not asked yet. */
  shareDetail: z.boolean().nullable(),
  /** Verbatim quotes of wishes the fields above cannot express. */
  unsupported: z.array(z.string()),
  /** The next clarifying question in German, or null when nothing is missing. */
  questionDe: z.string().nullable(),
});
export type Draft = z.infer<typeof draftSchema>;

export const EMPTY_DRAFT: Draft = {
  when: { kind: 'unknown', weeks: null, from: null, to: null, date: null },
  earliestStart: null,
  latestStart: null,
  excludedWeekdays: [],
  excludedDates: [],
  visitKind: null,
  newPatient: null,
  detailDe: null,
  shareDetail: null,
  unsupported: [],
  questionDe: null,
};
