import { MAFIA_CONFIG, MAFIA_NIGHT_ORDER, MAFIA_ROLES, MAFIA_STEP_RULES } from "@/constants/mafia";
import { shuffleArray } from "@/lib/game/shuffle";
import type {
  MafiaAnnouncement,
  MafiaNightStep,
  MafiaOptionalRole,
  MafiaPhase,
  MafiaRole,
  MafiaSettings,
  MafiaTeam,
  MafiaVoteResult,
} from "@/types";

/**
 * قواعد لعبة المافيا — منطق صافي بدون قاعدة بيانات.
 * السيرفر (actions/mafia.ts) يقرأ الحالة، يمررها هنا، ويحفظ النتيجة.
 */

// ---------------------------------------------------------------------
// الإعداد وتوزيع الأدوار
// ---------------------------------------------------------------------

/**
 * خانات المواطنين: كل اللاعبين ناقص المافيا والمحقق والطبيب.
 * الفئات الاختيارية (الساحر، الصحفي…) من صف المواطنين، فكل وحدة تاخذ مكان مواطن عادي —
 * ما تحتاج لاعب زيادة.
 */
export function mafiaTownSlots(maxPlayers: number, mafiaCount: number): number {
  return maxPlayers - mafiaCount - 2;
}

/** عدد المواطنين العاديين حسب الإعداد (خانات المواطنين ناقص الفئات الاختيارية) */
export function mafiaCitizenCount(s: MafiaSettings): number {
  return mafiaTownSlots(s.maxPlayers, s.mafiaCount) - s.optionalRoles.length;
}

/**
 * الفئات الإضافية اللي مو من صف المدينة (فريقها بـ MAFIA_ROLES مو "town"): تاخذ مكان مواطن مثل الباقي،
 * بس ما تنحسب من الحد الأدنى للمواطنين — عشان يظل بالمدينة 3 على الأقل غير المحقق والطبيب
 */
export function mafiaNonTownCount(optionalRoles: readonly MafiaOptionalRole[]): number {
  return optionalRoles.filter((r) => MAFIA_ROLES[r].team !== "town").length;
}

const nonTownNames = (optionalRoles: readonly MafiaOptionalRole[]) =>
  optionalRoles
    .filter((r) => MAFIA_ROLES[r].team !== "town")
    .map((r) => MAFIA_ROLES[r].label)
    .join(" و");

/** خانات المدينة اللي يحتاجها الإعداد (غير المحقق والطبيب): الفئات الإضافية كلها، و3 مواطنين على الأقل غير اللي مو من المدينة */
function townSlotsNeeded(optionalRoles: readonly MafiaOptionalRole[]): number {
  return Math.max(MAFIA_CONFIG.MIN_CITIZENS + mafiaNonTownCount(optionalRoles), optionalRoles.length);
}

/** يرجع رسالة خطأ إذا الإعداد غير صالح، أو null إذا تمام */
export function validateMafiaSettings(s: MafiaSettings): string | null {
  if (s.maxPlayers < MAFIA_CONFIG.MIN_PLAYERS) return `أقل عدد ${MAFIA_CONFIG.MIN_PLAYERS} لاعبين.`;
  if (s.maxPlayers > MAFIA_CONFIG.MAX_PLAYERS) return `أكثر عدد ${MAFIA_CONFIG.MAX_PLAYERS} لاعب.`;
  if (s.mafiaCount < MAFIA_CONFIG.MIN_MAFIA) return `أقل عدد للمافيا ${MAFIA_CONFIG.MIN_MAFIA}.`;
  if (new Set(s.optionalRoles).size !== s.optionalRoles.length) return "كل فئة اختيارية مرة وحدة بس.";
  if (mafiaTownSlots(s.maxPlayers, s.mafiaCount) < MAFIA_CONFIG.MIN_CITIZENS) {
    return `لازم يبقى ${MAFIA_CONFIG.MIN_CITIZENS} مواطنين على الأقل (مع الفئات الاختيارية) — زد عدد اللاعبين أو قلّل المافيا.`;
  }
  if (mafiaCitizenCount(s) < 0) return "الفئات الاختيارية أكثر من المواطنين — زد عدد اللاعبين أو شيل فئة.";
  const nonTown = mafiaNonTownCount(s.optionalRoles);
  if (nonTown > 0 && mafiaTownSlots(s.maxPlayers, s.mafiaCount) - nonTown < MAFIA_CONFIG.MIN_CITIZENS) {
    return `لازم يبقى بالمدينة ${MAFIA_CONFIG.MIN_CITIZENS} على الأقل غير المحقق والطبيب (${nonTownNames(s.optionalRoles)} مو منهم) — زد عدد اللاعبين أو قلّل المافيا.`;
  }
  if (s.mafiaCount >= s.maxPlayers - s.mafiaCount) return "عدد المافيا لازم يكون أقل من باقي اللاعبين.";
  return null;
}

/** أكثر عدد مافيا مسموح لعدد لاعبين وفئات معيّنة */
export function mafiaMaxMafia(maxPlayers: number, optionalRoles: readonly MafiaOptionalRole[]): number {
  const townNeeded = townSlotsNeeded(optionalRoles);
  return Math.max(MAFIA_CONFIG.MIN_MAFIA, Math.min(maxPlayers - 2 - townNeeded, Math.ceil(maxPlayers / 2) - 1));
}

/** أقل عدد لاعبين ينفع مع عدد المافيا والفئات الإضافية (كل فئة تاخذ مكان مواطن) */
export function mafiaMinPlayersFor(s: Pick<MafiaSettings, "mafiaCount" | "optionalRoles">): number {
  return s.mafiaCount + 2 + (mafiaNonTownCount(s.optionalRoles) > 0 ? townSlotsNeeded(s.optionalRoles) : s.optionalRoles.length);
}

/** هل تنضاف هالفئة للإعداد؟ لازم يبقى مواطن عادي يتحول لها، وما ينقص الحد الأدنى للمدينة */
export function mafiaCanAddRole(s: MafiaSettings, role: MafiaOptionalRole): boolean {
  if (s.optionalRoles.includes(role)) return true;
  if (mafiaCitizenCount(s) <= 0) return false;
  const next = [...s.optionalRoles, role];
  return (
    mafiaNonTownCount(next) === 0 ||
    mafiaTownSlots(s.maxPlayers, s.mafiaCount) - mafiaNonTownCount(next) >= MAFIA_CONFIG.MIN_CITIZENS
  );
}

/** مجموعة الأدوار مخلوطة وجاهزة للتوزيع على اللاعبين بالترتيب */
export function buildRoleDeck(s: MafiaSettings): MafiaRole[] {
  const deck: MafiaRole[] = ["detective", "doctor", ...s.optionalRoles];
  for (let i = 0; i < s.mafiaCount; i++) deck.push("mafia");
  for (let i = 0; i < mafiaCitizenCount(s); i++) deck.push("citizen");
  return shuffleArray(deck);
}

/**
 * أدوار الليل في هذه اللعبة. تنحسب من الإعداد مرة وحدة وتظل ثابتة
 * حتى لو مات صاحب الدور — عشان التوقيت ما يكشف مين مات.
 */
export function mafiaNightSteps(s: MafiaSettings): MafiaNightStep[] {
  return MAFIA_NIGHT_ORDER.filter(
    (step) => MAFIA_STEP_RULES[step].core || (s.optionalRoles as readonly string[]).includes(step)
  );
}

/** الدور يشتغل هالليلة؟ (دور الليالي الفردية بس ما يجي بالزوجية — قاعدة معلنة، ما تكشف شي) */
export function mafiaStepRunsTonight(step: MafiaNightStep, night: number): boolean {
  return MAFIA_STEP_RULES[step].nights !== "odd" || night % 2 === 1;
}

/** أدوار الإعداد اللي تشتغل هالليلة (السريع: النظام يختار عن اللي ما اختار بهذي بس) */
export function mafiaStepsTonight(s: MafiaSettings, night: number): MafiaNightStep[] {
  return mafiaNightSteps(s).filter((step) => mafiaStepRunsTonight(step, night));
}

/** صاحب الدور يقدر يعدّي الليلة ويحتفظ بقدرته، والنظام ما يختار عنه (MAFIA_STEP_RULES.canPass) */
export function mafiaCanPassStep(step: MafiaNightStep): boolean {
  return Boolean(MAFIA_STEP_RULES[step].canPass);
}

/**
 * أدوار الليلة: أدوار الإعداد اللي تشتغل هالليلة، ناقص اللي خلص دورها قدام الكل، عشان اللعب يمشي أسرع —
 * الساحر بعد ما اختار فئة (ينعلن الصبح)، والصحفي بعد ما كشف لاعب، والمنتقم بعد ما انفجر.
 * لو مات بدون ما ينكشف (الساحر أو الصحفي قبل ما يستخدمون قدرتهم، المنتقم بدون انفجار)
 * دوره يظل، عشان محد يعرف.
 * العميل الميت (بأي طريقة): خطوته ما تطلع أبداً، ولا إعلانه — قرار معلن (موته ينعرف).
 */
export function activeNightSteps(s: MafiaSettings, players: EnginePlayer[], night: number): MafiaNightStep[] {
  return mafiaStepsTonight(s, night).filter((step) => {
    if (step === "agent") return players.some((p) => p.role === "agent" && p.alive);
    if (!MAFIA_STEP_RULES[step].spendable) return true;
    const holders = players.filter((p) => p.originalRole === step);
    return holders.length === 0 || holders.some((p) => !p.abilityUsed);
  });
}

// ---------------------------------------------------------------------
// اللاعبون كما يراهم المحرك
// ---------------------------------------------------------------------

export interface EnginePlayer {
  id: string;
  name: string;
  seat: number;
  alive: boolean;
  role: MafiaRole;
  /** الفئة من بداية اللعبة (الساحر يظل ساحر هنا حتى بعد ما ياخذ فئة) */
  originalRole: MafiaRole;
  soldierShieldUsed: boolean;
  /** الصحفي والساحر: استخدم قدرته. المنتقم: انفجر */
  abilityUsed: boolean;
  suicideTarget: string | null;
  /** آخر واحد اختاره الليلة اللي قبل: الطبيب (حماه) أو المسكت (سكّته) أو المنتقم (هدفه) — ما يختارونه ليلتين ورا بعض */
  lastProtected: string | null;
  /** مات بالليل (ذبح المافيا أو انفجار المنتقم) — مو بالتصويت ولا من المنشئ. الساحر ياخذ مكانه بس لو كذا */
  diedAtNight?: boolean;
}

export interface EngineAction {
  step: MafiaNightStep;
  actorId: string;
  targetId: string | null;
}

/**
 * رقم ثابت من نص (cyrb53): نفس النص يعطي نفس الرقم دايماً، على السيرفر والمتصفح.
 * يستخدم لترتيب المافيا ترتيباً عشوائياً ثابتاً طول اللعبة من بذرة اللعبة.
 */
export function stableHash(str: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/**
 * ترتيب المافيا الأحياء لتبادل القرار:
 * - مع بذرة اللعبة (leadSeed، تنحفظ بإعدادات الغرفة مع كل بداية): ترتيب عشوائي ثابت طول اللعبة،
 *   فمين يبدأ بالليلة الأولى عشوائي، وبعدها يتبادلون بالدور — عادل بين الكل، ومو مربوط بالمقعد ولا بوقت الدخول.
 * - بدون بذرة (غرف بدأت قبل هذا التعديل): ترتيب المقاعد مثل قبل.
 */
export function mafiaLeaderOrder(players: EnginePlayer[], seed?: string | null): EnginePlayer[] {
  const mafia = players.filter((p) => p.alive && p.role === "mafia");
  if (!seed) return mafia.sort((a, b) => a.seat - b.seat);
  return mafia
    .map((p) => ({ p, h: stableHash(`${seed}:${p.id}`) }))
    .sort((a, b) => a.h - b.h || a.p.id.localeCompare(b.p.id))
    .map((x) => x.p);
}

/** قائد المافيا الليلة: يتبادلون الدور كل ليلة بين الأحياء حسب ترتيب اللعبة (mafiaLeaderOrder) */
export function mafiaLeaderId(players: EnginePlayer[], night: number, seed?: string | null): string | null {
  const mafia = mafiaLeaderOrder(players, seed);
  if (mafia.length === 0) return null;
  return mafia[(Math.max(night, 1) - 1) % mafia.length].id;
}

/**
 * البديل لو القائد ما وصلته مهمته: اللي بعده بنفس ترتيب التبادل (ودائري)، بشرط إنه من المتاحين.
 * null = ما فيه أحد متاح.
 */
export function mafiaStandIn(players: EnginePlayer[], leaderId: string, available: Set<string>, seed?: string | null): EnginePlayer | null {
  const order = mafiaLeaderOrder(players, seed);
  const i = order.findIndex((p) => p.id === leaderId);
  if (order.length === 0) return null;
  for (let k = 1; k <= order.length; k++) {
    const cand = order[(Math.max(i, 0) + k) % order.length];
    if (cand.id !== leaderId && available.has(cand.id)) return cand;
  }
  return null;
}

/** الفئات اللي يقدر الساحر ياخذ مكانها — لما يموت صاحبها بالليل */
export const MAFIA_MAGICIAN_ROLES: readonly MafiaRole[] = ["detective", "doctor", "soldier"] as const;

/**
 * الفئات الفاضية للساحر: فئة موجودة في اللعبة، كل أصحابها ماتوا، وواحد منهم على الأقل مات بالليل
 * (ذبح المافيا أو انفجار المنتقم). اللي طلع بالتصويت أو ذبحه المنشئ بالنهار ما يفتح الفئة.
 * يرجع لكل فئة لاعب ميت واحد كان عليها (اللي مات بالليل) — الساحر "ياخذ مكانه".
 */
export function magicianVacancies(players: EnginePlayer[]): EnginePlayer[] {
  return MAFIA_MAGICIAN_ROLES.flatMap((role) => {
    const holders = players.filter((p) => p.role === role);
    if (holders.length === 0 || holders.some((p) => p.alive)) return [];
    const slain = holders.find((p) => p.diedAtNight);
    return slain ? [slain] : [];
  });
}

/**
 * النمط السريع: الساحر يختار البطاقة والشخص بضغطة وحدة. أهداف الفئة اللي بيصيرها — بنفس قواعدها
 * (الطبيب: أي أحد حتى نفسه؛ المحقق: غيره؛ الجندي: ما له هدف، بس "خذ الدرع").
 */
export function magicianCardTargets(magician: EnginePlayer, role: MafiaRole, players: EnginePlayer[]): EnginePlayer[] {
  const step = MAFIA_NIGHT_ORDER.find((s) => s === role);
  if (!step) return [];
  return allowedTargets({ ...magician, role, lastProtected: null, soldierShieldUsed: false }, step, players);
}

/**
 * الساحر اختار فئة: التغيير يصير بنفس اللحظة (مو الصباح) عشان يستخدم دوره بنفس الليلة —
 * بقدرات الفئة كاملة: درع جديد للجندي، وقدرته كساحر انتهت.
 */
export function magicianSwitchPatch(role: MafiaRole): {
  role: MafiaRole;
  ability_used: boolean;
  soldier_shield_used: boolean;
  suicide_target: null;
  last_protected: null;
} {
  return { role, ability_used: true, soldier_shield_used: false, suicide_target: null, last_protected: null };
}

/** هل هذا اللاعب يملك دوراً يتصرف فيه في خطوة الليل الحالية؟ night = رقم الليلة (بعض الأدوار بليالي معيّنة بس) */
export function canActOnStep(
  p: EnginePlayer,
  step: MafiaNightStep,
  leaderId: string | null,
  players: EnginePlayer[],
  night: number
): boolean {
  if (!p.alive || p.role !== step || !mafiaStepRunsTonight(step, night)) return false;
  if (step === "mafia") return p.id === leaderId;
  if (step === "journalist") return !p.abilityUsed;
  // الساحر يتصرف بس لو فيه فئة فاضية ياخذ مكانها، وقدرته ما انستخدمت
  if (step === "magician") return !p.abilityUsed && magicianVacancies(players).length > 0;
  return true;
}

/** النمط السريع: كل أدوار الليل بنفس الوقت (الغرف القديمة بدون نمط = حماسي) */
export function isFastMafia(s: MafiaSettings): boolean {
  return s.mode === "fast";
}

/** التصويت السري: العدد بس، وأسماء المصوّتين ما تطلع لأحد — الغرف القديمة بدونه = مكشوف */
export function isSecretVote(s: MafiaSettings | null | undefined): boolean {
  return s?.voteMode === "secret";
}

/**
 * النمط السريع: مهمة اللاعب الليلة حسب فئته — بنفس شروط النمط الحماسي (canActOnStep).
 * null = ما عنده مهمة (مواطن، مافيا مو قائد، صحفي استخدم قدرته…): يجاوب سؤال التمويه.
 */
export function fastNightStep(
  p: EnginePlayer,
  leaderId: string | null,
  players: EnginePlayer[],
  night: number
): MafiaNightStep | null {
  const step = MAFIA_NIGHT_ORDER.find((s) => s === p.role);
  return step && canActOnStep(p, step, leaderId, players, night) ? step : null;
}

/** الأهداف المسموحة لصاحب الدور */
export function allowedTargets(actor: EnginePlayer, step: MafiaNightStep, players: EnginePlayer[]): EnginePlayer[] {
  const alive = players.filter((p) => p.alive);
  switch (step) {
    case "doctor":
      // يقدر يحمي نفسه، بس مو نفس الشخص ليلتين ورا بعض
      return alive.filter((p) => p.id !== actor.lastProtected);
    case "mafia":
      // القائد يقدر يذبح زميله (تمويه) — بس مو نفسه. لو الطبيب حماه ينجو مثل أي أحد
      return alive.filter((p) => p.id !== actor.id);
    case "magician":
      // الساحر ما يختار لاعب حي — يختار فئة فاضية (ممثلة بصاحبها الميت)
      return magicianVacancies(players);
    case "silencer":
      // المسكت: أي أحد حتى نفسه، بس مو نفس اللي سكّته الليلة اللي قبل
      return alive.filter((p) => p.id !== actor.lastProtected);
    case "suicide":
      // المنتقم: غيره، وبس مو نفس هدف الليلة اللي قبل
      return alive.filter((p) => p.id !== actor.id && p.id !== actor.lastProtected);
    default:
      return alive.filter((p) => p.id !== actor.id);
  }
}

// ---------------------------------------------------------------------
// وش يشوف المحقق والصحفي
// ---------------------------------------------------------------------

/**
 * نتيجة المحقق: "mafia" = مافيا (ومعها "تحقيق صحيح" للكل الصبح)، "clear" = مو مافيا.
 * "agent" = العميل: يطلع له "عميل!"، والصبح "تحقيق فاشل" للكل (العميل مو من عدد المافيا، وما يدري إنه انكشف)
 */
export type MafiaVerdict = "mafia" | "agent" | "clear";

export function detectiveVerdict(role: MafiaRole): MafiaVerdict {
  if (role === "mafia") return "mafia";
  if (role === "agent") return "agent";
  return "clear";
}

/** إعلان الصباح لما العميل سرّب فعلاً بالليلة — بدون اسم ولا فئة */
export const AGENT_ANNOUNCEMENT = "العميل سرّب معلومة للمافيا";

/** ليلة فيها خطوة العميل (فردية، والعميل من فئات اللعبة) — الإعلان يطلع بس لو سرّب فعلاً (resolveNight) */
export function isAgentNight(s: MafiaSettings, night: number): boolean {
  return (s.optionalRoles as readonly string[]).includes("agent") && mafiaStepRunsTonight("agent", night);
}

/** رسالة التسريب اللي توصل كل المافيا — بدون اسم العميل */
export function agentLeakText(targetName: string, role: MafiaRole): string {
  return `🕵️ العميل سرّب لكم: ${targetName} = ${MAFIA_ROLES[role].label}`;
}

/**
 * المافيا ذبحوا العميل: تنضاف بعد نص الذبح. هذي المعلومة الوحيدة اللي توصل الكل عن فئة الضحية، ومن نص
 * إعلان الصباح نفسه بس (ما فيه حقل فئة). باقي طرق الموت (التصويت، المنتقم، القناص، المنشئ) ما تنكتب فيها
 */
export const AGENT_KILLED_TEXT = "تم اغتيال العميل";

/** سطر الذبح بالصباح — ولو الضحية العميل: بعده "تم اغتيال العميل" */
export function killAnnouncementText(name: string, agent = false): string {
  return `حماية فاشلة… المافيا ذبحوا ${name}${agent ? ` — ${AGENT_KILLED_TEXT}` : ""}`;
}

/** الفئة اللي يكشفها الصحفي للكل — الجوكر يطلع "مواطن" */
export function journalistLabel(role: MafiaRole): string {
  return role === "joker" ? MAFIA_ROLES.citizen.label : MAFIA_ROLES[role].label;
}

/** إعلان النهاية لما يطلع الجوكر بالتصويت */
export const JOKER_ANNOUNCEMENT = "🃏 الجوكر ضحك عليكم!";

/** الجوكر فاز؟ (winner = 'joker'، أو قبل 0024: winner = null ومعه إعلان joker_win) */
export function isJokerWin(room: { winner: MafiaTeam | null; announcements?: MafiaAnnouncement[] | null } | null | undefined): boolean {
  return Boolean(room && (room.winner === "joker" || (room.announcements ?? []).some((a) => a.kind === "joker_win")));
}

// ---------------------------------------------------------------------
// نتائج الليل
// ---------------------------------------------------------------------

export interface NightResolution {
  /** كل اللي ماتوا الليلة (ذبح المافيا وانفجار المنتقم) — الساحر يقدر ياخذ مكان المحقق/الطبيب/الجندي منهم الليلة الجاية */
  deaths: string[];
  announcements: MafiaAnnouncement[];
  shieldUsedBy: string[];
  abilityUsedBy: string[];
  /** آخر اختيار للطبيب والمسكت والمنتقم — ينحفظ عشان ما يكررونه الليلة الجاية */
  lastProtected: { actorId: string; targetId: string | null }[];
}

/** مصير ضحية المافيا الليلة — ينعرف أول ما يخلص دور المافيا، لأن الطبيب قبلهم */
export interface MafiaKillOutcome {
  victimId: string | null;
  /** killed = انذبح، saved = الطبيب حماه، shield = درع الجندي أنقذه */
  fate: "killed" | "saved" | "shield" | null;
}

/** اللي حماهم الطبيب الليلة (أكثر من طبيب لو الساحر أخذ فئة الطبيب) */
export function doctorProtectedIds(players: EnginePlayer[], actions: EngineAction[]): string[] {
  const byId = new Map(players.map((p) => [p.id, p]));
  return actions
    .filter((a) => a.step === "doctor" && a.targetId && byId.get(a.actorId)?.alive && byId.get(a.actorId)?.role === "doctor")
    .map((a) => a.targetId!);
}

export type MafiaHitFate = "killed" | "saved" | "shield";

/** إعلان الصباح لما يختار الساحر فئة — بدون ذكر أي فئة */
export const MAGICIAN_ANNOUNCEMENT = "الساحر اختار فئة";

/**
 * مصير اللي انضرب (ذبح المافيا أو انفجار المنتقم): يموت، إلا لو الطبيب حماه (saved)،
 * أو كان الجندي ودرعه باقي (shield — يروح الدرع).
 */
export function hitFate(target: EnginePlayer, protectedIds: string[]): MafiaHitFate {
  if (protectedIds.includes(target.id)) return "saved";
  if (target.role === "soldier" && !target.soldierShieldUsed) return "shield";
  return "killed";
}

/**
 * طلقة القناص (بالنهار): الطبيب ما يقدر ينقذ. الجندي ودرعه باقي ينجو (يروح درعه وينكشف إنه الجندي)،
 * وغيره يطلع على طول وفئته ما تنكشف. المنتقم ما ينفجر (الانفجار بس بذبح المافيا أو التصويت).
 */
export function sniperFate(target: EnginePlayer): "killed" | "shield" {
  return target.role === "soldier" && !target.soldierShieldUsed ? "shield" : "killed";
}

/** إعلان الطلقة للكل — القناص ينكشف باسمه */
export function sniperShotText(sniperName: string, targetName: string, fate: "killed" | "shield"): string {
  const shot = `🎯 ${sniperName} القناص أطلق على ${targetName}`;
  return fate === "shield" ? `${shot}… بس طلع الجندي ونجا!` : shot;
}

/*
 * نصوص إعلانات الصباح اللي فيها اسم بدون معرّف اللاعب — دالة وحدة لكل نص: المحرك يكتب فيها، والجوال يقارن فيها
 * حرفياً (الأسماء ما تتكرر بالغرفة) عشان يعرف إن الإعلان عنه ويعرض النسخة الخاصة من المؤثر.
 */
/** الطبيب حمى اللي حاولوا يذبحونه */
export function savedAnnouncementText(name: string): string {
  return `حماية صحيحة! محاولة الذبح كانت على ${name}`;
}
/** الجندي صد الذبح بدرعه (وانكشف) */
export function soldierAnnouncementText(name: string): string {
  return `المافيا حاولوا يذبحون ${name}… بس طلع الجندي ودافع عن نفسه ونجا!`;
}
/** الصحفي كشف فئة لاعب (label = journalistLabel: الجوكر "مواطن") */
export function journalistAnnouncementText(name: string, label: string): string {
  return `الصحفي كشف: ${name} فئته ${label}`;
}
/** المسكت: الممنوع من الكلام اليوم (أو مات الليلة) */
export function silenceAnnouncementText(name: string, died: boolean): string {
  return died ? `المسكت سكّت ${name}… بس مات الليلة` : `${name} ممنوع من الكلام اليوم — إذا تكلم ينقتل!`;
}
/** إعلان الصباح لانفجار المنتقم المذبوح */
export function avengerBlastAnnouncementText(targetName: string, fate: MafiaHitFate): string {
  return `المنتقم ${blastText(targetName, fate)}`;
}

/** نص انفجار المنتقم حسب مصير هدفه (بعد "المنتقم" أو "طلع المنتقم!") */
export function blastText(targetName: string, fate: MafiaHitFate): string {
  if (fate === "saved") return `فجّر نفسه على ${targetName}… بس كان محمي ونجا!`;
  if (fate === "shield") return `فجّر نفسه على ${targetName}… بس طلع الجندي ونجا!`;
  return `فجّر نفسه وأخذ معه ${targetName}!`;
}

export function mafiaKillOutcome(players: EnginePlayer[], actions: EngineAction[]): MafiaKillOutcome {
  const byId = new Map(players.map((p) => [p.id, p]));
  const aliveActor = (a: EngineAction) => byId.get(a.actorId)?.alive === true;

  const killTargetId = actions.find((a) => a.step === "mafia" && aliveActor(a) && a.targetId)?.targetId ?? null;
  const victim = killTargetId ? byId.get(killTargetId) : undefined;
  if (!victim || !victim.alive) return { victimId: null, fate: null };

  return { victimId: victim.id, fate: hitFate(victim, doctorProtectedIds(players, actions)) };
}

/**
 * opts.agentLeaked: العميل سرّب فعلاً هالليلة (صف التسريب انحفظ) — صباحها فيه "العميل سرّب معلومة للمافيا".
 * سرّب وبعدين ذبحوه المافيا بنفس الليلة: الإعلان يطلع (سرّب قبل يموت). ميت أو ما سرّب: ما يطلع
 */
export function resolveNight(players: EnginePlayer[], actions: EngineAction[], opts: { agentLeaked?: boolean } = {}): NightResolution {
  const byId = new Map(players.map((p) => [p.id, p]));
  const outcome = mafiaKillOutcome(players, actions);
  // ضحية الذبح تكمل دورها تلك الليلة عادي (المحقق يحقق، الصحفي يكشف، المنتقم يختار)
  const aliveActor = (a: EngineAction) => byId.get(a.actorId)?.alive === true;
  const acts = (step: MafiaNightStep) => actions.filter((a) => a.step === step && aliveActor(a) && a.targetId);

  const out: NightResolution = {
    deaths: [],
    announcements: [],
    shieldUsedBy: [],
    abilityUsedBy: [],
    lastProtected: [],
  };

  // الطبيب (ممكن يكونون أكثر من واحد لو الساحر أخذ فئة الطبيب) — نحفظ مين حمى عشان الليلة الجاية
  players
    .filter((p) => p.alive && p.role === "doctor")
    .forEach((doc) => {
      const act = acts("doctor").find((a) => a.actorId === doc.id);
      out.lastProtected.push({ actorId: doc.id, targetId: act?.targetId ?? null });
    });
  players
    .filter((p) => p.alive && p.role === "silencer")
    .forEach((s) => {
      const act = acts("silencer").find((a) => a.actorId === s.id);
      out.lastProtected.push({ actorId: s.id, targetId: act?.targetId ?? null });
    });
  players
    .filter((p) => p.alive && p.role === "suicide")
    .forEach((s) => {
      const act = acts("suicide").find((a) => a.actorId === s.id);
      out.lastProtected.push({ actorId: s.id, targetId: act?.targetId ?? null });
    });

  // الذبح (نفس منطق mafiaKillOutcome — مصدر واحد)
  const victim = outcome.victimId ? byId.get(outcome.victimId) : undefined;

  if (!victim || !outcome.fate) {
    out.announcements.push({ kind: "quiet", emoji: "🌙", text: "ليلة هادئة… المافيا ما ذبحوا أحد" });
  } else if (outcome.fate === "saved") {
    out.announcements.push({ kind: "saved", emoji: "💉", text: savedAnnouncementText(victim.name) });
  } else if (outcome.fate === "shield") {
    out.shieldUsedBy.push(victim.id);
    // الجندي ينكشف اسمه لما ينجو — مكافأة للمواطنين
    out.announcements.push({ kind: "soldier", emoji: "🪖", text: soldierAnnouncementText(victim.name) });
  } else {
    out.deaths.push(victim.id);
    out.announcements.push({
      kind: "kill",
      emoji: "🗡️",
      text: killAnnouncementText(victim.name, victim.role === "agent"),
      targetId: victim.id,
    });

    // المنتقم المذبوح ينفجر على آخر واحد اختاره — إلا لو الطبيب حماه الليلة، أو كان الجندي (يروح درعه)
    const boomId = victim.role === "suicide" ? victim.suicideTarget : null;
    const boom = boomId ? byId.get(boomId) : undefined;
    if (boom && boom.alive && boom.id !== victim.id) {
      const fate = hitFate(boom, doctorProtectedIds(players, actions));
      if (fate === "killed") out.deaths.push(boom.id);
      if (fate === "shield") out.shieldUsedBy.push(boom.id);
      // انفجر قدام الكل — دوره بالليل ينشال من الليالي الجاية
      out.abilityUsedBy.push(victim.id);
      out.announcements.push({
        kind: "bomb",
        emoji: "💣",
        text: avengerBlastAnnouncementText(boom.name, fate),
        // الهدف يشوف رسالة "المنتقم أخذك معه" بس لو مات
        ...(fate === "killed" ? { targetId: boom.id } : {}),
      });
    }
  }

  // العميل سرّب للمافيا (الفئة نفسها وصلتهم بالليل) — للكل بس إنه سرّب، وبس بالليلة اللي سرّب فيها فعلاً
  if (opts.agentLeaked) out.announcements.push({ kind: "agent_leak", emoji: "🕵️", text: AGENT_ANNOUNCEMENT });

  // المحقق — النتيجة الخاصة وصلته فوراً، هنا بس الإعلان العام.
  // المحقق الحي دايماً يحقق (لو ما اختار، النظام يختار عنه)، فـ"ما فيه تحقيق" معناها إنه ميت.
  // عشان كذا الحالتين يطلع لهم نفس النص بالضبط: "تحقيق فاشل" — محد يقدر يعرف إنه مات.
  const failed: MafiaAnnouncement = {
    kind: "investigate_miss",
    emoji: "❌",
    text: "تحقيق فاشل… المحقق ما وصل للمافيا الليلة",
  };
  const investigations = acts("detective");
  if (investigations.length === 0) {
    out.announcements.push(failed);
  } else {
    investigations.forEach((a) => {
      const target = byId.get(a.targetId!);
      const hit = Boolean(target && detectiveVerdict(target.role) === "mafia");
      out.announcements.push(
        hit ? { kind: "investigate_hit", emoji: "🎯", text: "تحقيق صحيح! المحقق وصل لواحد من المافيا" } : failed
      );
    });
  }

  // الصحفي — يكشف فئة اللاعب كما كانت بداية الليلة
  acts("journalist").forEach((a) => {
    const target = byId.get(a.targetId!);
    if (!target) return;
    out.abilityUsedBy.push(a.actorId);
    out.announcements.push({
      kind: "journalist",
      emoji: "📰",
      text: journalistAnnouncementText(target.name, journalistLabel(target.role)),
    });
  });

  // الساحر — أخذ مكان المحقق أو الطبيب أو الجندي اللي مات بالليل. الفئة انتقلت له لحظة اختياره
  // (أول دور بالليل)، فاستخدمها بنفس الليلة. هنا بس الإعلان العام، مرة وحدة بصباح ليلة اختياره
  // (الفعل مسجّل بتلك الليلة بس): يقول إنه اختار، بدون الفئة — يربك المافيا، وهو يحاول يقنعهم بدوره
  // وقت النقاش. يطلع حتى لو مات الساحر بنفس الليلة (aliveActor = حالته قبل تطبيق نتائج الليلة).
  acts("magician").forEach((a) => {
    const magician = byId.get(a.actorId);
    const target = byId.get(a.targetId!);
    if (!magician || !target || !MAFIA_MAGICIAN_ROLES.includes(target.role) || target.alive) return;
    out.abilityUsedBy.push(magician.id);
    out.announcements.push({ kind: "magic", emoji: "", text: MAGICIAN_ANNOUNCEMENT });
  });

  // المسكت — اللي اختاره ممنوع من الكلام اليوم. يُعلن دايماً، حتى لو مات الليلة
  // (زر "اقتله" عند المنشئ ما يطلع إلا لو الممنوع حي — شوف silencedPlayerId)
  acts("silencer").forEach((a) => {
    const target = byId.get(a.targetId!);
    if (!target) return;
    const died = !target.alive || out.deaths.includes(target.id);
    out.announcements.push({
      kind: "silence",
      emoji: "🤐",
      text: silenceAnnouncementText(target.name, died),
      targetId: target.id,
    });
  });

  return out;
}

/** الممنوع من الكلام اليوم (لو للحين حي) — من إعلانات الصباح */
export function silencedPlayerId(
  announcements: MafiaAnnouncement[] | null | undefined,
  players: { id: string; is_alive: boolean }[]
): string | null {
  const id = (announcements ?? []).find((a) => a.kind === "silence")?.targetId;
  return id && players.some((p) => p.id === id && p.is_alive) ? id : null;
}

// ---------------------------------------------------------------------
// التصويت والفوز
// ---------------------------------------------------------------------

export const MAFIA_SKIP_KEY = "skip";

export function countVotes(votes: { targetId: string | null }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  votes.forEach((v) => {
    const key = v.targetId ?? MAFIA_SKIP_KEY;
    counts[key] = (counts[key] ?? 0) + 1;
  });
  return counts;
}

/** مين صوّت على مين — بالتصويت المكشوف تطلع للكل */
export function groupVoters(votes: { voterId: string; targetId: string | null }[]): Record<string, string[]> {
  const voters: Record<string, string[]> = {};
  votes.forEach((v) => {
    const key = v.targetId ?? MAFIA_SKIP_KEY;
    (voters[key] ??= []).push(v.voterId);
  });
  return voters;
}

/**
 * طلع بالتصويت وهو المنتقم: ينفجر على آخر واحد اختاره (لو للحين حي)، وإلا يطلع لحاله.
 * هدفه ينجو لو الطبيب حماه الليلة اللي قبل (protectedIds)، أو كان الجندي ودرعه باقي (يروح الدرع).
 * لازم يكون حي لحظة نهاية التصويت: لو المنشئ ذبحه (غش أو تكلم وهو ممنوع) وصوت متأخر
 * انحسب عليه، ما ينفجر — عشان محد يتعمد الغش وينفجر على غيره.
 */
export function voteBlast(
  players: EnginePlayer[],
  eliminatedId: string | null,
  protectedIds: string[]
): { targetId: string; fate: MafiaHitFate } | null {
  const out = players.find((p) => p.id === eliminatedId);
  if (!out || !out.alive || out.role !== "suicide" || !out.suicideTarget) return null;
  const boom = players.find((p) => p.id === out.suicideTarget);
  if (!boom || !boom.alive || boom.id === out.id) return null;
  return { targetId: boom.id, fate: hitFate(boom, protectedIds) };
}

/** الأكثر أصواتاً يعتمد (لاعب أو تخطي). التعادل = محد يطلع. */
export function resolveVotes(counts: Record<string, number>): MafiaVoteResult {
  const entries = Object.entries(counts).filter(([, n]) => n > 0);
  if (entries.length === 0) return { eliminatedId: null, reason: "none" };

  const top = Math.max(...entries.map(([, n]) => n));
  const leaders = entries.filter(([, n]) => n === top);
  if (leaders.length > 1) return { eliminatedId: null, reason: "tie" };
  if (leaders[0][0] === MAFIA_SKIP_KEY) return { eliminatedId: null, reason: "skip" };
  return { eliminatedId: leaders[0][0], reason: "player" };
}

/**
 * المواطنين يفوزون إذا ما بقى مافيا، والمافيا يفوزون إذا صاروا أكثر من الباقين.
 * التساوي = فوز المافيا، إلا لو الطبيب حي (يقدر يكسر التعادل بحماية ناجحة) — حتى لو
 * التساوي جا من ذبح بالليل. الاستثناء: واحد ضد واحد، التصويت بينهم تعادل دايماً فتنتهي.
 */
export function checkWinner(players: { alive: boolean; role: MafiaRole }[]): MafiaTeam | null {
  const alive = players.filter((p) => p.alive);
  const mafia = alive.filter((p) => p.role === "mafia").length;
  const rest = alive.length - mafia;
  if (mafia === 0) return "town";
  if (mafia > rest) return "mafia";
  if (mafia === rest) {
    const doctorAlive = alive.some((p) => p.role === "doctor");
    if (!doctorAlive || rest === 1) return "mafia";
  }
  return null;
}

/** حالة اللاعبين لو انطبقت نتائج الليل الحين (الموتى). الساحر اللي أخذ فئة فئته متغيّرة أصلاً من لحظة اختياره */
export function playersAfterNight(players: EnginePlayer[], res: NightResolution): { alive: boolean; role: MafiaRole }[] {
  return players.map((p) => ({ alive: p.alive && !res.deaths.includes(p.id), role: p.role }));
}

export type MafiaNightShortcut = { kind: "end"; winner: MafiaTeam; resolution: NightResolution } | null;

/**
 * الحسم بالليل (يُستدعى بعد ما يخلص دور المافيا أو أي دور بعده):
 * لو نتيجة الليل تحسم اللعبة، ننهيها على طول بدون باقي الأدوار وبدون صباح.
 * إلا لو فيه دور باقي ممكن يغيّر النتيجة — نكمل الليل بترتيبه العادي (ولا نتخطى أي دور،
 * حتى أدوار الموتى، عشان محد يعرف مين حي)، ونفحص من جديد بعد كل دور:
 * - المنتقم المذبوح: يختار هدفه الليلة (الضحية يكمل دوره)، وانفجاره ممكن يطلّع آخر مافيا.
 * (الساحر دوره أول الليل، قبل الطبيب والمافيا، فما يغيّر شي بعد دور المافيا.)
 */
export function mafiaNightShortcut(
  players: EnginePlayer[],
  actions: EngineAction[],
  remaining: MafiaNightStep[]
): MafiaNightShortcut {
  const resolution = resolveNight(players, actions);
  const winner = checkWinner(playersAfterNight(players, resolution));
  if (!winner) return null;

  const pending = new Set<MafiaNightStep>();
  const outcome = mafiaKillOutcome(players, actions);
  const victim = players.find((p) => p.id === outcome.victimId);
  if (outcome.fate === "killed" && victim?.role === "suicide") pending.add("suicide");

  return remaining.some((s) => pending.has(s)) ? null : { kind: "end", winner, resolution };
}

// ---------------------------------------------------------------------
// مدد المراحل
// ---------------------------------------------------------------------

export function mafiaPhaseSeconds(phase: MafiaPhase): number | null {
  switch (phase) {
    case "reveal":
      return MAFIA_CONFIG.ROLE_REVEAL_MAX_SECONDS;
    case "night_done":
      return MAFIA_CONFIG.NIGHT_DONE_SECONDS;
    case "discussion":
      return MAFIA_CONFIG.DISCUSSION_SECONDS;
    case "voting":
      return MAFIA_CONFIG.VOTING_SECONDS;
    case "vote_result":
      return MAFIA_CONFIG.VOTE_RESULT_SECONDS;
    default:
      return null;
  }
}

export function mafiaDeadline(phase: MafiaPhase, from = Date.now(), settings?: MafiaSettings): string | null {
  const secs =
    phase === "discussion" ? (settings?.discussionSeconds ?? MAFIA_CONFIG.DISCUSSION_SECONDS) : mafiaPhaseSeconds(phase);
  // null أو 0 = بدون مؤقت (الصباح، والنقاش المفتوح) — المنشئ هو اللي يكمّل
  return !secs ? null : new Date(from + secs * 1000).toISOString();
}

/** اختيار عشوائي لبوت، وأحياناً ما يختار أحد */
export function pickRandom<T>(items: T[]): T | null {
  if (items.length === 0) return null;
  return items[Math.floor(Math.random() * items.length)];
}
