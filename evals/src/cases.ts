import type { Constraints, Locale, Visit } from '@termin/domain';

/** Monday, 21 December 2026, Berlin. Fixed so cassettes and dates are reproducible. */
export const EVAL_NOW = '2026-12-21T09:00:00+01:00';

export interface Expected {
  readonly constraints: Constraints;
  readonly visit: Pick<Visit, 'kind' | 'newPatient' | 'shareDetail'> & {
    readonly hasDetail: boolean;
  };
  /** Wishes the schema can't express; at least this many must surface. */
  readonly minUnsupported: number;
}

export interface EvalCase {
  readonly id: string;
  readonly scenario: string;
  readonly locale: Locale;
  /** The simulated user's turns, sent in order regardless of the agent's questions. */
  readonly turns: readonly string[];
  readonly expected: Expected;
}

const NEXT_WEEK = { from: '2026-12-28', to: '2027-01-03' };

interface Scenario {
  readonly id: string;
  readonly expected: Expected;
  readonly turns: Readonly<Record<Locale, readonly string[]>>;
}

const SCENARIOS: readonly Scenario[] = [
  {
    id: 'one-shot',
    expected: {
      constraints: {
        dateRange: NEXT_WEEK,
        earliestStart: '15:00',
        excludedWeekdays: [3],
        excludedDates: [],
      },
      visit: { kind: 'general', newPatient: false, shareDetail: false, hasDetail: false },
      minUnsupported: 0,
    },
    turns: {
      de: [
        'Allgemeine Sprechstunde bei meinem Hausarzt, nächste Woche nach 15:00 Uhr, aber nicht am Mittwoch. Ich war schon einmal dort.',
      ],
      en: [
        "A general consultation with my GP next week after 15:00, but not on Wednesday. I've been there before.",
      ],
      es: [
        'Una consulta general con mi médico de cabecera la próxima semana después de las 15:00, pero no el miércoles. Ya he estado allí.',
      ],
      fr: [
        "Une consultation générale chez mon médecin traitant la semaine prochaine après 15:00, mais pas le mercredi. J'y suis déjà allé.",
      ],
      it: [
        'Una visita generale dal mio medico di base la prossima settimana dopo le 15:00, ma non il mercoledì. Ci sono già stato.',
      ],
      pl: [
        'Konsultacja ogólna u mojego lekarza rodzinnego w przyszłym tygodniu po 15:00, ale nie w środę. Byłem tam już wcześniej.',
      ],
      uk: [
        'Загальна консультація в мого сімейного лікаря наступного тижня після 15:00, але не в середу. Я вже був там раніше.',
      ],
    },
  },
  {
    id: 'weeks-ahead-mornings',
    expected: {
      constraints: {
        dateRange: { from: '2027-01-04', to: '2027-01-10' },
        latestStart: '12:00',
        excludedWeekdays: [],
        excludedDates: [],
      },
      visit: { kind: 'checkup', newPatient: true, shareDetail: false, hasDetail: false },
      minUnsupported: 0,
    },
    turns: {
      de: ['Ich brauche einen Check-up in zwei Wochen, nur vormittags. Ich bin neu in der Praxis.'],
      en: ["I need a check-up in two weeks, mornings only. I'm a new patient there."],
      es: [
        'Necesito un chequeo dentro de dos semanas, solo por la mañana. Soy paciente nuevo allí.',
      ],
      fr: [
        "J'ai besoin d'un bilan de santé dans deux semaines, uniquement le matin. Je suis un nouveau patient.",
      ],
      it: ['Ho bisogno di un check-up tra due settimane, solo di mattina. Sono un nuovo paziente.'],
      pl: [
        'Potrzebuję check-upu za dwa tygodnie, tylko przed południem. Jestem tam nowym pacjentem.',
      ],
      uk: ['Мені потрібен профогляд через два тижні, тільки зранку. Я там новий пацієнт.'],
    },
  },
  {
    id: 'two-turns',
    expected: {
      constraints: {
        dateRange: { from: '2026-12-21', to: '2026-12-27' },
        earliestStart: '16:30',
        excludedWeekdays: [],
        excludedDates: [],
      },
      visit: { kind: 'vaccination', newPatient: false, shareDetail: false, hasDetail: false },
      minUnsupported: 0,
    },
    turns: {
      de: ['Ich brauche eine Impfung.', 'Diese Woche nach 16:30 Uhr. Ich bin dort schon Patient.'],
      en: ['I need a vaccination.', "This week after 16:30. I'm already a patient there."],
      es: ['Necesito una vacuna.', 'Esta semana después de las 16:30. Ya soy paciente allí.'],
      fr: ["J'ai besoin d'un vaccin.", 'Cette semaine après 16:30. Je suis déjà patient là-bas.'],
      it: [
        'Ho bisogno di una vaccinazione.',
        'Questa settimana dopo le 16:30. Sono già paziente lì.',
      ],
      pl: ['Potrzebuję szczepienia.', 'W tym tygodniu po 16:30. Jestem już tam pacjentem.'],
      uk: ['Мені потрібне щеплення.', 'Цього тижня після 16:30. Я вже пацієнт там.'],
    },
  },
  {
    id: 'reason-shared',
    expected: {
      constraints: { dateRange: NEXT_WEEK, excludedWeekdays: [], excludedDates: [] },
      visit: { kind: 'acute', newPatient: true, shareDetail: true, hasDetail: true },
      minUnsupported: 0,
    },
    turns: {
      de: [
        'Ich habe seit drei Tagen Halsschmerzen und brauche nächste Woche einen Termin, egal wann. Ich bin zum ersten Mal dort. Sie dürfen der Praxis den Grund sagen.',
      ],
      en: [
        "I've had a sore throat for three days and need an appointment next week, any time. It's my first visit there. You may tell the practice the reason.",
      ],
      es: [
        'Tengo dolor de garganta desde hace tres días y necesito una cita la próxima semana, a cualquier hora. Es mi primera visita. Puede decirle a la consulta el motivo.',
      ],
      fr: [
        "J'ai mal à la gorge depuis trois jours et j'ai besoin d'un rendez-vous la semaine prochaine, à n'importe quelle heure. C'est ma première visite. Vous pouvez dire le motif au cabinet.",
      ],
      it: [
        'Ho mal di gola da tre giorni e mi serve un appuntamento la prossima settimana, a qualsiasi ora. È la mia prima visita. Può dire allo studio il motivo.',
      ],
      pl: [
        'Od trzech dni boli mnie gardło i potrzebuję wizyty w przyszłym tygodniu, o dowolnej porze. To moja pierwsza wizyta tam. Możesz podać przychodni powód.',
      ],
      uk: [
        'У мене три дні болить горло, і мені потрібен запис наступного тижня, у будь-який час. Я там уперше. Ви можете назвати практиці причину.',
      ],
    },
  },
  {
    id: 'date-window-unsupported',
    expected: {
      constraints: {
        dateRange: { from: '2027-01-07', to: '2027-01-07' },
        earliestStart: '09:00',
        latestStart: '11:00',
        excludedWeekdays: [],
        excludedDates: [],
      },
      visit: { kind: 'follow_up', newPatient: false, shareDetail: false, hasDetail: false },
      minUnsupported: 1,
    },
    turns: {
      de: [
        'Eine Nachkontrolle am 7. Januar zwischen 9 und 11 Uhr, wenn möglich bei Dr. Weber. Ich bin dort schon Patient.',
      ],
      en: [
        "A follow-up on 7 January between 9 and 11, with Dr. Weber if possible. I'm already a patient there.",
      ],
      es: [
        'Una revisión el 7 de enero entre las 9 y las 11, con el Dr. Weber si es posible. Ya soy paciente allí.',
      ],
      fr: [
        'Un rendez-vous de suivi le 7 janvier entre 9 et 11 heures, avec le Dr Weber si possible. Je suis déjà patient là-bas.',
      ],
      it: [
        'Una visita di controllo il 7 gennaio tra le 9 e le 11, possibilmente con il Dr. Weber. Sono già paziente lì.',
      ],
      pl: [
        'Wizyta kontrolna 7 stycznia między 9 a 11, jeśli to możliwe u dr. Webera. Jestem już tam pacjentem.',
      ],
      uk: [
        'Повторний огляд 7 січня між 9 і 11, якщо можливо, у доктора Вебера. Я вже пацієнт там.',
      ],
    },
  },
];

export const CASES: readonly EvalCase[] = SCENARIOS.flatMap((s) =>
  (Object.keys(s.turns) as Locale[]).map((locale) => ({
    id: `${s.id}.${locale}`,
    scenario: s.id,
    locale,
    turns: s.turns[locale],
    expected: s.expected,
  })),
);
