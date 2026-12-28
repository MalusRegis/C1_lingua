// Default settings. Every number from sections 2.5 and 2.6 of the brief is a setting.
export const DEFAULT_SETTINGS = Object.freeze({
  examDate: '2027-06-12',          // 'YYYY-MM-DD' or '' for none
  goalMinutes: 20,
  dayStartHour: 4,                 // a new day starts at 04:00
  gaps: [1, 3, 7, 14, 30],         // days; the last gap repeats
  masteryCredits: 5,
  firstTryCredits: 3,
  firstTryGapIndex: 3,             // 14 days
  spotCheckRate: 0.10,             // per month, of mastered items
  spotCheckRestartCredits: 3,
  stubbornAfter: 30,               // scheduled reviews without mastery
  stubbornRestDays: 7,
  examBufferDays: 2,               // never schedule later than this many days before the exam
  noNewItemsLastDays: 14,
  plans: {
    10: { review: 6, new: 2, grammar: 1, explaining: 1 },
    20: { review: 9, new: 5, grammar: 3, explaining: 3 },
  },
  startSeconds: { review: 10, new: 30, grammar: 30, explaining: 60 },
  overdueFactor: 1.5,
  audio: true,
  microphone: true,
});

export const SCHEMA_VERSION = 1;
