import type { Locale, Visit } from '@termin/domain';
import type { SlotViolationCode } from '@termin/policy';

export type VisitKind = Visit['kind'];

/**
 * Every fixed, user-facing text. Typed per locale: a missing key or a
 * missing locale is a compile error.
 *
 * Fixed texts are written by hand, not machine-translated at runtime. Facts
 * (dates, times, names) are inserted as already-formatted strings.
 */
export interface Messages {
  /** Endonym, shown on the language picker. */
  readonly languageName: string;
  readonly chooseLanguage: string;
  /** First thing the user hears: AI disclosure and what the agent will do. */
  readonly greeting: string;
  readonly translationFailed: string;
  /** Fallback clarifying questions, used when the agent's own question is unavailable. */
  readonly ask: {
    readonly when: string;
    readonly visitKind: string;
    readonly newPatient: string;
    readonly shareDetail: string;
  };
  readonly confirm: {
    readonly title: string;
    readonly dateRange: (from: string, to: string) => string;
    readonly singleDate: (date: string) => string;
    readonly earliest: (time: string) => string;
    readonly latest: (time: string) => string;
    readonly excludedWeekdays: (list: string) => string;
    readonly excludedDates: (list: string) => string;
    readonly visit: (kind: string) => string;
    readonly newPatient: string;
    readonly returningPatient: string;
    readonly detailWillSay: (german: string) => string;
    readonly detailMeaning: (meaning: string) => string;
    readonly detailNotShared: string;
    readonly unsupported: (list: string) => string;
    readonly question: string;
  };
  readonly visitKinds: Readonly<Record<VisitKind, string>>;
  readonly violations: Readonly<Record<SlotViolationCode, (arg: string) => string>>;
}

const en: Messages = {
  languageName: 'English',
  chooseLanguage: 'Choose your language',
  greeting:
    "Hello! I'm an AI assistant, not a person. I'll phone a doctor's practice in Germany for you, in German, and book an appointment. When would suit you, and what is the appointment for?",
  translationFailed: "Sorry, I couldn't translate that reliably. Could you say it in other words?",
  ask: {
    when: 'When would suit you? For example “next week, after 3 pm”.',
    visitKind:
      'What is the appointment for: a general consultation, check-up, acute problem, follow-up, vaccination or prescription?',
    newPatient: 'Have you been to this practice before?',
    shareDetail: 'May I tell the practice the reason for your visit, or should I keep it private?',
  },
  confirm: {
    title: 'Please check before I call:',
    dateRange: (from, to) => `Dates: ${from} – ${to}`,
    singleDate: (date) => `Date: ${date}`,
    earliest: (t) => `Start no earlier than ${t}`,
    latest: (t) => `Start no later than ${t}`,
    excludedWeekdays: (list) => `Excluded weekdays: ${list}`,
    excludedDates: (list) => `Excluded dates: ${list}`,
    visit: (kind) => `Appointment: ${kind}`,
    newPatient: 'This is your first visit to this practice',
    returningPatient: 'You have been to this practice before',
    detailWillSay: (de) => `I will say in German: “${de}”`,
    detailMeaning: (m) => `(meaning: ${m})`,
    detailNotShared: "I won't mention details of your health problem on the phone.",
    unsupported: (list) => `I can't take these wishes into account yet: ${list}`,
    question: 'Is everything correct? Shall I call?',
  },
  visitKinds: {
    general: 'general consultation',
    checkup: 'check-up',
    acute: 'acute problem',
    follow_up: 'follow-up',
    vaccination: 'vaccination',
    prescription: 'prescription',
  },
  violations: {
    INVALID_SLOT: () => 'the offered time could not be understood',
    IN_PAST: () => 'the time is in the past',
    BEFORE_RANGE: (from) => `it is before ${from}`,
    AFTER_RANGE: (to) => `it is after ${to}`,
    EXCLUDED_WEEKDAY: (day) => `you excluded ${day}`,
    EXCLUDED_DATE: (date) => `you excluded ${date}`,
    TOO_EARLY: (t) => `it starts before ${t}`,
    TOO_LATE: (t) => `it starts after ${t}`,
    PUBLIC_HOLIDAY: (name) => `it is a public holiday (${name}) – probably a misunderstanding`,
  },
};

const de: Messages = {
  languageName: 'Deutsch',
  chooseLanguage: 'Wählen Sie Ihre Sprache',
  greeting:
    'Hallo! Ich bin ein KI-Assistent, kein Mensch. Ich rufe für Sie bei einer Arztpraxis in Deutschland an und vereinbare einen Termin. Wann hätten Sie Zeit, und worum geht es bei dem Termin?',
  translationFailed:
    'Entschuldigung, das konnte ich nicht zuverlässig verarbeiten. Können Sie es anders formulieren?',
  ask: {
    when: 'Wann passt es Ihnen? Zum Beispiel „nächste Woche, nach 15 Uhr“.',
    visitKind:
      'Wofür ist der Termin: allgemeine Sprechstunde, Vorsorge, akutes Problem, Nachkontrolle, Impfung oder Rezept?',
    newPatient: 'Waren Sie schon einmal in dieser Praxis?',
    shareDetail:
      'Darf ich der Praxis den Grund Ihres Besuchs nennen, oder soll ich ihn für mich behalten?',
  },
  confirm: {
    title: 'Bitte prüfen Sie, bevor ich anrufe:',
    dateRange: (from, to) => `Zeitraum: ${from} – ${to}`,
    singleDate: (date) => `Datum: ${date}`,
    earliest: (t) => `Beginn frühestens um ${t} Uhr`,
    latest: (t) => `Beginn spätestens um ${t} Uhr`,
    excludedWeekdays: (list) => `Ausgeschlossene Wochentage: ${list}`,
    excludedDates: (list) => `Ausgeschlossene Tage: ${list}`,
    visit: (kind) => `Anlass: ${kind}`,
    newPatient: 'Sie sind zum ersten Mal in dieser Praxis',
    returningPatient: 'Sie waren schon in dieser Praxis',
    detailWillSay: (de) => `Ich sage am Telefon: „${de}“`,
    detailMeaning: (m) => `(Bedeutung: ${m})`,
    detailNotShared: 'Details zu Ihren Beschwerden nenne ich am Telefon nicht.',
    unsupported: (list) => `Diese Wünsche kann ich noch nicht berücksichtigen: ${list}`,
    question: 'Ist alles richtig? Soll ich anrufen?',
  },
  visitKinds: {
    general: 'allgemeine Sprechstunde',
    checkup: 'Vorsorgeuntersuchung',
    acute: 'akute Beschwerden',
    follow_up: 'Kontrolltermin',
    vaccination: 'Impfung',
    prescription: 'Rezept',
  },
  violations: {
    INVALID_SLOT: () => 'die angebotene Zeit war nicht verständlich',
    IN_PAST: () => 'der Termin liegt in der Vergangenheit',
    BEFORE_RANGE: (from) => `liegt vor diesem Datum: ${from}`,
    AFTER_RANGE: (to) => `liegt nach diesem Datum: ${to}`,
    EXCLUDED_WEEKDAY: (day) => `ausgeschlossener Wochentag: ${day}`,
    EXCLUDED_DATE: (date) => `ausgeschlossener Tag: ${date}`,
    TOO_EARLY: (t) => `beginnt vor ${t} Uhr`,
    TOO_LATE: (t) => `beginnt nach ${t} Uhr`,
    PUBLIC_HOLIDAY: (name) => `ist ein Feiertag (${name}) – vermutlich ein Missverständnis`,
  },
};

const es: Messages = {
  languageName: 'Español',
  chooseLanguage: 'Elija su idioma',
  greeting:
    '¡Hola! Soy un asistente de IA, no una persona. Llamaré por usted a una consulta médica en Alemania, en alemán, y pediré una cita. ¿Cuándo le viene bien y para qué es la cita?',
  translationFailed:
    'Lo siento, no he podido traducirlo de forma fiable. ¿Podría decirlo con otras palabras?',
  ask: {
    when: '¿Cuándo le viene bien? Por ejemplo, «la próxima semana, después de las 15:00».',
    visitKind:
      '¿Para qué es la cita: consulta general, chequeo, problema agudo, revisión, vacunación o receta?',
    newPatient: '¿Ha estado antes en esta consulta?',
    shareDetail:
      '¿Puedo decirle a la consulta el motivo de su visita, o prefiere que no lo mencione?',
  },
  confirm: {
    title: 'Por favor, compruébelo antes de que llame:',
    dateRange: (from, to) => `Fechas: ${from} – ${to}`,
    singleDate: (date) => `Fecha: ${date}`,
    earliest: (t) => `Comienzo no antes de las ${t}`,
    latest: (t) => `Comienzo no después de las ${t}`,
    excludedWeekdays: (list) => `Días de la semana excluidos: ${list}`,
    excludedDates: (list) => `Fechas excluidas: ${list}`,
    visit: (kind) => `Cita: ${kind}`,
    newPatient: 'Es la primera vez que acude a esta consulta',
    returningPatient: 'Ya ha estado en esta consulta',
    detailWillSay: (de) => `Diré en alemán: «${de}»`,
    detailMeaning: (m) => `(significa: ${m})`,
    detailNotShared: 'No mencionaré por teléfono los detalles de su problema de salud.',
    unsupported: (list) => `Todavía no puedo tener en cuenta estos deseos: ${list}`,
    question: '¿Está todo correcto? ¿Llamo?',
  },
  visitKinds: {
    general: 'consulta general',
    checkup: 'revisión preventiva',
    acute: 'problema agudo',
    follow_up: 'cita de seguimiento',
    vaccination: 'vacunación',
    prescription: 'receta',
  },
  violations: {
    INVALID_SLOT: () => 'no se entendió la hora ofrecida',
    IN_PAST: () => 'la hora ya ha pasado',
    BEFORE_RANGE: (from) => `es anterior a esta fecha: ${from}`,
    AFTER_RANGE: (to) => `es posterior a esta fecha: ${to}`,
    EXCLUDED_WEEKDAY: (day) => `día de la semana excluido: ${day}`,
    EXCLUDED_DATE: (date) => `fecha excluida: ${date}`,
    TOO_EARLY: (t) => `empieza antes de las ${t}`,
    TOO_LATE: (t) => `empieza después de las ${t}`,
    PUBLIC_HOLIDAY: (name) => `es festivo (${name}); probablemente un malentendido`,
  },
};

const fr: Messages = {
  languageName: 'Français',
  chooseLanguage: 'Choisissez votre langue',
  greeting:
    'Bonjour ! Je suis un assistant IA, pas une personne. Je vais appeler pour vous un cabinet médical en Allemagne, en allemand, et prendre rendez-vous. Quand êtes-vous disponible et quel est le motif du rendez-vous ?',
  translationFailed:
    "Désolé, je n'ai pas pu traduire cela de façon fiable. Pourriez-vous le dire autrement ?",
  ask: {
    when: 'Quand cela vous conviendrait-il ? Par exemple « la semaine prochaine, après 15 h ».',
    visitKind:
      'Pour quoi est le rendez-vous : consultation générale, bilan, problème aigu, suivi, vaccin ou ordonnance ?',
    newPatient: 'Êtes-vous déjà allé(e) dans ce cabinet ?',
    shareDetail:
      'Puis-je indiquer au cabinet le motif de votre visite, ou préférez-vous le garder pour vous ?',
  },
  confirm: {
    title: "Veuillez vérifier avant que j'appelle :",
    dateRange: (from, to) => `Dates : ${from} – ${to}`,
    singleDate: (date) => `Date : ${date}`,
    earliest: (t) => `Début au plus tôt à ${t}`,
    latest: (t) => `Début au plus tard à ${t}`,
    excludedWeekdays: (list) => `Jours exclus : ${list}`,
    excludedDates: (list) => `Dates exclues : ${list}`,
    visit: (kind) => `Rendez-vous : ${kind}`,
    newPatient: "C'est votre première visite dans ce cabinet",
    returningPatient: 'Vous avez déjà consulté dans ce cabinet',
    detailWillSay: (de) => `Je dirai en allemand : « ${de} »`,
    detailMeaning: (m) => `(signification : ${m})`,
    detailNotShared: 'Je ne mentionnerai pas les détails de votre problème de santé au téléphone.',
    unsupported: (list) => `Je ne peux pas encore tenir compte de ces souhaits : ${list}`,
    question: 'Tout est correct ? Dois-je appeler ?',
  },
  visitKinds: {
    general: 'consultation générale',
    checkup: 'bilan de santé',
    acute: 'problème aigu',
    follow_up: 'rendez-vous de suivi',
    vaccination: 'vaccination',
    prescription: 'ordonnance',
  },
  violations: {
    INVALID_SLOT: () => "l'horaire proposé n'a pas été compris",
    IN_PAST: () => "l'horaire est déjà passé",
    BEFORE_RANGE: (from) => `antérieur à cette date : ${from}`,
    AFTER_RANGE: (to) => `postérieur à cette date : ${to}`,
    EXCLUDED_WEEKDAY: (day) => `jour exclu : ${day}`,
    EXCLUDED_DATE: (date) => `date exclue : ${date}`,
    TOO_EARLY: (t) => `commence avant ${t}`,
    TOO_LATE: (t) => `commence après ${t}`,
    PUBLIC_HOLIDAY: (name) => `c'est un jour férié (${name}) – sans doute un malentendu`,
  },
};

const it: Messages = {
  languageName: 'Italiano',
  chooseLanguage: 'Scelga la lingua',
  greeting:
    "Salve! Sono un assistente IA, non una persona. Chiamerò per Lei uno studio medico in Germania, in tedesco, e prenoterò un appuntamento. Quando Le andrebbe bene e per che cosa è l'appuntamento?",
  translationFailed:
    'Mi scusi, non sono riuscito a tradurlo in modo affidabile. Può dirlo con altre parole?',
  ask: {
    when: 'Quando Le andrebbe bene? Per esempio «la prossima settimana, dopo le 15».',
    visitKind:
      "Per che cosa è l'appuntamento: visita generale, check-up, problema acuto, controllo, vaccinazione o ricetta?",
    newPatient: 'È già stato/a in questo studio?',
    shareDetail: 'Posso dire allo studio il motivo della visita, o preferisce non dirlo?',
  },
  confirm: {
    title: 'Per favore controlli prima che io chiami:',
    dateRange: (from, to) => `Date: ${from} – ${to}`,
    singleDate: (date) => `Data: ${date}`,
    earliest: (t) => `Inizio non prima delle ${t}`,
    latest: (t) => `Inizio non dopo le ${t}`,
    excludedWeekdays: (list) => `Giorni esclusi: ${list}`,
    excludedDates: (list) => `Date escluse: ${list}`,
    visit: (kind) => `Appuntamento: ${kind}`,
    newPatient: 'È la prima volta che va in questo studio',
    returningPatient: 'Conosce già questo studio',
    detailWillSay: (de) => `In tedesco dirò: «${de}»`,
    detailMeaning: (m) => `(significato: ${m})`,
    detailNotShared: 'Al telefono non menzionerò i dettagli del Suo problema di salute.',
    unsupported: (list) => `Non posso ancora tenere conto di questi desideri: ${list}`,
    question: 'È tutto corretto? Posso chiamare?',
  },
  visitKinds: {
    general: 'visita generale',
    checkup: 'controllo preventivo',
    acute: 'problema acuto',
    follow_up: 'visita di controllo',
    vaccination: 'vaccinazione',
    prescription: 'ricetta',
  },
  violations: {
    INVALID_SLOT: () => "l'orario proposto non è stato compreso",
    IN_PAST: () => "l'orario è già passato",
    BEFORE_RANGE: (from) => `precedente a questa data: ${from}`,
    AFTER_RANGE: (to) => `successivo a questa data: ${to}`,
    EXCLUDED_WEEKDAY: (day) => `giorno escluso: ${day}`,
    EXCLUDED_DATE: (date) => `data esclusa: ${date}`,
    TOO_EARLY: (t) => `inizia prima delle ${t}`,
    TOO_LATE: (t) => `inizia dopo le ${t}`,
    PUBLIC_HOLIDAY: (name) => `è un giorno festivo (${name}): probabilmente un malinteso`,
  },
};

const pl: Messages = {
  languageName: 'Polski',
  chooseLanguage: 'Wybierz język',
  greeting:
    'Dzień dobry! Jestem asystentem AI, a nie człowiekiem. Zadzwonię w Twoim imieniu do gabinetu lekarskiego w Niemczech, po niemiecku, i umówię wizytę. Kiedy masz czas i czego dotyczy wizyta?',
  translationFailed:
    'Przepraszam, nie udało mi się tego wiarygodnie przetłumaczyć. Czy możesz powiedzieć to inaczej?',
  ask: {
    when: 'Kiedy ci pasuje? Na przykład „w przyszłym tygodniu, po 15:00”.',
    visitKind:
      'W jakiej sprawie jest wizyta: konsultacja ogólna, badanie kontrolne, nagły problem, wizyta kontrolna, szczepienie czy recepta?',
    newPatient: 'Czy byłeś już w tej przychodni?',
    shareDetail: 'Czy mogę podać przychodni powód wizyty, czy wolisz zachować go dla siebie?',
  },
  confirm: {
    title: 'Sprawdź, proszę, zanim zadzwonię:',
    dateRange: (from, to) => `Daty: ${from} – ${to}`,
    singleDate: (date) => `Data: ${date}`,
    earliest: (t) => `Początek nie wcześniej niż o ${t}`,
    latest: (t) => `Początek nie później niż o ${t}`,
    excludedWeekdays: (list) => `Wykluczone dni tygodnia: ${list}`,
    excludedDates: (list) => `Wykluczone daty: ${list}`,
    visit: (kind) => `Wizyta: ${kind}`,
    newPatient: 'To Twoja pierwsza wizyta w tym gabinecie',
    returningPatient: 'Leczysz się już w tym gabinecie',
    detailWillSay: (de) => `Po niemiecku powiem: „${de}”`,
    detailMeaning: (m) => `(znaczenie: ${m})`,
    detailNotShared: 'Przez telefon nie podam szczegółów Twojego problemu zdrowotnego.',
    unsupported: (list) => `Tych życzeń nie mogę jeszcze uwzględnić: ${list}`,
    question: 'Czy wszystko się zgadza? Mam zadzwonić?',
  },
  visitKinds: {
    general: 'wizyta ogólna',
    checkup: 'badanie profilaktyczne',
    acute: 'nagła dolegliwość',
    follow_up: 'wizyta kontrolna',
    vaccination: 'szczepienie',
    prescription: 'recepta',
  },
  violations: {
    INVALID_SLOT: () => 'nie udało się zrozumieć proponowanej godziny',
    IN_PAST: () => 'ten termin już minął',
    BEFORE_RANGE: (from) => `przypada przed datą: ${from}`,
    AFTER_RANGE: (to) => `przypada po dacie: ${to}`,
    EXCLUDED_WEEKDAY: (day) => `wykluczony dzień tygodnia: ${day}`,
    EXCLUDED_DATE: (date) => `wykluczona data: ${date}`,
    TOO_EARLY: (t) => `zaczyna się przed ${t}`,
    TOO_LATE: (t) => `zaczyna się po ${t}`,
    PUBLIC_HOLIDAY: (name) => `to dzień ustawowo wolny (${name}) – pewnie nieporozumienie`,
  },
};

const uk: Messages = {
  languageName: 'Українська',
  chooseLanguage: 'Оберіть мову',
  greeting:
    'Вітаю! Я асистент зі штучним інтелектом, а не людина. Я зателефоную за вас до лікарської практики в Німеччині німецькою мовою та запишу вас на прийом. Коли вам зручно і з якого питання прийом?',
  translationFailed:
    'Вибачте, мені не вдалося надійно це перекласти. Чи могли б ви сказати це іншими словами?',
  ask: {
    when: 'Коли вам зручно? Наприклад, «наступного тижня, після 15:00».',
    visitKind:
      'Для чого запис: загальна консультація, профогляд, гостра проблема, повторний огляд, щеплення чи рецепт?',
    newPatient: 'Ви вже бували в цій практиці?',
    shareDetail: 'Чи можу я назвати практиці причину візиту, чи краще не згадувати її?',
  },
  confirm: {
    title: 'Будь ласка, перевірте перед дзвінком:',
    dateRange: (from, to) => `Дати: ${from} – ${to}`,
    singleDate: (date) => `Дата: ${date}`,
    earliest: (t) => `Початок не раніше ніж о ${t}`,
    latest: (t) => `Початок не пізніше ніж о ${t}`,
    excludedWeekdays: (list) => `Виключені дні тижня: ${list}`,
    excludedDates: (list) => `Виключені дати: ${list}`,
    visit: (kind) => `Прийом: ${kind}`,
    newPatient: 'Ви вперше звертаєтеся до цієї практики',
    returningPatient: 'Ви вже лікувалися в цій практиці',
    detailWillSay: (de) => `Німецькою я скажу: «${de}»`,
    detailMeaning: (m) => `(означає: ${m})`,
    detailNotShared: "Подробиць вашої проблеми зі здоров'ям я телефоном не повідомлятиму.",
    unsupported: (list) => `Ці побажання я поки не можу врахувати: ${list}`,
    question: 'Усе правильно? Телефонувати?',
  },
  visitKinds: {
    general: 'загальна консультація',
    checkup: 'профілактичний огляд',
    acute: 'гостра проблема',
    follow_up: 'контрольний прийом',
    vaccination: 'щеплення',
    prescription: 'рецепт',
  },
  violations: {
    INVALID_SLOT: () => 'не вдалося зрозуміти запропонований час',
    IN_PAST: () => 'цей час уже минув',
    BEFORE_RANGE: (from) => `раніше за дату: ${from}`,
    AFTER_RANGE: (to) => `пізніше за дату: ${to}`,
    EXCLUDED_WEEKDAY: (day) => `виключений день тижня: ${day}`,
    EXCLUDED_DATE: (date) => `виключена дата: ${date}`,
    TOO_EARLY: (t) => `починається раніше ${t}`,
    TOO_LATE: (t) => `починається пізніше ${t}`,
    PUBLIC_HOLIDAY: (name) => `це державне свято (${name}) – мабуть, непорозуміння`,
  },
};

export const CATALOG: Readonly<Record<Locale, Messages>> = { de, en, es, fr, it, pl, uk };

export function messages(locale: Locale): Messages {
  return CATALOG[locale];
}
