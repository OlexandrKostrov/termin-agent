import { defineMachine } from '@termin/domain';

export const SESSION_PHASES = [
  'choosing_language',
  'intake',
  'confirming',
  'submitted',
  'cancelled',
] as const;
export type SessionPhase = (typeof SESSION_PHASES)[number];

/**
 * User-side session. The language choice comes first; everything after it
 * is in that language.
 *
 *   choosing_language ─► intake ⇄ confirming ─► submitted
 *          └──────────────┴──────────┴────────► cancelled
 *
 * `confirming → intake`: the user corrected something instead of confirming.
 * Confirmation is an explicit action, never inferred from free text.
 */
export const sessionMachine = defineMachine<SessionPhase>('session', 'choosing_language', {
  choosing_language: ['intake', 'cancelled'],
  intake: ['confirming', 'cancelled'],
  confirming: ['intake', 'submitted', 'cancelled'],
  submitted: [],
  cancelled: [],
});
