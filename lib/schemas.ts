import { z } from "zod";
import { HIVE_ROOM_CODE_RE, LETTERS_HIVE_CONFIG } from "@/constants/letters-hive";
import { MAFIA_OPTIONAL_ROLES } from "@/constants/mafia";
import { PLAYER_NAME_MAX, playerNameLength } from "@/lib/player-name";

// نفس حدود قيد القاعدة contact_messages_form_chk (supabase/migrations/0013_fix_contact_messages.sql)
export const ContactMessageSchema = z.object({
  name: z.string().min(2, "الاسم يجب أن يكون أكثر من حرفين").max(60, "الاسم طويل، الحد الأقصى 60 حرف"),
  phone: z.string().min(9, "رقم الجوال غير صحيح").max(20, "رقم الجوال غير صحيح"),
  email: z.string().max(254, "البريد الإلكتروني طويل جداً").email("البريد الإلكتروني غير صحيح"),
  message: z.string().min(10, "الرسالة قصيرة جداً").max(200, "الرسالة طويلة جداً الحد الأقصى 200 حرف"),
});

// ---------------------------------------------------------------
// مخططات لعبة تحدي الفئات (quiz-grid)
// كل تعديل على الجلسة يمر عبر Server Action ويُتحقق منه هنا أولاً
// ---------------------------------------------------------------

export const QuizRoomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^Q[A-Z0-9]{4}$/, "رمز الغرفة غير صحيح");

// المرحلة الأولى: اختيار الفئات وسحب الأسئلة (ثقيلة، لا تحصم رمزاً)
export const QuizPrepareSessionSchema = z.object({
  roomCode: QuizRoomCodeSchema,
  categoryIds: z
    .array(z.uuid("معرّف فئة غير صحيح"))
    .min(2, "اختر فئتين على الأقل")
    .max(6, "لا يمكن اختيار أكثر من 6 فئات"),
});

// وسائل المساعدة الستّ — القائمة الكاملة معرَّفة في constants/quiz-grid.ts،
// لكن zod يحتاج قائمة حرفية ثابتة عند البناء فنكررها هنا حرفياً
export const QuizLifelineKeySchema = z.enum([
  "call",
  "pit",
  "rest",
  "double",
  "extraTurn",
  "audience",
]);

// كل فريق يختار 3 وسائل بالضبط، بلا تكرار
const QuizLifelineLoadoutSchema = z
  .array(QuizLifelineKeySchema)
  .length(3, "اختر 3 وسائل مساعدة بالضبط")
  .refine((arr) => new Set(arr).size === arr.length, "لا يمكن اختيار الوسيلة نفسها مرتين");

// المرحلة الثانية: أسماء الفرق، مدة السؤال، ووسائل المساعدة (خفيفة، تبدأ اللعبة فعلياً)
export const QuizStartSessionSchema = z.object({
  roomCode: QuizRoomCodeSchema,
  t1Name: z.string().trim().min(1, "اسم الفريق الأول مطلوب").max(30, "اسم الفريق طويل جداً"),
  t2Name: z.string().trim().min(1, "اسم الفريق الثاني مطلوب").max(30, "اسم الفريق طويل جداً"),
  timerSeconds: z
    .number()
    .int("مدة السؤال يجب أن تكون رقماً صحيحاً")
    .min(15, "أقل مدة للسؤال 15 ثانية")
    .max(300, "أكثر مدة للسؤال 300 ثانية"),
  t1Lifelines: QuizLifelineLoadoutSchema,
  t2Lifelines: QuizLifelineLoadoutSchema,
});

export const QuizSelectCellSchema = z.object({
  roomCode: QuizRoomCodeSchema,
  cellId: z.uuid("معرّف الخلية غير صحيح"),
});

export const QuizResolveSchema = z.object({
  roomCode: QuizRoomCodeSchema,
  // null = لا أحد أجاب
  awardedTeam: z.union([z.literal(1), z.literal(2), z.null()]),
});

export const QuizLifelineSchema = z.object({
  roomCode: QuizRoomCodeSchema,
  team: z.union([z.literal(1), z.literal(2)]),
  kind: QuizLifelineKeySchema,
  targetPlayerId: z.uuid().nullable().optional(),
});

// ---------------------------------------------------------------
// أسماء اللاعبين (المافيا ومداقش ولاعبي تحدي الفئات): نفس الفحص ونفس العد (lib/player-name.ts)
// ---------------------------------------------------------------

/**
 * أي اسم محفوظ — حتى القديم الأطول من الحد. للرجوع بنفس الاسم بالضبط بس (لاعب داخل أصلاً)،
 * وما ينحفظ فيه اسم جديد. (الحد الكبير بالوحدات حماية من نص طويل مرة)
 */
const NAME_TOO_LONG = `الاسم طويل، الحد ${PLAYER_NAME_MAX} حرف`;

export const PlayerNameLooseSchema = z.string().trim().min(2, "الاسم قصير جداً").max(100, NAME_TOO_LONG);

/** اسم جديد (إنشاء، دخول، تعديل): PLAYER_NAME_MAX حرف بالكثير، بالحروف اللي تبان */
export const PlayerNameSchema = PlayerNameLooseSchema.refine(
  (name) => playerNameLength(name) <= PLAYER_NAME_MAX,
  NAME_TOO_LONG
);

export const QuizJoinSchema = z.object({
  roomCode: QuizRoomCodeSchema,
  deviceId: z.string().trim().min(6, "معرّف الجهاز غير صحيح").max(100),
  // الحد ينفحص بالسيرفر بعد ما نعرف إذا هو نفس اللاعب بنفس اسمه القديم (joinQuizRoom)
  displayName: PlayerNameLooseSchema,
  team: z.union([z.literal(1), z.literal(2)]),
});

// ---------------------------------------------------------------
// مخططات لعبة المافيا
// ---------------------------------------------------------------

export const MafiaRoomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^M[A-Z0-9]{4}$/, "رمز الغرفة غير صحيح");

export const MafiaTokenSchema = z.string().trim().min(20, "مفتاح اللاعب غير صحيح").max(100);

export const MafiaNameSchema = PlayerNameSchema;

export const MafiaSettingsSchema = z.object({
  maxPlayers: z.number().int().min(7, "أقل عدد 7 لاعبين").max(20, "أكثر عدد 20 لاعب"),
  mafiaCount: z.number().int().min(1, "أقل عدد للمافيا 1").max(9),
  // كل فئة إضافية مرة وحدة بالكثير (والتكرار يرفضه validateMafiaSettings)، فالحد الأعلى = عدد الفئات نفسها.
  // والحد الفعلي حسب عدد اللاعبين والمافيا (مكان المواطنين) بـ validateMafiaSettings
  optionalRoles: z.array(z.enum(MAFIA_OPTIONAL_ROLES)).max(MAFIA_OPTIONAL_ROLES.length),
  discussionSeconds: z.union([z.literal(120), z.literal(180), z.literal(300), z.literal(0)]).optional(),
  mode: z.enum(["hype", "fast"]).optional(),
  voteMode: z.enum(["open", "secret"]).optional(),
});

export const MafiaCreateSchema = z.object({
  displayName: MafiaNameSchema,
  settings: MafiaSettingsSchema,
});

export const MafiaJoinSchema = z.object({
  roomCode: MafiaRoomCodeSchema,
  // الحد ينفحص بعد ما نعرف إذا هو نفس اللاعب رجع بنفس اسمه القديم (joinMafiaRoom)
  displayName: PlayerNameLooseSchema,
});

export const MafiaSessionSchema = z.object({
  roomCode: MafiaRoomCodeSchema,
  token: MafiaTokenSchema,
});

// ---------------------------------------------------------------------
// حاسبة مداقش
// ---------------------------------------------------------------------

export const MadaqeshRoomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^D[A-Z0-9]{4}$/, "رمز الغرفة غير صحيح");

export const MadaqeshNameSchema = MafiaNameSchema;

export const MadaqeshSettingsSchema = z.object({
  startBalance: z.number().int().min(1000, "رصيد البداية قليل").max(100_000_000),
  targetAmount: z.number().int().min(2000).max(1_000_000_000),
  maxBankrupts: z.number().int().min(0).max(10),
});

export const MadaqeshCreateSchema = z.object({
  displayName: MadaqeshNameSchema,
  settings: MadaqeshSettingsSchema,
});

export const MadaqeshJoinSchema = z.object({
  roomCode: MadaqeshRoomCodeSchema,
  // الحد ينفحص بعد ما نعرف إذا هو نفس اللاعب رجع بنفس اسمه القديم (joinMadaqeshRoom)
  displayName: PlayerNameLooseSchema,
});

export const MadaqeshSessionSchema = z.object({
  roomCode: MadaqeshRoomCodeSchema,
  token: MafiaTokenSchema,
});

export const MadaqeshDecisionSchema = z.object({
  mode: z.enum(["distribute", "withdraw", "all_fixed"]),
  shares: z.record(z.string(), z.number().int().min(0)),
  fixed: z.array(z.string()).max(20),
});

// ---------------------------------------------------------------------
// خلية الحروف (الغرفة الأونلاين)
// الحالة نفسها اللي كانت تنحفظ بذاكرة المتصفح (HiveState في lib/game/letters-hive-engine.ts).
// السيرفر يتأكد من شكلها وحجمها قبل ما يحفظها في hive_rooms.
// ---------------------------------------------------------------------

export const HiveRoomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(HIVE_ROOM_CODE_RE, "كود الغرفة غير صحيح");

const HIVE_CELLS = LETTERS_HIVE_CONFIG.ROWS * LETTERS_HIVE_CONFIG.COLS;
const HiveTeamSchema = z.enum(["green", "red"]);
const HiveCellSchema = z.number().int().min(0).max(HIVE_CELLS - 1);
const HiveWinsSchema = z.number().int().min(0).max(100_000);

export const HiveStateSchema = z.object({
  v: z.literal(1),
  status: z.enum(["setup", "playing"]),
  teams: z.object({
    green: z.string().max(LETTERS_HIVE_CONFIG.TEAM_NAME_MAX),
    red: z.string().max(LETTERS_HIVE_CONFIG.TEAM_NAME_MAX),
  }),
  hardLetters: z.boolean(),
  letters: z.array(z.string().min(1).max(4)).length(HIVE_CELLS),
  owners: z.array(HiveTeamSchema.nullable()).length(HIVE_CELLS),
  active: HiveCellSchema.nullable(),
  history: z.array(z.object({ index: HiveCellSchema, prev: HiveTeamSchema.nullable() })).max(1000),
  wins: z.object({ green: HiveWinsSchema, red: HiveWinsSchema }),
  round: z.number().int().min(0).max(100_000),
  updatedAt: z.number().int().positive(),
});

/** رقم النسخة: يزيد مع كل حفظ (وقت الجهاز بالملي ثانية)، والأقدم ينرفض */
export const HiveRevSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
