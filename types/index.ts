import type { MAFIA_OPTIONAL_ROLES } from "@/constants/mafia";

export interface WDQuestion {
  q: string;
  options: string[];
  a: string;
}

// أنواع بيانات دول لعبة السيطرة على العالم (مبدئي)
export interface WDCountry {
  id: string;
  geoId: string;
  name: string;
  isActive: boolean;
  isChallenge: boolean;
  owner: 1 | 2 | null;
  lastOwner: 1 | 2 | null;
  value: number;
  originalValue: number;
  activeQuestion?: WDQuestion | null; 
  questions: WDQuestion[];
  forbiddenFor?: number[];
  isStolen?: boolean;
  wasOwnedBefore?: boolean;
}

export interface CWQuestion {
  q: string;
  options?: string[];
  a: string;
}

// ---------------------------------------------------------------
// أنواع بيانات لعبة تحدي الفئات (quiz-grid)
// مكتوبة يدوياً لتطابق ملف supabase/migrations/0001_quiz_grid.sql
// ---------------------------------------------------------------

export type QuizPoints = 200 | 400 | 600;
export type QuizTeam = 1 | 2;
export type QuizGameState = "setup" | "board" | "question" | "answer" | "gameOver";

/** مفاتيح وسائل المساعدة الستّ — التعريف الكامل لكل واحدة في constants/quiz-grid.ts */
export type QuizLifelineKey = "call" | "pit" | "rest" | "double" | "extraTurn" | "audience";

export interface QuizCategory {
  id: string;
  slug: string;
  name_ar: string;
  is_active: boolean;
  /** مسار صورة الفئة في bucket التخزين الخاص، أو null إن لم تُرفع صورة */
  image_path: string | null;
  image_alt: string | null;
  created_at?: string;
}

export interface QuizQuestion {
  id: string;
  category_id: string;
  external_ref: string | null;
  question_text: string;
  answer_text: string;
  points: QuizPoints;
  question_image: string | null;
  question_image_alt: string | null;
  answer_image: string | null;
  answer_image_alt: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

// صف الغرفة — يُبث عبر Realtime لأجهزة اللاعبين، لذلك لا يحتوي على
// أي نص سؤال أو إجابة بشكل مقصود.
export interface QuizRoom {
  room_code: string;
  host_user_id: string | null;
  game_state: QuizGameState;
  t1_name: string;
  t2_name: string;
  t1_score: number;
  t2_score: number;
  turn: QuizTeam;
  /** الوسائل الثلاث التي اختارها كل فريق عند الإعداد (من أصل 6) */
  t1_lifelines: QuizLifelineKey[];
  t2_lifelines: QuizLifelineKey[];
  /** الوسائل التي استُخدمت بالفعل — كل وسيلة تُستخدم مرة واحدة في المباراة */
  t1_lifelines_used: QuizLifelineKey[];
  t2_lifelines_used: QuizLifelineKey[];
  active_cell_id: string | null;
  is_question_revealed: boolean;
  call_friend_active: boolean;
  pit_active_team: QuizTeam | null;
  /** الفريق الذي فعّل "مضاعفة" لهذا السؤال، إن وُجد */
  double_active_team: QuizTeam | null;
  /** الفريق الذي فعّل "دور إضافي" لهذا السؤال، إن وُجد */
  extra_turn_team: QuizTeam | null;
  /** هل "استشارة الجمهور" مُفعّلة الآن؟ إعلان فقط، بلا أثر على النقاط */
  audience_active: boolean;
  /**
   * اللاعب الممنوع من الإجابة. يُفعَّل عبر "استريح" من الفريق المنتظر،
   * ويستهدف لاعباً في الفريق صاحب الدور (المُجيب).
   */
  rest_target_player_id: string | null;
  question_deadline_at: string | null;
  is_timer_running: boolean;
  /** مدة كل سؤال بالثواني — يختارها الحكم في شاشة الإعداد (15-300) */
  timer_seconds: number;
  winner_team: 0 | 1 | 2 | null;
  ended_at: string | null;
  created_at?: string;
  updated_at?: string;
}

// خلية من لوحة الـ 36 — لقطة ثابتة تُسحب مرة واحدة عند بداية الجلسة
export interface QuizSessionCell {
  id: string;
  room_code: string;
  question_id: string | null;
  column_index: number;
  row_index: number;
  category_id: string | null;
  category_name_ar: string;
  points: QuizPoints;
  question_text: string;
  answer_text: string;
  question_image: string | null;
  question_image_alt: string | null;
  answer_image: string | null;
  answer_image_alt: string | null;
  status: "available" | "consumed";
  awarded_team: QuizTeam | null;
}

// نسخة الخلية الآمنة للوحة: بدون نص السؤال أو الإجابة
export type QuizBoardCell = Pick<
  QuizSessionCell,
  "id" | "column_index" | "row_index" | "category_name_ar" | "points" | "status" | "awarded_team"
>;

/**
 * خلية مُجهَّزة لجهاز الحكم: تحتوي نص وصورة السؤال (رابط موقّع) لكنها
 * لا تحتوي أي شيء متعلق بالإجابة إطلاقاً. تُبنى في شاشة الإعداد وتُخزَّن
 * في ذاكرة المتصفح، فيصبح فتح السؤال فورياً بلا أي اتصال بالسيرفر.
 */
export interface QuizPreparedCell {
  id: string;
  column_index: number;
  row_index: number;
  category_id: string;
  category_name_ar: string;
  points: QuizPoints;
  question_text: string;
  question_image_url: string | null;
  question_image_alt: string | null;
}

export interface QuizSessionPlayer {
  id: string;
  room_code: string;
  device_id: string;
  display_name: string;
  team: QuizTeam;
  joined_at?: string;
}
// ---------------------------------------------------------------
// لعبة المافيا
// الأدوار نفسها ما تنحفظ في أي نوع عام يُبث للأجهزة — شوف
// supabase/migrations/0004_mafia.sql و actions/mafia.ts
// ---------------------------------------------------------------

/**
 * الفئات الإضافية: من قائمتها نفسها (MAFIA_OPTIONAL_ROLES بـ constants/mafia.ts) — فئة جديدة تنضاف هناك بس،
 * ومنها يتحدد النوع هنا وتحقق الإعدادات (lib/schemas.ts) والحد الأعلى لعددها
 */
export type MafiaOptionalRole = (typeof MAFIA_OPTIONAL_ROLES)[number];

export type MafiaRole = "mafia" | "detective" | "doctor" | "citizen" | MafiaOptionalRole;

export type MafiaNightStep = "doctor" | "mafia" | "detective" | "magician" | "journalist" | "suicide" | "silencer" | "agent";

export type MafiaPhase =
  | "lobby"
  | "reveal"
  | "night_act"
  | "night_done"
  | "morning"
  | "discussion"
  | "voting"
  | "vote_result"
  | "ended"
  /** المنشئ فتح غرفة جديدة بكود جديد — اللاعبين ينتقلون لها */
  | "closed";

/** الفريق (والفائز): المافيا، أو المدينة، أو الجوكر (لحاله — يفوز لو طلّعوه بالتصويت) */
export type MafiaTeam = "mafia" | "town" | "joker";

/** نمط اللعب: حماسي = كل فئة تصحى بدورها، سريع = الكل يختار بنفس الوقت */
export type MafiaMode = "hype" | "fast";

/** التصويت: مكشوف = أسماء المصوّتين تطلع للكل، سري = العدد بس */
export type MafiaVoteMode = "open" | "secret";

export interface MafiaSettings {
  maxPlayers: number;
  mafiaCount: number;
  optionalRoles: MafiaOptionalRole[];
  /** نمط اللعب — الغرف القديمة بدونه = حماسي */
  mode?: MafiaMode;
  /** التصويت — الغرف القديمة بدونه = مكشوف */
  voteMode?: MafiaVoteMode;
  /** وقت النقاش بالثواني (120 / 180 / 300) — الغرف القديمة بدونه = 120 */
  discussionSeconds?: number;
  /** الغرفة انقفلت والمنشئ فتح غرفة جديدة بهذا الكود */
  movedTo?: string;
  /**
   * بذرة ترتيب قادة المافيا لهذي الجولة — تنكتب مع كل بداية (startMafiaGame).
   * منها يتحدد مين من المافيا يبدأ بالقرار ومين بعده (عشوائي لكل جولة، ثابت طولها).
   * معلنة مثل باقي الإعدادات: ما تكشف شي بدون معرفة مين المافيا.
   */
  leadSeed?: string;
}

export type MafiaAnnouncementKind =
  | "kill"
  | "saved"
  | "soldier"
  | "quiet"
  | "bomb"
  | "investigate_hit"
  | "investigate_miss"
  | "investigate_none"
  | "magic"
  | "journalist"
  /** المسكت: فلان ممنوع من الكلام اليوم (targetId = الممنوع) */
  | "silence"
  /** الممنوع تكلم والمنشئ قتله (ينضاف وسط النهار) */
  | "hushed_kill"
  /** لاعب غشّ والمنشئ ذبحه — يظل بالغرفة كميت (ينضاف وسط النهار) */
  | "cheat_kill"
  /** الشيخ: نوع نقاش اليوم (ينضاف لما يبدأ النقاش). منظم = targetId هو الشيخ */
  | "sheikh_open"
  | "sheikh_led"
  /** العميل: بصباح الليلة اللي سرّب فيها فعلاً "العميل سرّب معلومة للمافيا" (بدون اسم ولا فئة) — بعد موته ما يطلع */
  | "agent_leak"
  /** القناص أطلق وقت النقاش (ينضاف وسط النهار): targetId = اللي انضرب وطلع، و actorId = القناص (انكشف) */
  | "snipe"
  /** القناص أطلق على الجندي ودرعه باقي: نجا وراح درعه، وانكشف إنه الجندي */
  | "snipe_shield"
  /**
   * الجوكر طلع بالتصويت وفاز لحاله (على شاشة النهاية، targetId = الجوكر). مع winner = 'joker' — أو winner = null
   * لو القاعدة قبل 0024_mafia_joker_winner (القيد ما يقبل 'joker')، والإعلان نفسه يقول إن الجوكر فاز
   */
  | "joker_win";

export interface MafiaAnnouncement {
  kind: MafiaAnnouncementKind;
  emoji: string;
  text: string;
  /** اللاعب اللي مات في هذا الإعلان (ذبح/انفجار) — جهازه يعرض حركة خاصة */
  targetId?: string;
  /** القناص: اللي أطلق (ينكشف للكل مع إعلانه) */
  actorId?: string;
}

export interface MafiaVoteResult {
  eliminatedId: string | null;
  reason: "player" | "skip" | "tie" | "none";
  /** اللي طلع بالتصويت وهو المنتقم: يطير معه آخر واحد اختاره */
  bombId?: string | null;
  /** المنتقم انفجر بس هدفه نجا: الطبيب حماه الليلة اللي قبل (saved)، أو الجندي ودرعه راح (shield) */
  bombBlocked?: { targetId: string; fate: "saved" | "shield" } | null;
}

export interface MafiaFinalRole {
  playerId: string;
  role: MafiaRole;
  originalRole: MafiaRole;
}

export interface MafiaRoom {
  room_code: string;
  host_user_id: string;
  host_player_id: string | null;
  phase: MafiaPhase;
  night_step: MafiaNightStep | null;
  night_number: number;
  phase_seq: number;
  phase_ends_at: string | null;
  settings: MafiaSettings;
  announcements: MafiaAnnouncement[];
  vote_counts: Record<string, number>;
  /** التصويت المكشوف: لكل هدف (أو "skip") قائمة معرّفات اللي صوّتوا عليه. السري: تظل فاضية */
  vote_voters?: Record<string, string[]>;
  /**
   * مين باقي ما اختار في دور الليل الحالي (waiting = معرّفاتهم).
   * يحتاج 0007_mafia_night_ready.sql
   */
  /** النمط السريع: step = null (الكل بنفس الوقت) وبدون waiting — العدد بس */
  /** كشف الأدوار: night = 0 و seq = رقم المرحلة، و waiting = اللي ما ضغطوا "شفت دوري" */
  /** غرفة الانتظار: lastSeat = آخر رقم مقعد انعطى (السيرفر يوزّع منه أرقام ما تتكرر) */
  night_ready?: {
    night: number;
    step: MafiaNightStep | null;
    seq?: number;
    lastSeat?: number;
    done: number;
    total: number;
    waiting?: string[];
  } | null;
  vote_result: MafiaVoteResult | null;
  winner: MafiaTeam | null;
  final_roles: MafiaFinalRole[] | null;
  created_at?: string;
  updated_at?: string;
}

export interface MafiaPlayer {
  id: string;
  room_code: string;
  display_name: string;
  seat: number;
  is_alive: boolean;
  is_bot: boolean;
  joined_at?: string;
}
