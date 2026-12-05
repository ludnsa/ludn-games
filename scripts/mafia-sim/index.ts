/**
 * محاكي المافيا — نقطة التشغيل. يشتغل قبل أي رفع للمافيا:
 *   npm run sim:mafia            (كامل: كل الأعداد والنمطين، كل تركيبات الفئات عند 9 و13 و17 لاعب، وآلاف الجولات — دقائق)
 *   npm run sim:mafia -- --all   (كل تركيبة × كل عدد مافيا: ساعة ونصف تقريباً)
 *   npm run sim:mafia -- --quick (أسرع: عينة من التركيبات)
 *   npm run sim:mafia -- --seed 7 (عشوائية ثابتة قابلة للتكرار)
 *   npm run sim:mafia -- --games 3000 --fair 20000
 *   npm run sim:mafia -- --only 3,4 (أقسام معيّنة بس، للتجربة — قبل الرفع لازم الكامل)
 *   npm run sim:mafia -- --serial (كل شي بعملية وحدة، مثل قبل — للمقارنة)
 *   npm run sim:mafia -- --workers 4 (عدد العمليات المتوازية؛ الافتراضي 6)
 *
 * التوازي: كل قسم مقسوم لشغلات مستقلة، والشغلات تتوزع على عمليات منفصلة (كل عملية تاخذ الشغلة الجاية
 * لين تخلص). العملية الرئيسية تجمع الأرقام وتطبع نفس الأسطر ونفس الفحوص بترتيب الأقسام. --serial يشغّل
 * نفس الشغلات ورا بعض بعملية وحدة. مع --seed كل شغلة عشوائيتها من البذرة ورقمها (مو من ترتيب تشغيلها).
 * ملاحظة: معرّفات اللاعبين وبذرة قائد المافيا من crypto (مو من البذرة)، فالنتائج مو متطابقة حرفياً حتى بعملية وحدة.
 *
 * يطلع بخطأ (exit 1) لو فيه تعليق أو جولة ما انتهت بفائز أو انكشف دور أو انحياز بالتوزيع أو سيناريو ساحر فشل.
 *
 * الأقسام:
 *  1) كل التركيبات: لكل عدد لاعبين (7–20) وعدد مافيا (1 إلى الأقصى) وكل مجموعة فئات إضافية تنفع، وبالنمطين — جولة لكل تركيبة.
 *  2) جولات عشوائية كثيرة بسلوك "مشاغب" (جوالات تتأخر وتنقطع، ولاعبين ما يختارون، ومنشئ يتخطى) على إعدادات مختارة.
 *  3) الساحر: سيناريوهات موجّهة لكل حالة (ومنها الساحر اللي يصير جندي: درعه، وينجو مرة وحدة).
 *  4) انتقال قرار المافيا (ضغطة تمويه بلحظة الانتقال ما تنحسب قتل)، وإعادة إرسال الاختيار (تنجح مثل الأول).
 *  5) العدالة: التوزيع حسب المقعد عبر كل الجولات، وقائد المافيا بالليلة الأولى (نفس دوال اللعبة).
 *  6) كتابات متأخرة: كل كتابة فيها موعد نهاية تعلق بالطريق 10–20 ثانية — كل مرحلة لازم تاخذ وقتها كامل
 *     من لحظة ما تنكتب (0019)، والأصوات قبل نهاية الوقت الكامل بثانية تنقبل. ونفس الجولات على قاعدة بدون 0019:
 *     لازم القسم يكشف المشكلة (مراحل توصل ناقصة وأصوات تنرفض) — وإلا الفحص ما يفحص شي.
 *  7) الفئات الجديدة: سيناريوهات موجّهة للعميل (التسريب بالليالي الفردية يوصل المافيا بنفس اللحظة وبس،
 *     يموت بعد ما يسرّب، المحقق والصحفي، ما وصلته الشاشة، النظام يختار عنه، والمدينة تفوز وهو حي،
 *     وبعد موته بأي طريقة ما فيه خطوته ولا إعلانه)،
 *     وللقناص (الطلقة تحسم الفوز على طول بالطرفين، الطبيب حي يمنع التعادل، الجندي يصدها، المنتقم ما ينفجر،
 *     المسكت ما يمنعه، الطبيب ما ينقذ، والطلقات المرفوضة: مو قناص، نفسه، ميت، طلقة ثانية، برا النقاش)،
 *     وللجوكر (يطلع بالتصويت ويفوز على طول — على القاعدة بعد 0024 وقبلها، التعادل محد يطلع، يموت بالليل
 *     أو بالقنص أو بانفجار المنتقم ويخسر، الصحفي والمحقق والعميل، وينحسب من غير المافيا بالفوز).
 */
import { MAFIA_CONFIG, MAFIA_OPTIONAL_ROLES } from "@/constants/mafia";
import { AGENT_KILLED_TEXT, agentLeakText, killAnnouncementText, mafiaLeaderId, mafiaMaxMafia, validateMafiaSettings } from "@/lib/game/mafia-engine";
import type { MafiaOptionalRole, MafiaRole, MafiaSettings } from "@/types";
import * as mafia from "@/actions/mafia";
import { CALM, MESSY, MafiaSim, ROLE_LABELS, clock, installClock, randomUUID, seededRandom, type GameResult, type Scenario, type Truth } from "./sim";
import { deckFairness, fmtSeats, leaderFairness } from "./fairness";
import { asUser } from "./fakes/supabase-server";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { format } from "node:util";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const num = (name: string, def: number) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? Number(args[i + 1]) : def;
};
const QUICK = flag("quick");
const SEED = num("seed", 0);
const GAMES = num("games", QUICK ? 300 : 2000);
const FAIR = num("fair", QUICK ? 3000 : 10000);
/** --only 3,4: أقسام معيّنة بس (للتجربة أثناء التطوير — قبل الرفع لازم الكامل) */
const ONLY = (() => {
  const i = args.indexOf("--only");
  return i >= 0 && args[i + 1] ? new Set(args[i + 1].split(",").map(Number)) : null;
})();
const section = (n: number) => !ONLY || ONLY.has(n);
/** عملية فرعية: تستقبل شغلات من العملية الرئيسية وترجع نتائجها (ما تنشغل بيدك) */
const WORKER = flag("worker");
/** عدد العمليات المتوازية — --serial أو --workers 1: كل شي بعملية وحدة */
const WORKERS = flag("serial") ? 1 : Math.max(1, Math.floor(num("workers", 6)));

const HOST_USER = "00000000-0000-4000-8000-0000000000aa";
let rnd = SEED ? seededRandom(SEED) : Math.random;
if (SEED) Math.random = seededRandom(SEED * 7919 + 13);
/** --seed: كل شغلة تبدأ بعشوائية من البذرة ورقمها — ما تتغير حسب أي عملية شغّلتها أو وش اشتغل قبلها */
function seedJob(n: number) {
  if (!SEED) return;
  rnd = seededRandom(SEED + n * 104729);
  Math.random = seededRandom(SEED * 7919 + 13 + n * 15485863);
}

type Agg = {
  games: number;
  winners: Record<string, number>;
  nights: number;
  hangs: string[];
  violations: string[];
  rolesBySeat: Map<number, Map<MafiaRole, number>>;
  leaderSeats: Map<number, number>;
  leadMoves: number;
  magician: { games: number; offered: number; picked: Record<string, number>; actedSameNight: number; diedSameNight: number; missed: number; declined: number; announced: number };
  agent: { games: number; leaks: number; sameMoment: number; mafiaSaw: number; died: number; killedByMafia: number };
  sniper: { games: number; shots: number; killed: number; shielded: number; wins: number; secondRejected: number };
  rulesTried: { agentSelf: number; magicianNew: number };
  dbOps: number;
};
const newAgg = (): Agg => ({
  games: 0,
  winners: {},
  nights: 0,
  hangs: [],
  violations: [],
  rolesBySeat: new Map(),
  leaderSeats: new Map(),
  leadMoves: 0,
  magician: { games: 0, offered: 0, picked: {}, actedSameNight: 0, diedSameNight: 0, missed: 0, declined: 0, announced: 0 },
  agent: { games: 0, leaks: 0, sameMoment: 0, mafiaSaw: 0, died: 0, killedByMafia: 0 },
  sniper: { games: 0, shots: 0, killed: 0, shielded: 0, wins: 0, secondRejected: 0 },
  rulesTried: { agentSelf: 0, magicianNew: 0 },
  dbOps: 0,
});
function add(agg: Agg, r: GameResult) {
  agg.games++;
  agg.winners[r.winner ?? "none"] = (agg.winners[r.winner ?? "none"] ?? 0) + 1;
  agg.nights += r.nights;
  agg.dbOps += r.dbOps;
  agg.leadMoves += r.leadMoves;
  agg.rulesTried.agentSelf += r.rulesTried.agentSelf;
  agg.rulesTried.magicianNew += r.rulesTried.magicianNew;
  if (r.hang) agg.hangs.push(`${r.config}: ${r.hang}`);
  for (const x of r.violations) agg.violations.push(`${r.config}: ${x}`);
  for (const [seat, role] of Object.entries(r.rolesBySeat)) {
    const m = agg.rolesBySeat.get(Number(seat)) ?? new Map();
    m.set(role, (m.get(role) ?? 0) + 1);
    agg.rolesBySeat.set(Number(seat), m);
  }
  if (r.leaderSeatNight1 !== null) agg.leaderSeats.set(r.leaderSeatNight1, (agg.leaderSeats.get(r.leaderSeatNight1) ?? 0) + 1);
  if (r.magician) {
    const m = agg.magician;
    m.games++;
    if (r.magician.offered) m.offered++;
    if (r.magician.picked) m.picked[r.magician.picked] = (m.picked[r.magician.picked] ?? 0) + 1;
    else if (r.magician.offered) m.declined++;
    if (r.magician.actedSameNight) m.actedSameNight++;
    if (r.magician.diedSameNight) m.diedSameNight++;
    if (r.magician.missed) m.missed++;
    if (r.mornings.some((x) => x.kinds.includes("magic"))) m.announced++;
  }
  if (r.agent) {
    const a = agg.agent;
    a.games++;
    a.leaks += r.agent.leaks;
    a.sameMoment += r.agent.sameMoment;
    a.mafiaSaw += r.agent.mafiaSaw;
    if (r.agent.died) a.died++;
    if (r.agent.killedByMafia) a.killedByMafia++;
  }
  if (r.sniper) {
    const s = agg.sniper;
    s.games++;
    s.shots += r.sniper.shots;
    s.killed += r.sniper.killed;
    s.shielded += r.sniper.shielded;
    s.wins += r.sniper.wins;
    s.secondRejected += r.sniper.secondRejected;
  }
}

/** إعداد فيه كل الفئات الإضافية (14 لاعب و3 مافيا: يكفي لكل الفئات ويظل بالمدينة الحد الأدنى) */
const allRoles = (mode: "hype" | "fast", extra: Partial<MafiaSettings> = {}): MafiaSettings => ({
  maxPlayers: 14,
  mafiaCount: 3,
  optionalRoles: [...MAFIA_OPTIONAL_ROLES],
  mode,
  ...extra,
});

const label = (s: MafiaSettings) => `${s.mode ?? "hype"}${s.voteMode === "secret" ? " سري" : ""} ${s.maxPlayers}p ${s.mafiaCount}m [${s.optionalRoles.join(",") || "-"}]`;

/** جولة واحدة بغرفة جديدة */
async function oneGame(sim: MafiaSim, settings: MafiaSettings, scenario?: Scenario): Promise<GameResult> {
  const { code, players } = await sim.setup(settings, HOST_USER);
  const r = await sim.playRound(code, players, HOST_USER, scenario, label(settings));
  // تنظيف الغرفة من الذاكرة
  for (const t of Object.keys(sim.db.tables)) sim.db.tables[t] = sim.db.tables[t].filter((row) => row.room_code !== code);
  return r;
}

/** جولات متتالية بنفس الغرفة ("جولة جديدة بنفس اللاعبين") */
async function sameRoomGames(sim: MafiaSim, settings: MafiaSettings, n: number, agg: Agg) {
  const { code, players } = await sim.setup(settings, HOST_USER);
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      // "جولة جديدة" ضغطة منشئ مثل الباقي (معها رقم المرحلة، وممكن تنعاد) — مخالفاتها تنحسب مع الجولة
      const again = await sim.playAgain(code, HOST_USER);
      agg.violations.push(...again.violations);
    }
    add(agg, await sim.playRound(code, players, HOST_USER, undefined, label(settings) + " again"));
    clock.advance(60_000);
  }
  for (const t of Object.keys(sim.db.tables)) sim.db.tables[t] = sim.db.tables[t].filter((row) => row.room_code !== code);
}

/** لوغاريتم دالة جاما (Lanczos) — لاحتمال ذي الحدين الدقيق */
function lgamma(x: number): number {
  const g = 7;
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
/** احتمال ذي الحدين بطرف واحد: k أو أبعد عن المتوقع (n محاولة، p احتمال) */
function binomTail(n: number, p: number, k: number): number {
  const logPmf = (i: number) => lgamma(n + 1) - lgamma(i + 1) - lgamma(n - i + 1) + i * Math.log(p) + (n - i) * Math.log(1 - p);
  let sum = 0;
  if (k >= n * p) for (let i = k; i <= n; i++) sum += Math.exp(logPmf(i));
  else for (let i = 0; i <= k; i++) sum += Math.exp(logPmf(i));
  return Math.min(1, sum);
}

/**
 * أبعد خانة (مقعد × فئة) عن المتوقع: z للعرض، والاحتمال الدقيق لصدفة بهالبعد بأي خانة من الخانات كلها
 * (ذو الحدين بالطرفين × عدد الخانات). z فوق 4 لحاله يطلع بالصدفة كثير مع مئات الخانات وعدد قليل (300 جولة)،
 * أما انحياز حقيقي فاحتماله يطلع أصغر بكثير من 0.1%.
 */
function zMax(agg: Agg, settings: MafiaSettings): { maxZ: number; worst: string; pChance: number } {
  // التوزيع المتوقع لكل فئة = عددها بالإعداد / عدد اللاعبين
  const counts: Record<string, number> = { detective: 1, doctor: 1, mafia: settings.mafiaCount };
  for (const r of settings.optionalRoles) counts[r] = 1;
  counts.citizen = settings.maxPlayers - settings.mafiaCount - 2 - settings.optionalRoles.length;
  let maxZ = 0;
  let worst = "";
  let worstTail = 1;
  let cells = 0;
  for (const [seat, m] of agg.rolesBySeat) {
    for (const [role, n] of Object.entries(counts)) {
      if (n <= 0) continue;
      cells++;
      const p = n / settings.maxPlayers;
      const exp = agg.games * p;
      const sd = Math.sqrt(agg.games * p * (1 - p));
      const k = m.get(role as MafiaRole) ?? 0;
      const z = sd ? (k - exp) / sd : 0;
      const tail = p > 0 && p < 1 ? binomTail(agg.games, p, k) : 1;
      if (tail < worstTail) worstTail = tail;
      if (Math.abs(z) > Math.abs(maxZ)) {
        maxZ = z;
        worst = `${ROLE_LABELS[role as MafiaRole]} مقعد ${seat}: ${k} والمتوقع ${exp.toFixed(0)}`;
      }
    }
  }
  return { maxZ: Number(maxZ.toFixed(2)), worst, pChance: Math.min(1, 2 * worstTail * Math.max(1, cells)) };
}

function allOptionalSubsets(): MafiaOptionalRole[][] {
  const out: MafiaOptionalRole[][] = [];
  const n = MAFIA_OPTIONAL_ROLES.length;
  for (let mask = 0; mask < 1 << n; mask++) out.push(MAFIA_OPTIONAL_ROLES.filter((_, i) => mask & (1 << i)));
  return out;
}

let failed = false;
const fail = (msg: string) => {
  failed = true;
  console.log("FAIL " + msg);
};
const ok = (msg: string) => console.log("ok   " + msg);

// ---------------------------------------------------------------------
// الأقسام كشغلات مستقلة. بعملية وحدة (--serial) تشتغل ورا بعض، وبالتوازي (الافتراضي) تتوزع على عمليات
// منفصلة: كل عملية تاخذ الشغلة الجاية لين تخلص، والرئيسية تجمع النتائج وتطبع كل قسم بترتيبه ونفس فحوصه.
// ---------------------------------------------------------------------

/** نسخة من Agg تنرسل بين العمليات (الـ Map تصير مصفوفات) */
type SerAgg = Omit<Agg, "rolesBySeat" | "leaderSeats"> & { rolesBySeat: [number, [MafiaRole, number][]][]; leaderSeats: [number, number][] };
const serAgg = (a: Agg): SerAgg => ({ ...a, rolesBySeat: [...a.rolesBySeat].map(([seat, m]) => [seat, [...m]]), leaderSeats: [...a.leaderSeats] });
const deserAgg = (x: SerAgg): Agg => ({ ...x, rolesBySeat: new Map(x.rolesBySeat.map(([seat, m]) => [seat, new Map(m)])), leaderSeats: new Map(x.leaderSeats) });
/** يجمع أرقام شغلة على أرقام شغلة ثانية (نفس الإعداد أو نفس القسم) */
function mergeAgg(into: Agg, from: Agg) {
  into.games += from.games;
  for (const [k, v] of Object.entries(from.winners)) into.winners[k] = (into.winners[k] ?? 0) + v;
  into.nights += from.nights;
  into.hangs.push(...from.hangs);
  into.violations.push(...from.violations);
  for (const [seat, m] of from.rolesBySeat) {
    const t = into.rolesBySeat.get(seat) ?? new Map<MafiaRole, number>();
    for (const [role, n] of m) t.set(role, (t.get(role) ?? 0) + n);
    into.rolesBySeat.set(seat, t);
  }
  for (const [seat, n] of from.leaderSeats) into.leaderSeats.set(seat, (into.leaderSeats.get(seat) ?? 0) + n);
  into.leadMoves += from.leadMoves;
  const m = into.magician;
  const fm = from.magician;
  m.games += fm.games;
  m.offered += fm.offered;
  for (const [k, v] of Object.entries(fm.picked)) m.picked[k] = (m.picked[k] ?? 0) + v;
  m.actedSameNight += fm.actedSameNight;
  m.diedSameNight += fm.diedSameNight;
  m.missed += fm.missed;
  m.declined += fm.declined;
  m.announced += fm.announced;
  for (const k of Object.keys(from.agent) as (keyof Agg["agent"])[]) into.agent[k] += from.agent[k];
  for (const k of Object.keys(from.sniper) as (keyof Agg["sniper"])[]) into.sniper[k] += from.sniper[k];
  for (const k of Object.keys(from.rulesTried) as (keyof Agg["rulesTried"])[]) into.rulesTried[k] += from.rulesTried[k];
  into.dbOps += from.dbOps;
}

/** القسم 1: كل التركيبات — نفس القائمة بالضبط (الشغلات تتقاسمها بالتناوب) */
function sweepConfigs(): MafiaSettings[] {
  const out: MafiaSettings[] = [];
  const subsets = allOptionalSubsets();
  // الكامل: كل الـ 64 مجموعة فئات عند 9 و13 و17 لاعب، والباقي: بدون فئات، وكل الفئات، وكل فئة لحالها؛
  // والمافيا 1 و2 و3 والأقصى. (كل شي × كل شي = ساعة ونصف — الفائدة نفسها بدقائق)
  // --all: فعلاً كل شي.
  const ALL = flag("all");
  for (const mode of ["hype", "fast"] as const) {
    for (let players = 7; players <= 20; players++) {
      const few = subsets.filter((x) => x.length === 0 || x.length === MAFIA_OPTIONAL_ROLES.length || x.length === 1);
      const subsetList = QUICK ? few : ALL || [9, 13, 17].includes(players) ? subsets : few;
      for (const optionalRoles of subsetList) {
        const maxM = mafiaMaxMafia(players, optionalRoles);
        const mafiaList = QUICK ? [1, maxM] : ALL ? Array.from({ length: maxM }, (_, i) => i + 1) : [1, 2, 3, maxM].filter((m) => m <= maxM);
        for (const mafiaCount of new Set(mafiaList)) {
          // نص التركيبات بالتصويت السري (الأعداد الفردية)، ونصها مكشوف
          const settings: MafiaSettings = { maxPlayers: players, mafiaCount, optionalRoles, mode, ...(players % 2 ? { voteMode: "secret" as const } : {}) };
          if (validateMafiaSettings(settings)) continue;
          out.push(settings);
        }
      }
    }
  }
  return out;
}

/** القسم 2: إعدادات الجولات المشاغبة */
const messyConfigs = (): MafiaSettings[] => [
  { maxPlayers: 11, mafiaCount: 3, optionalRoles: ["magician", "journalist", "soldier", "suicide", "silencer", "sheikh"], mode: "fast" },
  { maxPlayers: 11, mafiaCount: 3, optionalRoles: ["magician", "journalist", "soldier", "suicide", "silencer", "sheikh"], mode: "hype", voteMode: "secret" },
  { maxPlayers: 7, mafiaCount: 2, optionalRoles: ["magician", "soldier"], mode: "hype" },
  { maxPlayers: 20, mafiaCount: 4, optionalRoles: ["magician", "journalist", "soldier", "suicide", "silencer", "sheikh"], mode: "fast", voteMode: "secret" },
  // كل الفئات (ومنها الجديدة)
  allRoles("hype"),
  allRoles("fast", { voteMode: "secret" }),
];

/** كم شغلة للقسم 1 (بالتناوب على التركيبات)، وكم شغلة لنص "غرفة جديدة لكل جولة" بكل إعداد بالقسم 2 */
const S1_CHUNKS = 12;
const S2_PARTS = 4;

type JobOut = { agg?: SerAgg; configs?: number };
/** cost: تقدير تقريبي للوقت (ثواني على الشاحن) — الأطول يبدأ أول عشان ما تتأخر النهاية */
type Job = { id: string; section: number; cost: number; run: () => Promise<JobOut | void> };
type JobResult = { id: string; lines: string[]; failed: boolean; ms: number; out?: JobOut; error?: string };

function buildJobs(): Job[] {
  const jobs: Job[] = [];
  if (section(1)) {
    for (let k = 0; k < S1_CHUNKS; k++) {
      jobs.push({
        id: `1:${k}`,
        section: 1,
        cost: 45,
        run: async () => {
          const agg = newAgg();
          let configs = 0;
          const all = sweepConfigs();
          for (let i = k; i < all.length; i += S1_CHUNKS) {
            configs++;
            const sim = new MafiaSim(CALM, rnd);
            add(agg, await oneGame(sim, all[i]));
          }
          return { agg: serAgg(agg), configs };
        },
      });
    }
  }
  if (section(2)) {
    messyConfigs().forEach((settings, c) => {
      // نصهم بغرفة جديدة لكل جولة (مقسومين على شغلات)، ونصهم "جولة جديدة بنفس اللاعبين" (شغلة وحدة: نفس الغرفة ورا بعض)
      const half = Math.floor(GAMES / 2);
      const heavy = settings.maxPlayers >= 14 ? 1.4 : 1;
      for (let p = 0; p < S2_PARTS; p++) {
        const from = Math.floor((half * p) / S2_PARTS);
        const to = Math.floor((half * (p + 1)) / S2_PARTS);
        jobs.push({
          id: `2:${c}:${p}`,
          section: 2,
          cost: (to - from) * 0.075 * heavy,
          run: async () => {
            const agg = newAgg();
            const sim = new MafiaSim(MESSY, rnd, 0);
            for (let i = from; i < to; i++) add(agg, await oneGame(sim, settings));
            return { agg: serAgg(agg) };
          },
        });
      }
      jobs.push({
        id: `2:${c}:same`,
        section: 2,
        cost: (GAMES - half) * 0.075 * heavy,
        run: async () => {
          const agg = newAgg();
          const sim = new MafiaSim(MESSY, rnd, 0);
          await sameRoomGames(sim, settings, GAMES - half, agg);
          return { agg: serAgg(agg) };
        },
      });
    });
  }
  if (section(3)) jobs.push({ id: "3", section: 3, cost: 3, run: () => magicianScenarios() });
  if (section(4)) {
    jobs.push({ id: "4:handover", section: 4, cost: 60, run: () => handoverScenarios() });
    resendConfigs().forEach((settings, c) => jobs.push({ id: `4:resend:${c}`, section: 4, cost: 30, run: () => resendOne(settings) }));
  }
  if (section(5)) jobs.push({ id: "5", section: 5, cost: 5, run: async () => fairnessSection() });
  if (section(6)) jobs.push({ id: "6", section: 6, cost: 50, run: () => lateWriteGames() });
  if (section(7)) {
    jobs.push({
      id: "7",
      section: 7,
      cost: 5,
      run: async () => {
        await agentScenarios();
        await sniperScenarios();
        await jokerScenarios();
      },
    });
  }
  return jobs;
}

/** يشغّل شغلة وحدة ويجمع كل اللي تطبعه (log و warn و error بالترتيب) وهل فشل فيها فحص */
async function runJob(jobs: Job[], id: string): Promise<JobResult> {
  const index = jobs.findIndex((j) => j.id === id);
  const job = jobs[index];
  const lines: string[] = [];
  const saved = { log: console.log, warn: console.warn, error: console.error, failed };
  const push = (...a: unknown[]) => {
    lines.push(format(...a));
  };
  console.log = push;
  console.warn = push;
  console.error = push;
  failed = false;
  seedJob(index);
  const t = performance.now();
  let out: JobOut | undefined;
  let error: string | undefined;
  try {
    if (!job) throw new Error(`شغلة مو معروفة: ${id}`);
    out = (await job.run()) ?? undefined;
  } catch (e) {
    error = e instanceof Error ? (e.stack ?? e.message) : String(e);
  }
  const res: JobResult = { id, lines, failed: failed || Boolean(error), ms: performance.now() - t, out, error };
  console.log = saved.log;
  console.warn = saved.warn;
  console.error = saved.error;
  failed = saved.failed;
  return res;
}

const SECTION_TITLE: Record<number, string> = {
  1: "\n# 1) كل التركيبات (جولة لكل تركيبة)",
  2: `\n# 2) جولات عشوائية بسلوك مشاغب (${GAMES} لكل إعداد)`,
  3: "\n# 3) الساحر: سيناريوهات موجّهة",
  4: "\n# 4) انتقال قرار المافيا، وإعادة إرسال الاختيار",
  5: `\n# 5) العدالة (${FAIR} توزيعة لكل إعداد، بدوال اللعبة نفسها)`,
  6: "\n# 6) كتابات الغرفة تتأخر 10–20 ثانية بالطريق",
  7: "\n# 7) الفئات الجديدة: سيناريوهات موجّهة",
};

/** يطبع قسم كامل (بعد ما تخلص كل شغلاته): أسطر الشغلات بترتيبها، وللقسمين 1 و2 الجمع والفحوص */
function printSection(n: number, jobs: Job[], results: Map<string, JobResult>) {
  console.log(SECTION_TITLE[n]);
  const rs = jobs.filter((j) => j.section === n).map((j) => results.get(j.id)!);
  for (const r of rs) {
    for (const l of r.lines) console.log(l);
    if (r.failed) failed = true;
    if (r.error) fail(`الشغلة ${r.id} طاحت: ${r.error}`);
  }
  if (n === 1) reportSweep(rs);
  if (n === 2) reportMessy(rs);
}

/** القسم 1: الجمع والفحوص (نفس الأسطر اللي كانت) */
function reportSweep(rs: JobResult[]) {
  const sweep = newAgg();
  let configs = 0;
  for (const r of rs) {
    if (r.out?.agg) mergeAgg(sweep, deserAgg(r.out.agg));
    configs += r.out?.configs ?? 0;
  }
  console.log(`تركيبات: ${configs} | فائز: ${JSON.stringify(sweep.winners)} | معدل الليالي ${(sweep.nights / sweep.games).toFixed(1)} | معدل عمليات القاعدة للجولة ${Math.round(sweep.dbOps / sweep.games)}`);
  if (sweep.agent.games) console.log(`العميل بـ ${sweep.agent.games} جولة: سرّب ${sweep.agent.leaks} مرة، المافيا شافوه بنفس اللحظة ${sweep.agent.sameMoment}`);
  console.log(`محاولات مخالفة انرسلت للسيرفر وانرفضت: العميل يختار نفسه ${sweep.rulesTried.agentSelf} مرة، الساحر ياخذ عميل أو قناص أو جوكر ميت ${sweep.rulesTried.magicianNew} مرة`);
  if (sweep.sniper.games) console.log(`القناص بـ ${sweep.sniper.games} جولة: أطلق ${sweep.sniper.shots}، طلّع ${sweep.sniper.killed}، صدها الجندي ${sweep.sniper.shielded}، حسمت ${sweep.sniper.wins}`);
  if (sweep.hangs.length) fail(`تعليق في ${sweep.hangs.length} تركيبة:\n  ` + sweep.hangs.slice(0, 10).join("\n  "));
  else ok("ما فيه تعليق في أي تركيبة");
  if (sweep.winners.none) fail(`${sweep.winners.none} جولة ما انتهت بفائز`);
  else ok("كل الجولات انتهت بفائز");
  if (sweep.violations.length) fail(`${sweep.violations.length} مخالفة:\n  ` + [...new Set(sweep.violations)].slice(0, 15).join("\n  "));
  else ok("ما فيه دور انكشف لغير صاحبه، والحالات متطابقة");
}

/** القسم 2: لكل إعداد يجمع شغلاته (النص بغرف جديدة + نص نفس الغرفة) ويطبع ويفحص مثل قبل */
function reportMessy(rs: JobResult[]) {
  messyConfigs().forEach((settings, c) => {
    const agg = newAgg();
    for (const r of rs) if (r.id.startsWith(`2:${c}:`) && r.out?.agg) mergeAgg(agg, deserAgg(r.out.agg));
    const z = zMax(agg, settings);
    const leaderSeats = [...agg.leaderSeats.entries()].sort((a, b) => a[0] - b[0]).map(([seat, n]) => `${seat}:${n}`).join(" ");
    console.log(`${label(settings)}: ${agg.games} جولة | فائز ${JSON.stringify(agg.winners)} | ليالي ${(agg.nights / agg.games).toFixed(1)} | توزيع max|z|=${z.maxZ} (${z.worst}، احتمال الصدفة ${z.pChance.toPrecision(2)}) | قائد الليلة 1 حسب المقعد: ${leaderSeats} | القرار انتقل لعضو ثاني ${agg.leadMoves} مرة`);
    if (agg.magician.games) {
      const m = agg.magician;
      console.log(`   الساحر: عُرض عليه ${m.offered}/${m.games}، اختار ${JSON.stringify(m.picked)}، عدّى ${m.declined}، لعب بفئته بنفس الليلة ${m.actedSameNight}، مات بنفس الليلة ${m.diedSameNight}، مهمته ما وصلته ${m.missed}، إعلان الصباح ${m.announced}`);
    }
    if (agg.agent.games) {
      const a = agg.agent;
      console.log(`   العميل: سرّب ${a.leaks} مرة، المافيا شافوه بنفس اللحظة ${a.sameMoment}، وبشاشاتهم بالليل ${a.mafiaSaw} مرة، مات ${a.died}، ذبحوه المافيا ${a.killedByMafia}، جرّب يختار نفسه ${agg.rulesTried.agentSelf} مرة وانرفض`);
    }
    if (agg.sniper.games) {
      const sn = agg.sniper;
      console.log(`   القناص: أطلق ${sn.shots} مرة بـ ${sn.games} جولة، طلّع ${sn.killed}، صدها الجندي ${sn.shielded}، حسمت اللعبة ${sn.wins}، طلقة ثانية انرفضت ${sn.secondRejected}`);
    }
    if (agg.hangs.length) fail(`تعليق ${agg.hangs.length}:\n  ` + agg.hangs.slice(0, 5).join("\n  "));
    if (agg.winners.none) fail(`${agg.winners.none} جولة بدون فائز`);
    if (agg.violations.length) fail(`${agg.violations.length} مخالفة:\n  ` + [...new Set(agg.violations)].slice(0, 10).join("\n  "));
    const biased = Math.abs(z.maxZ) > 4 && z.pChance < 0.001;
    if (biased) fail(`انحياز بالتوزيع: ${z.worst} (z=${z.maxZ}، احتمال الصدفة ${z.pChance.toPrecision(2)})`);
    if (!agg.hangs.length && !agg.winners.none && !agg.violations.length && !biased) ok(`${label(settings)} سليم`);
  });
}

/** القسم 5: العدالة (نفس الأسطر اللي كانت) */
function fairnessSection() {
  const deck = deckFairness(FAIR);
  const biased = deck.filter((r) => r.biased);
  console.log(`buildRoleDeck: ${deck.length} إعداد، أعلى |z| ${Math.max(...deck.map((r) => r.maxAbsZ))}`);
  // بعشرات الآلاف من القيم، واحدة فوق 4 بالصدفة ممكنة؛ انحياز حقيقي يطلع فوق 5 ويتكرر
  if (deck.some((r) => r.maxAbsZ > 5)) fail("انحياز في توزيع الأدوار: " + deck.filter((r) => r.maxAbsZ > 5).map((r) => `${r.players}p ${r.mafia}m ${r.optional}`).join(", "));
  else ok(`توزيع الأدوار عادل${biased.length ? ` (${biased.length} قيمة بين 4 و5 — ضمن الصدفة)` : ""}`);
  for (const [players, mafiaCount] of [[7, 2], [11, 3], [16, 4]] as const) {
    const r = leaderFairness(FAIR, { maxPlayers: players, mafiaCount, optionalRoles: [] }, () => randomUUID());
    const line = `قائد الليلة 1 (${players}p ${mafiaCount}m): أقل مقعد ${(r.night1LowestSeatShare * 100).toFixed(1)}% (العادل ${(100 / mafiaCount).toFixed(1)}%) | المنشئ يقود لما يكون مافيا ${(r.hostLeadsWhenMafiaShare * 100).toFixed(1)}% | حسب المقعد ${fmtSeats(r.night1BySeat)} | max|z| ${r.maxAbsZ}`;
    if (r.biased) fail(line);
    else ok(line);
  }
}

/** العملية الفرعية: تقول "جاهزة"، وكل ما توصلها شغلة تشغّلها وترجع نتيجتها، لين توصلها "اطلعي" */
function workerMain() {
  installClock();
  const jobs = buildJobs();
  let chain = Promise.resolve();
  process.on("message", (msg) => {
    const m = msg as { type: "job"; id: string } | { type: "exit" };
    chain = chain.then(async () => {
      if (m.type === "exit") process.exit(0);
      const result = await runJob(jobs, m.id);
      process.send!({ type: "done", result });
    });
  });
  process.send!({ type: "ready" });
}

/** التوازي: n عمليات منفصلة، كل وحدة تاخذ الشغلة الجاية (الأطول أول) لين تخلص الشغلات */
async function runParallel(jobs: Job[], n: number, onDone: (r: JobResult) => void) {
  const queue = [...jobs].sort((a, b) => b.cost - a.cost);
  const self = fileURLToPath(import.meta.url);
  const workerArgs = [...args.filter((a) => a !== "--serial"), "--worker"];
  await Promise.all(
    Array.from(
      { length: Math.min(n, queue.length) },
      () =>
        new Promise<void>((resolve) => {
          const child = fork(self, workerArgs, { stdio: ["ignore", "inherit", "inherit", "ipc"] });
          let current: Job | null = null;
          const next = () => {
            current = queue.shift() ?? null;
            child.send(current ? { type: "job", id: current.id } : { type: "exit" });
          };
          child.on("message", (msg) => {
            const m = msg as { type: "ready" } | { type: "done"; result: JobResult };
            if (m.type === "done") onDone(m.result);
            next();
          });
          child.on("exit", (code) => {
            // العملية طاحت وسط شغلة: الشغلة فاشلة (والباقي تاخذه العمليات الثانية)
            if (current) onDone({ id: current.id, lines: [], failed: true, ms: 0, error: `العملية ${child.pid} طلعت (${code}) وسط الشغلة` });
            current = null;
            resolve();
          });
        })
    )
  );
}

async function main() {
  if (WORKER) return workerMain();
  installClock();
  const t0 = performance.now();
  const jobs = buildJobs();
  const n = Math.min(WORKERS, Math.max(1, jobs.length));
  console.log(`محاكي المافيا — ${QUICK ? "سريع" : "كامل"}${SEED ? ` (بذرة ${SEED})` : ""} — ${n > 1 ? `${n} عمليات متوازية` : "عملية وحدة"}`);

  // كل قسم ينطبع أول ما تخلص شغلاته وكل اللي قبله انطبع
  const results = new Map<string, JobResult>();
  const sections = [...new Set(jobs.map((j) => j.section))].sort((a, b) => a - b);
  let printed = 0;
  const onDone = (r: JobResult) => {
    results.set(r.id, r);
    while (printed < sections.length && jobs.filter((j) => j.section === sections[printed]).every((j) => results.has(j.id))) {
      printSection(sections[printed], jobs, results);
      printed++;
    }
  };
  if (n > 1) await runParallel(jobs, n, onDone);
  else for (const j of jobs) onDone(await runJob(jobs, j.id));
  // شغلات ما رجعت (كل العمليات طاحت): فشل، والأقسام الباقية تنطبع باللي وصل
  for (const j of jobs) if (!results.has(j.id)) onDone({ id: j.id, lines: [], failed: true, ms: 0, error: "ما اشتغلت (العمليات طلعت قبلها)" });

  const wall = (performance.now() - t0) / 1000;
  const work = [...results.values()].reduce((x, r) => x + r.ms, 0) / 1000;
  const longest = [...results.values()].sort((a, b) => b.ms - a.ms).slice(0, 3).map((r) => `${r.id} ${(r.ms / 1000).toFixed(0)}ث`).join("، ");
  console.log(`\nالوقت: ${wall.toFixed(0)} ثانية — ${n > 1 ? `${n} عمليات متوازية` : "عملية وحدة"} | مجموع وقت الشغلات ${work.toFixed(0)} ثانية | ${jobs.length} شغلة، أطولها: ${longest}`);
  console.log(`\n${failed ? "فيه فشل — راجع الأسطر FAIL فوق" : "كل الفحوص نجحت"} (${wall.toFixed(0)} ثانية)`);
  process.exit(failed ? 1 : 0);
}

// ---------------------------------------------------------------------
// سيناريوهات الساحر
// ---------------------------------------------------------------------

/** يرجع معرّف لاعب بفئة معيّنة (من الحقيقة اللي يعرفها المحاكي) */
const byRole = (roles: Record<string, MafiaRole>, role: MafiaRole, alive?: Set<string>) =>
  Object.keys(roles).find((id) => roles[id] === role && (!alive || alive.has(id)));

/** ذبح عشوائي للمافيا بالسيناريوهات: مو زميل ولا الساحر (عشان السيناريو ما يخرب لو مات الساحر بالصدفة) */
const mafiaRandomPick = (options: { id: string }[], roles: Record<string, MafiaRole>, originalRoles: Record<string, MafiaRole>, avoid: (string | undefined)[] = []) => {
  const opts = options.filter((o) => roles[o.id] !== "mafia" && originalRoles[o.id] !== "magician" && !avoid.includes(o.id));
  return opts.length ? opts[Math.floor(Math.random() * opts.length)].id : undefined;
};

async function magicianScenarios() {
  const base = (mode: "hype" | "fast"): MafiaSettings => ({ maxPlayers: 9, mafiaCount: 2, optionalRoles: ["magician", "soldier", "journalist"], mode });

  for (const mode of ["hype", "fast"] as const) {
    for (const target of ["detective", "doctor", "soldier"] as const) {
      // المافيا تذبح صاحب الفئة بالليلة الأولى (الجندي: الليلة 1 درعه، الليلة 2 يموت)، والطبيب يحمي غيره.
      // الليلة اللي بعدها الساحر يختار الفئة ويستخدمها بنفس الليلة.
      const scenario: Scenario = {
        name: `${mode}: الساحر ياخذ ${ROLE_LABELS[target]}`,
        hostRole: "magician",
        pick: ({ step, options, alive, roles, originalRoles }) => {
          if (step === "mafia") {
            const t = byRole(originalRoles, target, alive);
            return t && options.some((o) => o.id === t) ? t : mafiaRandomPick(options, roles, originalRoles);
          }
          if (step === "doctor") {
            // الطبيب الأصلي يحمي أي أحد غير الهدف (عشان الذبح ينجح)؛ الساحر-الطبيب يحمي عشوائي
            const t = byRole(originalRoles, target, alive);
            const safe = options.filter((o) => o.id !== t);
            return safe.length ? safe[Math.floor(Math.random() * safe.length)].id : undefined;
          }
          if (step === "magician") {
            const want = options.find((o) => o.name === ROLE_LABELS[target]);
            return want ? want.id : null;
          }
          return undefined;
        },
        // عشان الجولة ما تنتهي بسرعة: التصويت تخطي دايماً
        vote: () => null,
      };
      const sim = new MafiaSim(CALM, Math.random);
      const { code, players } = await sim.setup(base(mode), HOST_USER);
      const r = await sim.playRound(code, players, HOST_USER, scenario, scenario.name);
      const m = r.magician!;
      const acts = sim.db.rows("mafia_actions").filter((a) => a.room_code === code);
      const magicianId = players.find((p) => p.isHost)!.id;
      const pickRow = acts.find((a) => a.actor_id === magicianId && a.step === "magician" && a.target_id);
      const slainRow = acts.find((a) => a.step === "slain:night");
      const sameNightAct = pickRow ? acts.find((a) => a.actor_id === magicianId && a.night === pickRow.night && a.step === target) : null;
      const secret = sim.db.rows("mafia_secrets").find((s) => s.player_id === magicianId);
      const finalRole = secret?.role;
      // السريع: شاشة وحدة — بطاقة وحدة، والشخص بنفس الطلب (الجندي: الدرع بس، ودرعه جديد —
      // إلا لو المافيا ضربوه بليلة بعدها فراح الدرع الجديد)
      const fastOk = mode !== "fast" || (m.fastCards === 1 && m.pickedWithPerson === (target !== "soldier"));
      const hitLater = Boolean(pickRow) && acts.some((a) => a.step === "mafia" && a.target_id === magicianId && (a.night as number) > (pickRow!.night as number));
      const shieldOk = target !== "soldier" || secret?.soldier_shield_used === false || hitLater;
      const detail = `عُرض=${m.offered} اختار=${m.picked ? ROLE_LABELS[m.picked] : "-"} بليلة ${m.pickedNight ?? "-"} | الميت بالليل مسجّل=${Boolean(slainRow)} | فئته بالنهاية=${finalRole} | تعليق=${r.hang ?? "-"} | مخالفات=${r.violations.length}${mode === "fast" ? ` | بطاقات الشاشة=${m.fastCards} مع شخص=${m.pickedWithPerson}` : ""}`;
      const needsAct = target !== "soldier";
      const pass = Boolean(pickRow) && m.picked === target && (!needsAct || Boolean(sameNightAct) || m.diedSameNight) && fastOk && shieldOk && !r.hang && r.violations.length === 0;
      if (pass) ok(`${scenario.name}: ${detail}${needsAct ? ` | لعب بها بنفس الليلة=${Boolean(sameNightAct)}` : " | درع جديد"}`);
      else fail(`${scenario.name}: ${detail} | لعب بها بنفس الليلة=${Boolean(sameNightAct)} ${r.violations.slice(0, 3).join("; ")}`);
      for (const t of Object.keys(sim.db.tables)) sim.db.tables[t] = sim.db.tables[t].filter((row) => row.room_code !== code);
    }

    // انفجار المنتقم بالليل يفتح البطاقة مثل ذبح المافيا (اللي طلع بالتصويت ما يفتحها — فحصها تحت).
    // المحقق/الطبيب: المنتقم يختارهم، والمافيا تذبح المنتقم بالليلة 1 فينفجر عليهم. الجندي: الليلة 1 المافيا تاخذ درعه،
    // والليلة 2 المنتقم يختاره والمافيا تذبح المنتقم. الطبيب الأصلي يحمي غيرهم عشان الانفجار ما ينحبس.
    for (const target of ["detective", "doctor", "soldier"] as const) {
      const bombNight = target === "soldier" ? 2 : 1;
      const scenario: Scenario = {
        name: `${mode}: ${ROLE_LABELS[target]} يموت بانفجار المنتقم — الساحر ياخذ بطاقته الليلة اللي بعدها`,
        hostRole: "magician",
        pick: ({ step, options, alive, roles, originalRoles, night }) => {
          const victim = byRole(originalRoles, target, alive);
          const avenger = byRole(originalRoles, "suicide", alive);
          if (step === "suicide") {
            // الجندي: الليلة 1 هدف ثاني (ما يختار نفس الهدف ليلتين)، والليلة 2 الجندي
            if (target === "soldier" && night < bombNight) {
              const other = options.filter((o) => o.id !== victim);
              return other.length ? other[0].id : undefined;
            }
            return victim && options.some((o) => o.id === victim) ? victim : undefined;
          }
          if (step === "mafia") {
            if (target === "soldier" && night === 1) return victim && options.some((o) => o.id === victim) ? victim : undefined;
            if (night === bombNight) return avenger && options.some((o) => o.id === avenger) ? avenger : undefined;
            return mafiaRandomPick(options, roles, originalRoles);
          }
          if (step === "doctor") {
            const safe = options.filter((o) => o.id !== victim && o.id !== avenger && originalRoles[o.id] !== "doctor");
            return safe.length ? safe[Math.floor(Math.random() * safe.length)].id : undefined;
          }
          if (step === "magician") {
            const want = options.find((o) => o.name === ROLE_LABELS[target]);
            return want ? want.id : null;
          }
          return undefined;
        },
        vote: () => null,
      };
      const sim = new MafiaSim(CALM, Math.random);
      const settings: MafiaSettings = { maxPlayers: 9, mafiaCount: 2, optionalRoles: ["magician", "soldier", "suicide"], mode };
      const { code, players } = await sim.setup(settings, HOST_USER);
      const r = await sim.playRound(code, players, HOST_USER, scenario, scenario.name);
      const m = r.magician!;
      const acts = sim.db.rows("mafia_actions").filter((a) => a.room_code === code);
      const originalRoles = sim.originalRoles(code);
      const victimId = byRole(originalRoles, target);
      const avengerId = byRole(originalRoles, "suicide");
      const magicianId = players.find((p) => p.isHost)!.id;
      const kill = acts.find((a) => a.night === bombNight && a.step === "mafia");
      const slain = acts.find((a) => a.step === "slain:night" && a.actor_id === victimId);
      const bombMorning = r.mornings.find((x) => x.night === bombNight);
      const bombAnnounced = Boolean(bombMorning?.kinds.includes("bomb")) && Boolean(bombMorning?.targets.includes(victimId ?? ""));
      const pickRow = acts.find((a) => a.actor_id === magicianId && a.step === "magician" && a.target_id);
      const detail = `المافيا ذبحوا المنتقم بالليلة ${bombNight}=${kill?.target_id === avengerId} | الانفجار أخذ ${ROLE_LABELS[target]}=${bombAnnounced} | مسجّل ميت بالليل=${Boolean(slain)} (ليلة ${slain?.night ?? "-"}) | الساحر اختار=${m.picked ? ROLE_LABELS[m.picked] : "-"} بليلة ${m.pickedNight ?? "-"} | ليالي=${r.nights} | مخالفات=${r.violations.length}`;
      const pass = kill?.target_id === avengerId && bombAnnounced && slain?.night === bombNight && m.picked === target && m.pickedNight === bombNight + 1 && Boolean(pickRow) && !r.hang && r.violations.length === 0;
      if (pass) ok(`${scenario.name}: ${detail}`);
      else fail(`${scenario.name}: ${detail} | ${r.hang ?? ""} ${r.violations.slice(0, 3).join("; ")}`);
      for (const t of Object.keys(sim.db.tables)) sim.db.tables[t] = sim.db.tables[t].filter((row) => row.room_code !== code);
    }

    // الساحر يصير جندي (درع جديد): الليلة 1 المافيا تاخذ درع الجندي، والليلة 2 يموت، والليلة 3 الساحر ياخذ بطاقته.
    //  same:  المافيا يهاجمونه بنفس ليلة اختياره (3) → ينجو بإعلان الجندي، والليلة 4 مرة ثانية بدون درع → يموت
    //  later: ما يهاجمونه ليلة اختياره (درعه يظل)، والليلة 4 → ينجو مرة، والليلة 5 → يموت
    // الطبيب يحمي واحد من المافيا دايماً (عشان ما يخرب الهجوم)، والتصويت تخطي.
    for (const variant of ["same", "later"] as const) {
      const pickNight = 3;
      const firstHit = variant === "same" ? pickNight : pickNight + 1;
      const scenario: Scenario = {
        name: `${mode}: الساحر يصير جندي — ${variant === "same" ? "يهاجمونه بنفس الليلة ثم مرة ثانية" : "ما يهاجمونه ليلتها، ثم مرتين بعدها"}`,
        hostRole: "magician",
        pick: ({ step, options, alive, roles, originalRoles, night }) => {
          const soldier = byRole(originalRoles, "soldier", alive);
          const magician = byRole(originalRoles, "magician", alive);
          if (step === "mafia") {
            if (night < pickNight) return soldier && options.some((o) => o.id === soldier) ? soldier : undefined;
            if (night >= firstHit) return magician && options.some((o) => o.id === magician) ? magician : undefined;
            return mafiaRandomPick(options, roles, originalRoles);
          }
          if (step === "doctor") return options.find((o) => roles[o.id] === "mafia")?.id;
          if (step === "magician") return options.find((o) => o.name === ROLE_LABELS.soldier)?.id ?? null;
          return undefined;
        },
        vote: () => null,
      };
      const sim = new MafiaSim(CALM, Math.random);
      const { code, players } = await sim.setup({ maxPlayers: 9, mafiaCount: 2, optionalRoles: ["magician", "soldier"], mode }, HOST_USER);
      const r = await sim.playRound(code, players, HOST_USER, scenario, scenario.name);
      const host = players.find((p) => p.isHost)!;
      const m = r.magician!;
      const morning = (n: number) => r.mornings.find((x) => x.night === n);
      const soldierLine = `المافيا حاولوا يذبحون ${host.name}… بس طلع الجندي ودافع عن نفسه ونجا!`;
      const savedBySoldier = (n: number) => Boolean(morning(n)?.texts.some((t, i) => t === soldierLine && morning(n)!.kinds[i] === "soldier"));
      const killed = (n: number) => Boolean(morning(n)?.kinds.some((k, i) => k === "kill" && morning(n)!.targets[i] === host.id));
      const shieldAt = (n: number) => morning(n)?.shieldUsed[host.id];
      const problems: string[] = [];
      if (r.hang) problems.push(`تعليق: ${r.hang}`);
      if (r.violations.length) problems.push(`مخالفات: ${r.violations.slice(0, 2).join("; ")}`);
      if (m.picked !== "soldier" || m.pickedNight !== pickNight) problems.push(`اختار ${m.picked ?? "-"} بليلة ${m.pickedNight ?? "-"} (المتوقع الجندي بليلة ${pickNight})`);
      if (variant === "later") {
        if (savedBySoldier(pickNight) || killed(pickNight)) problems.push("انهاجم ليلة اختياره وهو المفروض لا");
        if (shieldAt(pickNight) !== false) problems.push(`درعه بعد ليلة اختياره: ${shieldAt(pickNight) === undefined ? "مو جندي" : "راح"} (المتوقع باقي)`);
      }
      if (!savedBySoldier(firstHit)) problems.push(`ما طلع إعلان الجندي الصحيح بصباح الليلة ${firstHit}: ${JSON.stringify(morning(firstHit)?.texts ?? [])}`);
      if (killed(firstHit)) problems.push(`مات بالليلة ${firstHit} ودرعه جديد`);
      if (shieldAt(firstHit) !== true) problems.push(`درعه بعد أول هجوم: ${shieldAt(firstHit) === false ? "باقي" : "؟"} (المتوقع راح)`);
      if (!killed(firstHit + 1)) problems.push(`ما مات بالهجوم الثاني (الليلة ${firstHit + 1}): ${JSON.stringify(morning(firstHit + 1)?.texts ?? [])}`);
      const detail = `اختار ${m.picked ? ROLE_LABELS[m.picked] : "-"} بليلة ${m.pickedNight ?? "-"} | الدرع بعد ليلة الاختيار: ${shieldAt(pickNight) === false ? "باقي" : shieldAt(pickNight) ? "راح" : "-"} | نجا بإعلان الجندي بليلة ${firstHit}=${savedBySoldier(firstHit)} | مات بالهجوم الثاني (ليلة ${firstHit + 1})=${killed(firstHit + 1)}`;
      if (problems.length) fail(`${scenario.name}: ${problems.join(" | ")} | ${detail}`);
      else ok(`${scenario.name}: ${detail}`);
      for (const t of Object.keys(sim.db.tables)) sim.db.tables[t] = sim.db.tables[t].filter((row) => row.room_code !== code);
    }

    // الحالات الخاصة
    const offeredNames = new Set<string>();
    const special: { name: string; scenario: Scenario; check: (r: GameResult, sim: MafiaSim, code: string, players: Truth[]) => string | null }[] = [
      {
        name: `${mode}: المحقق طلع بالتصويت — الساحر ما يُعرض عليه`,
        scenario: {
          name: "vote",
          hostRole: "magician",
          pick: ({ step, options, roles, alive, originalRoles }) => {
            if (step === "magician") for (const o of options) offeredNames.add(o.name);
            if (step === "mafia") {
              // المافيا ما يذبحون المحقق أبداً
              const d = byRole(originalRoles, "detective", alive);
              const opts = options.filter((o) => o.id !== d && roles[o.id] !== "mafia");
              return opts.length ? opts[Math.floor(Math.random() * opts.length)].id : undefined;
            }
            if (step === "magician") return options[0]?.id ?? null;
            return undefined;
          },
          vote: (p, round, roles) => (round === 1 ? byRole(roles, "detective") ?? null : null),
        },
        check: () => (offeredNames.has(ROLE_LABELS.detective) ? "عُرض على الساحر مكان محقق طلع بالتصويت" : null),
      },
      {
        name: `${mode}: الساحر ما يختار — الخيار يظل له الليلة الجاية`,
        scenario: {
          name: "decline",
          hostRole: "magician",
          pick: ({ step, options, alive, roles, originalRoles, night }) => {
            if (step === "mafia") {
              const t = byRole(originalRoles, "detective", alive);
              return t && options.some((o) => o.id === t) ? t : mafiaRandomPick(options, roles, originalRoles);
            }
            if (step === "doctor") {
              const t = byRole(originalRoles, "detective", alive);
              const safe = options.filter((o) => o.id !== t);
              return safe.length ? safe[0].id : undefined;
            }
            if (step === "magician") return night <= 2 ? null : options[0]?.id ?? null;
            return undefined;
          },
          vote: () => null,
        },
        check: (r, sim, code, players) => {
          const magicianId = players.find((p) => p.isHost)!.id;
          const acts = sim.db.rows("mafia_actions").filter((a) => a.room_code === code && a.actor_id === magicianId && a.step === "magician");
          const skipped = acts.filter((a) => !a.target_id).map((a) => a.night);
          const picked = acts.find((a) => a.target_id);
          if (!skipped.length) return "ما عدّى ولا ليلة";
          if (!picked) return `عدّى الليالي ${skipped.join(",")} وما انعرض عليه بعدها (مات؟ ${!sim.aliveIds(code).has(magicianId)})`;
          if ((picked.night as number) <= Math.max(...(skipped as number[]))) return "اختار قبل ما يعدّي؟";
          return null;
        },
      },
      {
        name: `${mode}: جوال الساحر ما توصله الشاشة — ما يختار النظام عنه ويظل الخيار`,
        scenario: {
          name: "offline",
          hostRole: "magician",
          pick: ({ step, options, alive, roles, originalRoles, night }) => {
            if (step === "mafia") {
              const t = byRole(originalRoles, "detective", alive);
              return t && options.some((o) => o.id === t) ? t : mafiaRandomPick(options, roles, originalRoles);
            }
            if (step === "doctor") {
              const t = byRole(originalRoles, "detective", alive);
              const safe = options.filter((o) => o.id !== t);
              return safe.length ? safe[0].id : undefined;
            }
            // من الليلة 3 يختار أكيد (العشوائي كان يعدّي كل الليالي بالصدفة ~1% فيفشل السيناريو بدون سبب)
            if (step === "magician" && night >= 3) return options[0]?.id ?? null;
            return undefined;
          },
          ackDelay: (p, night, roles) => (roles[p.id] === "magician" && night === 2 ? Infinity : undefined),
          vote: () => null,
        },
        check: (r, sim, code, players) => {
          const magicianId = players.find((p) => p.isHost)!.id;
          const acts = sim.db.rows("mafia_actions").filter((a) => a.room_code === code && a.actor_id === magicianId);
          const auto2 = acts.find((a) => a.night === 2 && a.step === "magician");
          if (auto2) return "النظام اختار عن الساحر وهو ما وصلته الشاشة";
          const missed = acts.find((a) => a.night === 2 && a.step === "missed:magician");
          if (!missed) return "ما انسجّل إن مهمته ما وصلته بالليلة 2";
          const later = acts.find((a) => (a.night as number) >= 3 && a.step === "magician" && a.target_id);
          if (!later && sim.aliveIds(code).has(magicianId) && r.nights >= 3) return "ما انعرض عليه الخيار بالليلة 3";
          return null;
        },
      },
      {
        name: `${mode}: الساحر يختار البطاقة ويموت بنفس الليلة`,
        scenario: {
          name: "dies",
          hostRole: "magician",
          pick: ({ step, options, alive, originalRoles, night }) => {
            if (step === "mafia") {
              const t = night === 1 ? byRole(originalRoles, "detective", alive) : byRole(originalRoles, "magician", alive);
              return t && options.some((o) => o.id === t) ? t : undefined;
            }
            if (step === "doctor") {
              const t = night === 1 ? byRole(originalRoles, "detective", alive) : byRole(originalRoles, "magician", alive);
              const safe = options.filter((o) => o.id !== t);
              return safe.length ? safe[0].id : undefined;
            }
            if (step === "magician") return options.find((o) => o.name === ROLE_LABELS.detective)?.id ?? null;
            return undefined;
          },
          vote: () => null,
        },
        check: (r, sim, code, players) => {
          const magicianId = players.find((p) => p.isHost)!.id;
          const m = r.magician!;
          if (!m.picked) return "ما اختار";
          if (sim.aliveIds(code).has(magicianId) && r.winner === null) return "ما مات";
          const final = sim.room(code).final_roles?.find((f) => f.playerId === magicianId);
          if (final && final.originalRole !== "magician") return "الفئة الأصلية ضاعت";
          // صباح ليلة اختياره: إعلان موته + "الساحر اختار فئة" مع بعض (لو ما انتهت اللعبة بتلك الليلة)
          const morning = r.mornings.find((x) => x.night === m.pickedNight);
          if (morning) {
            if (!morning.kinds.includes("kill") || !morning.targets.includes(magicianId)) return "ما طلع إعلان موت الساحر";
            if (morning.kinds.filter((k) => k === "magic").length !== 1) return `إعلان الساحر طلع ${morning.kinds.filter((k) => k === "magic").length} مرة`;
            if (morning.kinds.indexOf("magic") < morning.kinds.indexOf("kill")) return "إعلان الساحر قبل إعلان موته";
          } else if (r.winner === null) return "ما فيه صباح بعد ليلة اختياره";
          return null;
        },
      },
      {
        name: `${mode}: ماتوا اثنين قبل ما يختار — يختار وحدة بس`,
        scenario: {
          name: "two",
          hostRole: "magician",
          pick: ({ step, options, alive, roles, originalRoles, night }) => {
            if (step === "mafia") {
              const t = night === 1 ? byRole(originalRoles, "detective", alive) : night === 2 ? byRole(originalRoles, "doctor", alive) : undefined;
              return t && options.some((o) => o.id === t) ? t : mafiaRandomPick(options, roles, originalRoles);
            }
            if (step === "doctor") {
              const t = byRole(originalRoles, "detective", alive);
              const safe = options.filter((o) => o.id !== t && !originalRoles[o.id]?.startsWith("doc"));
              return safe.length ? safe[0].id : undefined;
            }
            if (step === "magician") return night <= 2 ? null : options.length === 2 ? options[1].id : options[0]?.id ?? null;
            return undefined;
          },
          vote: () => null,
        },
        check: (r, sim, code, players) => {
          const magicianId = players.find((p) => p.isHost)!.id;
          const acts = sim.db.rows("mafia_actions").filter((a) => a.room_code === code && a.actor_id === magicianId && a.step === "magician" && a.target_id);
          if (acts.length !== 1) return `اختار ${acts.length} مرة`;
          const later = sim.db.rows("mafia_actions").some((a) => a.room_code === code && a.actor_id === magicianId && a.step === "magician" && (a.night as number) > (acts[0].night as number));
          if (later) return "انعرض عليه الاختيار مرة ثانية بعد ما اختار";
          // السريع: شاشة وحدة ببطاقتين، واختار البطاقة والشخص بطلب واحد
          if (mode === "fast" && r.magician!.fastCards !== 2) return `بطاقات الشاشة الواحدة=${r.magician!.fastCards} (المتوقع 2)`;
          if (mode === "fast" && !r.magician!.pickedWithPerson) return "ما اختار الشخص مع البطاقة بنفس الطلب";
          return null;
        },
      },
    ];
    for (const s of special) {
      const sim = new MafiaSim(CALM, Math.random);
      const { code, players } = await sim.setup(base(mode), HOST_USER);
      const r = await sim.playRound(code, players, HOST_USER, s.scenario, s.name);
      const problem = r.hang ? `تعليق: ${r.hang}` : r.violations.length ? `مخالفات: ${r.violations.slice(0, 2).join("; ")}` : s.check(r, sim, code, players);
      const m = r.magician!;
      const magicMornings = r.mornings.filter((x) => x.kinds.includes("magic")).map((x) => x.night);
      const detail = `عُرض=${m.offered} اختار=${m.picked ? ROLE_LABELS[m.picked] : "-"} بليلة ${m.pickedNight ?? "-"} | إعلان الساحر بصباح الليالي [${magicMornings.join(",")}] | ليالي=${r.nights} فائز=${r.winner}`;
      if (problem) fail(`${s.name}: ${problem} | ${detail}`);
      else ok(`${s.name}: ${detail}`);
      for (const t of Object.keys(sim.db.tables)) sim.db.tables[t] = sim.db.tables[t].filter((row) => row.room_code !== code);
    }
  }
}

// ---------------------------------------------------------------------
// العميل
// ---------------------------------------------------------------------

/** جولة سيناريو بغرفة جديدة: يرجّع النتيجة والقاعدة الوهمية (للفحص) ثم ينظف. legacyWinner = القاعدة قبل 0024 */
async function scenarioGame(
  settings: MafiaSettings,
  scenario: Scenario,
  check: (r: GameResult, sim: MafiaSim, code: string, players: Truth[]) => string | null,
  legacyWinner = false
) {
  const sim = new MafiaSim(CALM, Math.random);
  sim.db.legacyWinnerCheck = legacyWinner;
  const { code, players } = await sim.setup(settings, HOST_USER);
  const r = await sim.playRound(code, players, HOST_USER, scenario, scenario.name);
  const problem = r.hang ? `تعليق: ${r.hang}` : r.violations.length ? `مخالفات: ${r.violations.slice(0, 3).join("; ")}` : check(r, sim, code, players);
  for (const t of Object.keys(sim.db.tables)) sim.db.tables[t] = sim.db.tables[t].filter((row) => row.room_code !== code);
  return { r, problem };
}

const report = (name: string, problem: string | null, detail: string) => (problem ? fail(`${name}: ${problem} | ${detail}`) : ok(`${name}: ${detail}`));

/** ذبح عشوائي للمافيا بسيناريوهات العميل: مو زميل، ومو اللي نبيه يعيش (العميل وغيره) */
const killAvoiding = (options: { id: string }[], roles: Record<string, MafiaRole>, avoid: (string | undefined)[]) => {
  const opts = options.filter((o) => roles[o.id] !== "mafia" && !avoid.includes(o.id));
  return opts.length ? opts[Math.floor(Math.random() * opts.length)].id : undefined;
};

async function agentScenarios() {
  for (const mode of ["hype", "fast"] as const) {
    const base: MafiaSettings = { maxPlayers: 9, mafiaCount: 2, optionalRoles: ["agent"], mode };
    const morningOf = (r: GameResult, n: number) => r.mornings.find((m) => m.night === n);

    // 1) يسرّب بكل ليلة فردية، والمافيا يشوفونه بنفس اللحظة، وبالزوجية ما عنده مهمة
    {
      const name = `${mode}: العميل يسرّب بالليالي الفردية`;
      const { r, problem } = await scenarioGame(
        base,
        {
          name,
          hostRole: "agent",
          pick: ({ step, options, roles, alive, originalRoles }) => {
            const agent = byRole(originalRoles, "agent", alive);
            const detective = byRole(roles, "detective", alive);
            if (step === "agent") return detective && options.some((o) => o.id === detective) ? detective : undefined;
            if (step === "mafia") return killAvoiding(options, roles, [agent, detective]);
            return undefined;
          },
          vote: () => null,
        },
        (r) => {
          const odd = Array.from({ length: r.nights }, (_, i) => i + 1).filter((n) => n % 2 === 1);
          if (JSON.stringify(r.agent!.leakNights) !== JSON.stringify(odd)) return `سرّب بالليالي [${r.agent!.leakNights}] والمتوقع [${odd}]`;
          if (r.agent!.sameMoment !== odd.length) return `المافيا شافوه بنفس اللحظة ${r.agent!.sameMoment} من ${odd.length}`;
          if (mode === "hype" && JSON.stringify(r.agent!.stepNights) !== JSON.stringify(odd)) return `خطوته طلعت بالليالي [${r.agent!.stepNights}] والمتوقع [${odd}]`;
          if (!morningOf(r, 1)?.kinds.includes("agent_leak")) return "ما طلع إعلان العميل بصباح الليلة 1";
          if (morningOf(r, 2)?.kinds.includes("agent_leak")) return "طلع إعلان العميل بصباح ليلة زوجية";
          return null;
        }
      );
      report(name, problem, `ليالي=${r.nights} سرّب بالليالي [${r.agent?.leakNights}] شافوه بنفس اللحظة=${r.agent?.sameMoment} وبشاشاتهم=${r.agent?.mafiaSaw} فائز=${r.winner}`);
    }

    // 2) المافيا يذبحون العميل بالغلط (بعد ما سرّب): التسريب يوصل، وإعلانه يطلع ذاك الصبح (سرّب قبل يموت)،
    //    وسطر الذبح بعده "تم اغتيال العميل"، وبالليلة الفردية اللي بعدها ما فيه خطوته ولا إعلانه
    {
      const name = `${mode}: المافيا يذبحون العميل بالغلط بعد ما سرّب`;
      const { r, problem } = await scenarioGame(
        base,
        {
          name,
          pick: ({ step, options, roles, alive, originalRoles, night }) => {
            const agent = byRole(originalRoles, "agent", alive);
            if (step === "mafia") return night === 1 && agent && options.some((o) => o.id === agent) ? agent : killAvoiding(options, roles, []);
            if (step === "doctor") return options.find((o) => o.id !== agent)?.id;
            return undefined;
          },
          vote: () => null,
        },
        (r, sim, code, players) => {
          const agentId = players.find((p) => sim.originalRoles(code)[p.id] === "agent")!.id;
          const m1 = morningOf(r, 1);
          if (!m1?.kinds.some((k, i) => k === "kill" && m1.targets[i] === agentId)) return "العميل ما انذبح بالليلة 1";
          if (JSON.stringify(r.agent!.leakNights) !== "[1]") return `التسريبات بالليالي [${r.agent!.leakNights}] (المتوقع [1])`;
          if (r.agent!.sameMoment !== 1) return "المافيا ما شافوا التسريب بنفس اللحظة";
          if (!m1.kinds.includes("agent_leak")) return "ما طلع إعلان العميل بصباح ليلة موته (سرّب قبل يموت)";
          const agentName = players.find((p) => p.id === agentId)!.name;
          const killText = m1.texts[m1.kinds.findIndex((k, i) => k === "kill" && m1.targets[i] === agentId)];
          if (killText !== killAnnouncementText(agentName, true) || !killText.endsWith(AGENT_KILLED_TEXT)) return `سطر الذبح: ${killText}`;
          const m3 = morningOf(r, 3);
          if (!m3) return "اللعبة خلصت قبل صباح الليلة 3 (ما ينفحص اللي بعد موته)";
          if (m3.kinds.includes("agent_leak")) return "إعلان العميل طلع بعد موته";
          if (r.agent!.stepNights.includes(3)) return "خطوة العميل طلعت بالليلة 3 وهو ميت";
          return null;
        }
      );
      const m1 = morningOf(r, 1);
      report(
        name,
        problem,
        `ذبحوه=${r.agent?.killedByMafia} سرّب بالليالي [${r.agent?.leakNights}] خطوته بالليالي [${r.agent?.stepNights}] صباح 1: [${m1?.kinds.join("، ")}] سطر الذبح: ${m1?.texts.find((t) => t.includes(AGENT_KILLED_TEXT))} | صباح 3: [${morningOf(r, 3)?.kinds.join("، ")}] ليالي=${r.nights} فائز=${r.winner}`
      );
    }

    // 3) المحقق يحقق مع العميل: "عميل!" له بس، والصبح "تحقيق فاشل"
    {
      const name = `${mode}: المحقق يحقق مع العميل`;
      const { r, problem } = await scenarioGame(
        base,
        {
          name,
          pick: ({ step, options, roles, alive, originalRoles, night }) => {
            const agent = byRole(originalRoles, "agent", alive);
            const detective = byRole(roles, "detective", alive);
            if (step === "detective" && night === 1) return agent;
            if (step === "mafia") return killAvoiding(options, roles, [agent, detective]);
            return undefined;
          },
          vote: () => null,
        },
        (r, sim, code) => {
          const acts = sim.db.rows("mafia_actions").filter((a) => a.room_code === code && a.night === 1 && a.step === "detective");
          const agentId = Object.entries(sim.originalRoles(code)).find(([, role]) => role === "agent")?.[0];
          if (acts[0]?.target_id !== agentId) return "المحقق ما حقق مع العميل";
          const m1 = morningOf(r, 1);
          if (!m1) return "ما فيه صباح";
          if (m1.kinds.includes("investigate_hit")) return "طلع \"تحقيق صحيح\" على العميل";
          if (!m1.kinds.includes("investigate_miss")) return "ما طلع \"تحقيق فاشل\"";
          return null;
        }
      );
      report(name, problem, `صباح 1: [${morningOf(r, 1)?.kinds.join("، ")}] فائز=${r.winner}`);
    }

    // 4) الصحفي يكشف العميل للكل: "العميل"
    {
      const name = `${mode}: الصحفي يكشف العميل`;
      const { r, problem } = await scenarioGame(
        { ...base, optionalRoles: ["agent", "journalist"] },
        {
          name,
          pick: ({ step, roles, alive, originalRoles, options, night }) => {
            const agent = byRole(originalRoles, "agent", alive);
            if (step === "journalist" && night === 1) return agent;
            if (step === "mafia") return killAvoiding(options, roles, [agent, byRole(roles, "journalist", alive)]);
            return undefined;
          },
          vote: () => null,
        },
        (r) => {
          const text = morningOf(r, 1)?.texts.find((t) => t.startsWith("الصحفي كشف"));
          return text?.endsWith("فئته العميل") ? null : `كشف الصحفي: ${text}`;
        }
      );
      report(name, problem, `${morningOf(r, 1)?.texts.find((t) => t.startsWith("الصحفي كشف"))}`);
    }

    // 5) جوال العميل ما توصله الشاشة: ما يتسرّب شي، والإعلان ما يطلع (يطلع بس لو سرّب فعلاً)
    {
      const name = `${mode}: جوال العميل ما توصله الشاشة بالليلة 1`;
      const { r, problem } = await scenarioGame(
        base,
        {
          name,
          ackDelay: (p, night, roles) => (roles[p.id] === "agent" && night === 1 ? Infinity : undefined),
          pick: ({ step, options, roles, alive, originalRoles }) => (step === "mafia" ? killAvoiding(options, roles, [byRole(originalRoles, "agent", alive)]) : undefined),
          vote: () => null,
        },
        (r, sim, code) => {
          const missed = sim.db.rows("mafia_actions").some((a) => a.room_code === code && a.night === 1 && a.step === "missed:agent");
          if (!missed) return "ما انسجّل إن شاشته ما وصلت";
          if (r.agent!.leakNights.includes(1)) return "تسرّب شي وهو ما وصلته الشاشة";
          if (morningOf(r, 1)?.kinds.includes("agent_leak")) return "الإعلان طلع وهو ما سرّب";
          return null;
        }
      );
      report(name, problem, `سرّب بالليالي [${r.agent?.leakNights}] صباح 1: [${morningOf(r, 1)?.kinds.join("، ")}] ليالي=${r.nights}`);
    }

    // 6) العميل ما اختار (الشاشة وصلته): النظام يختار عنه، والتسريب يوصل
    {
      const name = `${mode}: العميل ما اختار — النظام يختار عنه`;
      const { r, problem } = await scenarioGame(
        base,
        {
          name,
          noPick: (p, night, step, roles) => roles[p.id] === "agent" && night === 1,
          pick: ({ step, options, roles, alive, originalRoles }) => (step === "mafia" ? killAvoiding(options, roles, [byRole(originalRoles, "agent", alive)]) : undefined),
          vote: () => null,
        },
        (r) => (r.agent!.leakNights.includes(1) ? null : "ما تسرّب شي بالليلة 1")
      );
      report(name, problem, `سرّب بالليالي [${r.agent?.leakNights}] ليالي=${r.nights}`);
    }

    // 7) المدينة تطلّع المافيا كلهم والعميل حي: المدينة تفوز (العميل مو من عدد المافيا)
    {
      const name = `${mode}: المافيا ماتوا كلهم والعميل حي — المدينة تفوز`;
      const { r, problem } = await scenarioGame(
        { ...base, maxPlayers: 11 },
        {
          name,
          pick: ({ step, options, roles, alive, originalRoles }) => (step === "mafia" ? killAvoiding(options, roles, [byRole(originalRoles, "agent", alive)]) : undefined),
          vote: (p, round, roles, alive) => alive.find((x) => roles[x.id] === "mafia" && x.id !== p.id)?.id ?? null,
        },
        (r, sim, code, players) => {
          const agentId = players.find((p) => sim.originalRoles(code)[p.id] === "agent")!.id;
          if (r.winner !== "town") return `الفائز ${r.winner}`;
          if (!sim.aliveIds(code).has(agentId)) return "العميل مات (السيناريو المفروض يخليه)";
          return null;
        }
      );
      report(name, problem, `فائز=${r.winner} ليالي=${r.nights}`);
    }

    // 8–11) العميل يموت بطريقة غير ذبح المافيا (التصويت، القناص، المنشئ، المنتقم): بالليلة الفردية اللي بعدها
    //       (الليلة 3) ما فيه خطوته ولا إعلانه، وما تطلع "تم اغتيال العميل" أبداً
    const afterDeath = (r: GameResult, sim: MafiaSim, code: string, players: Truth[]) => {
      const agentId = players.find((p) => sim.originalRoles(code)[p.id] === "agent")!.id;
      if (sim.aliveIds(code).has(agentId)) return "العميل ما مات";
      const at3 = r.agent!.aliveAtNight[3];
      if (at3 !== false) return at3 === undefined ? "اللعبة ما وصلت الليلة 3" : "العميل حي بالليلة 3";
      const m3 = morningOf(r, 3);
      if (!m3) return "اللعبة خلصت قبل صباح الليلة 3";
      if (m3.kinds.includes("agent_leak")) return "إعلان العميل طلع بعد موته";
      if (r.agent!.stepNights.includes(3)) return "خطوة العميل طلعت بالليلة 3 وهو ميت";
      if (r.agent!.leakNights.some((n) => n > 1)) return `سرّب بعد موته [${r.agent!.leakNights}]`;
      if (r.mornings.some((m) => m.texts.some((t) => t.includes(AGENT_KILLED_TEXT)))) return `"${AGENT_KILLED_TEXT}" طلعت وهو ما انذبح من المافيا`;
      return null;
    };
    const deathDetail = (r: GameResult) =>
      `سرّب بالليالي [${r.agent?.leakNights}] خطوته بالليالي [${r.agent?.stepNights}] صباح 1: [${morningOf(r, 1)?.kinds.join("، ")}] صباح 3: [${morningOf(r, 3)?.kinds.join("، ")}] ليالي=${r.nights} فائز=${r.winner}`;
    const death11: MafiaSettings = { ...base, maxPlayers: 11 };
    const agentOf = (roles: Record<string, MafiaRole>, alive: Truth[]) => alive.find((x) => roles[x.id] === "agent")?.id;

    // 8) يطلع بالتصويت باليوم الأول
    {
      const name = `${mode}: العميل يطلع بالتصويت — بعدها ما فيه خطوته ولا إعلانه`;
      const { r, problem } = await scenarioGame(
        death11,
        {
          name,
          allVote: true,
          pick: ({ step, options, roles, alive, originalRoles }) => (step === "mafia" ? killAvoiding(options, roles, [byRole(originalRoles, "agent", alive)]) : undefined),
          vote: (p, round, roles, alive) => {
            const agent = agentOf(roles, alive);
            return round === 1 && agent && p.id !== agent ? agent : null;
          },
        },
        (r, sim, code, players) =>
          r.agent!.aliveAtNight[1] === true && r.agent!.aliveAtNight[2] === false ? afterDeath(r, sim, code, players) : "العميل ما طلع بتصويت اليوم الأول"
      );
      report(name, problem, deathDetail(r));
    }

    // 9) القناص يقنصه بأول نقاش
    {
      const name = `${mode}: القناص يقنص العميل — بعدها ما فيه خطوته ولا إعلانه`;
      const { r, problem } = await scenarioGame(
        { ...death11, optionalRoles: ["agent", "sniper"] },
        {
          name,
          pick: ({ step, options, roles, alive, originalRoles }) =>
            step === "mafia" ? killAvoiding(options, roles, [byRole(originalRoles, "agent", alive), byRole(roles, "sniper", alive)]) : undefined,
          snipe: (p, night, roles, alive) => (night === 1 ? agentOf(roles, alive) ?? null : null),
          vote: () => null,
        },
        (r, sim, code, players) =>
          r.sniper?.killed === 1 && r.agent!.aliveAtNight[2] === false ? afterDeath(r, sim, code, players) : `الطلقة ما طلّعت العميل باليوم الأول (طلّعت ${r.sniper?.killed})`
      );
      report(name, problem, deathDetail(r));
    }

    // 10) المنشئ يذبحه (غشاش) بأول نقاش
    {
      const name = `${mode}: المنشئ يذبح العميل (غشاش) — بعدها ما فيه خطوته ولا إعلانه`;
      let killed = false;
      const { r, problem } = await scenarioGame(
        death11,
        {
          name,
          hostRole: "citizen",
          pick: ({ step, options, roles, alive, originalRoles }) => (step === "mafia" ? killAvoiding(options, roles, [byRole(originalRoles, "agent", alive)]) : undefined),
          vote: () => null,
          onPhase: async (phase, h) => {
            if (phase !== "discussion" || h.night !== 1 || killed) return;
            killed = true;
            const agentId = h.players.find((p) => h.sim.originalRoles(h.code)[p.id] === "agent")!.id;
            const res = await asUser(HOST_USER, () => mafia.killCheaterMafiaPlayer({ roomCode: h.code, playerId: agentId, seq: h.seq }));
            if (!res.success) h.v(`ذبح المنشئ للعميل انرفض: ${res.error}`);
          },
        },
        (r, sim, code, players) => (killed && r.agent!.aliveAtNight[2] === false ? afterDeath(r, sim, code, players) : "المنشئ ما ذبح العميل باليوم الأول")
      );
      report(name, problem, deathDetail(r));
    }

    // 11) المنتقم: المافيا يذبحونه بالليلة 1 وهدفه العميل — العميل سرّب قبل يموت (إعلانه يطلع ذاك الصبح)
    {
      const name = `${mode}: المنتقم ياخذ العميل معه — إعلانه ذاك الصبح بس، وبعدها لا`;
      const { r, problem } = await scenarioGame(
        { ...death11, optionalRoles: ["agent", "suicide"] },
        {
          name,
          pick: ({ step, options, roles, alive, originalRoles, night }) => {
            const agent = byRole(originalRoles, "agent", alive);
            const avenger = byRole(originalRoles, "suicide", alive);
            if (step === "suicide") return agent && options.some((o) => o.id === agent) ? agent : undefined;
            if (step === "doctor") return options.find((o) => o.id !== agent && o.id !== avenger)?.id;
            if (step === "mafia") return night === 1 && avenger && options.some((o) => o.id === avenger) ? avenger : killAvoiding(options, roles, []);
            return undefined;
          },
          vote: () => null,
        },
        (r, sim, code, players) => {
          const m1 = morningOf(r, 1);
          if (!m1?.kinds.includes("bomb")) return `المنتقم ما انفجر (صباح 1: [${m1?.kinds}])`;
          if (!m1.kinds.includes("agent_leak")) return "ما طلع إعلان العميل بصباح ليلة موته (سرّب قبل يموت)";
          return afterDeath(r, sim, code, players);
        }
      );
      report(name, problem, deathDetail(r));
    }
  }
}

// ---------------------------------------------------------------------
// القناص
// ---------------------------------------------------------------------

async function sniperScenarios() {
  for (const mode of ["hype", "fast"] as const) {
    const morningOf = (r: GameResult, n: number) => r.mornings.find((m) => m.night === n);
    const announcementsAt = (sim: MafiaSim, code: string) => sim.room(code).announcements ?? [];

    // 1) يطلق على آخر مافيا بأول نقاش: المدينة تفوز على طول (بدون تصويت)
    {
      const name = `${mode}: القناص يطلق على آخر مافيا — المدينة تفوز على طول`;
      const { r, problem } = await scenarioGame(
        { maxPlayers: 9, mafiaCount: 1, optionalRoles: ["sniper"], mode },
        {
          name,
          pick: ({ step, options, roles, alive }) => (step === "mafia" ? killAvoiding(options, roles, [byRole(roles, "sniper", alive)]) : undefined),
          snipe: (p, night, roles, alive) => alive.find((x) => roles[x.id] === "mafia")?.id ?? null,
          vote: () => null,
        },
        (r, sim, code) => {
          if (r.winner !== "town") return `الفائز ${r.winner}`;
          if (r.sniper!.wins !== 1) return "الطلقة ما حسمت";
          if (sim.db.rows("mafia_votes").some((x) => x.room_code === code)) return "صار تصويت بعد الطلقة";
          if (!announcementsAt(sim, code).some((a) => a.kind === "snipe")) return "إعلان الطلقة مو على شاشة النهاية";
          return null;
        }
      );
      report(name, problem, `فائز=${r.winner} ليالي=${r.nights} طلقات=${r.sniper?.shots}`);
    }

    // 2) يطلق على مواطن: يطلع، والنقاش يكمّل، والميت ما يصوّت
    {
      const name = `${mode}: القناص يطلق على مواطن — يطلع والنقاش يكمّل والميت ما يصوّت`;
      let victim: string | undefined;
      const { r, problem } = await scenarioGame(
        { maxPlayers: 9, mafiaCount: 2, optionalRoles: ["sniper"], mode },
        {
          name,
          pick: ({ step, options, roles, alive }) => (step === "mafia" ? killAvoiding(options, roles, [byRole(roles, "sniper", alive)]) : undefined),
          snipe: (p, night, roles, alive) => {
            if (night !== 1) return null;
            victim = alive.find((x) => roles[x.id] === "citizen")?.id;
            return victim ?? null;
          },
          vote: () => null,
        },
        (r, sim, code) => {
          if (!victim) return "ما فيه مواطن";
          if (sim.aliveIds(code).has(victim)) return "المواطن ما طلع";
          if (sim.db.rows("mafia_votes").some((x) => x.room_code === code && x.voter_id === victim)) return "الميت صوّت";
          if (r.nights < 2) return "اللعبة ما كمّلت بعد الطلقة";
          return null;
        }
      );
      report(name, problem, `ليالي=${r.nights} فائز=${r.winner} طلّع=${r.sniper?.killed}`);
    }

    // 3) الطلقة توصّل المافيا للتعادل والطبيب ميت: المافيا تفوز على طول
    {
      const name = `${mode}: الطلقة توصّل التعادل والطبيب ميت — المافيا تفوز على طول`;
      const { r, problem } = await scenarioGame(
        { maxPlayers: 7, mafiaCount: 2, optionalRoles: ["sniper"], mode },
        {
          name,
          pick: ({ step, options, roles, alive, night }) => {
            if (step === "mafia") return night === 1 ? byRole(roles, "doctor", alive) : options.find((o) => roles[o.id] === "citizen")?.id;
            if (step === "doctor") return options.find((o) => roles[o.id] === "mafia")?.id;
            return undefined;
          },
          snipe: (p, night, roles, alive) => (night === 2 ? alive.find((x) => roles[x.id] === "citizen")?.id ?? null : null),
          vote: () => null,
        },
        (r) => (r.winner !== "mafia" ? `الفائز ${r.winner}` : r.sniper!.wins !== 1 ? "الطلقة ما حسمت" : null)
      );
      report(name, problem, `فائز=${r.winner} ليالي=${r.nights} حسمت=${r.sniper?.wins}`);
    }

    // 4) نفس التعادل والطبيب حي: اللعب يكمّل
    {
      const name = `${mode}: الطلقة توصّل التعادل والطبيب حي — اللعب يكمّل`;
      const { r, problem } = await scenarioGame(
        { maxPlayers: 7, mafiaCount: 2, optionalRoles: ["sniper"], mode },
        {
          name,
          pick: ({ step, options, roles }) => {
            if (step === "mafia") return options.find((o) => roles[o.id] === "citizen")?.id;
            if (step === "doctor") return options.find((o) => roles[o.id] === "mafia")?.id;
            return undefined;
          },
          snipe: (p, night, roles, alive) => (night === 2 ? alive.find((x) => roles[x.id] === "detective")?.id ?? null : null),
          vote: () => null,
        },
        (r) => (r.sniper!.shots !== 1 ? "ما أطلق" : r.sniper!.wins ? "الطلقة حسمت والطبيب حي" : r.nights < 3 ? "اللعبة ما كمّلت" : null)
      );
      report(name, problem, `فائز=${r.winner} ليالي=${r.nights}`);
    }

    // 5) يطلق على الجندي ودرعه باقي: ينجو وينكشف ويروح درعه، والذبح بعدها يطلّعه
    {
      const name = `${mode}: القناص يطلق على الجندي ودرعه باقي`;
      let soldier: string | undefined;
      const { r, problem } = await scenarioGame(
        { maxPlayers: 9, mafiaCount: 2, optionalRoles: ["sniper", "soldier"], mode },
        {
          name,
          pick: ({ step, options, roles, alive, night }) => {
            soldier ??= byRole(roles, "soldier");
            if (step === "mafia") return night === 2 && soldier && options.some((o) => o.id === soldier) ? soldier : killAvoiding(options, roles, [soldier, byRole(roles, "sniper", alive)]);
            if (step === "doctor") return options.find((o) => o.id !== soldier)?.id;
            return undefined;
          },
          snipe: (p, night, roles) => (night === 1 ? byRole(roles, "soldier") ?? null : null),
          vote: () => null,
        },
        (r) => {
          if (r.sniper!.shielded !== 1) return "الجندي ما صدها";
          const m2 = morningOf(r, 2);
          if (m2 && !m2.kinds.some((k, i) => k === "kill" && m2.targets[i] === soldier)) return `الجندي ما مات بالذبح بعد ما راح درعه: ${JSON.stringify(m2.texts)}`;
          return null;
        }
      );
      report(name, problem, `صدها=${r.sniper?.shielded} صباح 2: ${morningOf(r, 2)?.kinds.join("،")}`);
    }

    // 6) يطلق على المنتقم: يطلع وما ينفجر
    {
      const name = `${mode}: القناص يطلق على المنتقم — ما ينفجر`;
      let avengerTarget: string | null = null;
      const { r, problem } = await scenarioGame(
        { maxPlayers: 9, mafiaCount: 2, optionalRoles: ["sniper", "suicide"], mode },
        {
          name,
          pick: ({ step, options, roles, alive }) => {
            if (step === "suicide") return (avengerTarget = options.find((o) => roles[o.id] === "citizen")?.id ?? options[0]?.id ?? null);
            if (step === "mafia") return killAvoiding(options, roles, [byRole(roles, "suicide", alive), byRole(roles, "sniper", alive), avengerTarget ?? undefined]);
            return undefined;
          },
          snipe: (p, night, roles) => (night === 1 ? byRole(roles, "suicide") ?? null : null),
          vote: () => null,
        },
        (r, sim, code) => {
          const avenger = byRole(sim.originalRoles(code), "suicide");
          if (!avenger || sim.aliveIds(code).has(avenger)) return "المنتقم ما طلع";
          if (r.mornings.some((m) => m.kinds.includes("bomb"))) return "انفجر";
          return r.sniper!.killed === 1 ? null : "الطلقة ما طلّعته";
        }
      );
      report(name, problem, `طلّع=${r.sniper?.killed} ليالي=${r.nights}`);
    }

    // 7) المسكت سكّت القناص: يقدر يطلق عادي
    {
      const name = `${mode}: المسكت سكّت القناص — يقدر يطلق`;
      const { r, problem } = await scenarioGame(
        { maxPlayers: 9, mafiaCount: 2, optionalRoles: ["sniper", "silencer"], mode },
        {
          name,
          pick: ({ step, options, roles, alive, night }) => {
            // ليلة 1 بس (ما يقدر يسكّت نفس الشخص ليلتين ورا بعض)
            if (step === "silencer" && night === 1) return byRole(roles, "sniper", alive);
            if (step === "mafia") return killAvoiding(options, roles, [byRole(roles, "sniper", alive)]);
            return undefined;
          },
          snipe: (p, night, roles, alive) => (night === 1 ? alive.find((x) => roles[x.id] === "citizen")?.id ?? null : null),
          vote: () => null,
        },
        (r) => {
          const silenced = morningOf(r, 1)?.kinds.includes("silence");
          return !silenced ? "ما انسكّت" : r.sniper!.shots !== 1 ? "ما قدر يطلق" : null;
        }
      );
      report(name, problem, `أطلق=${r.sniper?.shots}`);
    }

    // 8) الطبيب حمى الهدف الليلة اللي قبل: الطلقة تطلّعه (الحماية للذبح بالليل بس)
    {
      const name = `${mode}: الطبيب حمى الهدف بالليل — الطلقة تطلّعه`;
      let protectedId: string | undefined;
      const { r, problem } = await scenarioGame(
        { maxPlayers: 9, mafiaCount: 2, optionalRoles: ["sniper"], mode },
        {
          name,
          pick: ({ step, options, roles, alive, night }) => {
            if (step === "doctor" && night === 1) return (protectedId = options.find((o) => roles[o.id] === "citizen")?.id);
            if (step === "mafia") return killAvoiding(options, roles, [byRole(roles, "sniper", alive), protectedId]);
            return undefined;
          },
          snipe: (p, night) => (night === 1 ? protectedId ?? null : null),
          vote: () => null,
        },
        (r, sim, code) => (!protectedId ? "ما حمى" : sim.aliveIds(code).has(protectedId) ? "نجا من الطلقة" : null)
      );
      report(name, problem, `طلّع=${r.sniper?.killed}`);
    }

    // 9) طلقات مرفوضة وما تغيّر شي: لاعب مو قناص، على نفسه، على ميت، برا النقاش (الليل والتصويت)، وطلقة ثانية
    {
      const name = `${mode}: طلقات مرفوضة`;
      const rejected: string[] = [];
      const accepted: string[] = [];
      const tryShot = async (h: { code: string; players: Truth[]; sim: MafiaSim; seq: number }, who: "sniper" | "other", target: "self" | "dead" | "alive", label: string) => {
        const roles = h.sim.roles(h.code);
        const alive = h.sim.aliveIds(h.code);
        const sniper = h.players.find((p) => roles[p.id] === "sniper")!;
        const other = h.players.find((p) => roles[p.id] === "citizen" && alive.has(p.id));
        const shooter = who === "sniper" ? sniper : other;
        const dead = h.players.find((p) => !alive.has(p.id));
        const t = target === "self" ? shooter : target === "dead" ? dead : h.players.find((p) => alive.has(p.id) && p.id !== shooter?.id);
        if (!shooter || !t) return;
        const deadBefore = alive.size;
        const res = await mafia.shootMafiaSniper({ roomCode: h.code, token: shooter.token, targetId: t.id, seq: h.seq });
        (res.success ? accepted : rejected).push(`${label}${res.success ? "" : `: ${res.error}`}`);
        if (h.sim.aliveIds(h.code).size !== deadBefore) accepted.push(`${label} غيّرت مين حي`);
      };
      const { problem } = await scenarioGame(
        { maxPlayers: 9, mafiaCount: 2, optionalRoles: ["sniper"], mode },
        {
          name,
          pick: ({ step, options, roles, alive }) => (step === "mafia" ? killAvoiding(options, roles, [byRole(roles, "sniper", alive)]) : undefined),
          snipe: (p, night, roles, alive) => (night === 2 ? alive.find((x) => roles[x.id] === "citizen")?.id ?? null : null),
          vote: () => null,
          onPhase: async (phase, h) => {
            if (phase === "night_act" && h.night === 1) await tryShot(h, "sniper", "alive", "بالليل");
            if (phase === "voting" && h.night === 1) await tryShot(h, "sniper", "alive", "وقت التصويت");
            if (phase === "discussion" && h.night === 1) {
              await tryShot(h, "other", "alive", "لاعب مو قناص");
              await tryShot(h, "sniper", "self", "على نفسه");
              await tryShot(h, "sniper", "dead", "على ميت");
            }
            if (phase === "discussion" && h.night === 3) await tryShot(h, "sniper", "alive", "طلقة ثانية");
          },
        },
        (r) => (accepted.length ? `انقبلت: ${accepted.join("، ")}` : rejected.length < 5 ? `انجربت ${rejected.length} بس` : r.sniper!.shots !== 1 ? "الطلقة الأصلية ما انقبلت" : null)
      );
      report(name, problem, `انرفضت ${rejected.length}: ${rejected.join(" | ")}`);
    }
  }
}

// ---------------------------------------------------------------------
// الجوكر
// ---------------------------------------------------------------------

async function jokerScenarios() {
  for (const mode of ["hype", "fast"] as const) {
    const morningOf = (r: GameResult, n: number) => r.mornings.find((m) => m.night === n);
    const base: MafiaSettings = { maxPlayers: 9, mafiaCount: 2, optionalRoles: ["joker"], mode };

    // 1) يطلع بالتصويت: يفوز لحاله على طول — بعد 0024 (winner = joker) وقبله (فاضي + إعلان joker_win)
    for (const legacy of [false, true]) {
      const name = `${mode}: الجوكر يطلع بالتصويت — يفوز لحاله على طول${legacy ? " (القاعدة قبل 0024)" : ""}`;
      const { r, problem } = await scenarioGame(
        base,
        {
          name,
          pick: ({ step, options, roles, alive }) => (step === "mafia" ? killAvoiding(options, roles, [byRole(roles, "joker", alive)]) : undefined),
          vote: (p, round, roles, alive) => (roles[p.id] === "joker" ? null : alive.find((x) => roles[x.id] === "joker")?.id ?? null),
          allVote: true,
        },
        (r, sim, code) => {
          const room = sim.room(code);
          if (r.winner !== "joker") return `الفائز ${r.winner}`;
          if (room.winner !== (legacy ? null : "joker")) return `winner بالغرفة ${room.winner}`;
          if (r.nights !== 1) return `اللعبة كمّلت بعد ما طلع (${r.nights} ليالي)`;
          if (room.vote_result?.reason !== "player") return "نتيجة التصويت ما انحفظت مع النهاية";
          return null;
        },
        legacy
      );
      report(name, problem, `فائز=${r.winner} ليالي=${r.nights}`);
    }

    // 2) تعادل بين الجوكر ولاعب ثاني: محد يطلع واللعبة تكمّل
    {
      const name = `${mode}: تعادل بين الجوكر ولاعب — محد يطلع`;
      let jokerAliveAfterTie = false;
      const { r, problem } = await scenarioGame(
        base,
        {
          name,
          pick: ({ step, options, roles, alive }) => (step === "mafia" ? killAvoiding(options, roles, [byRole(roles, "joker", alive)]) : undefined),
          allVote: true,
          vote: (p, round, roles, alive) => {
            if (round !== 1) return null;
            const voters = [...alive].sort((a, b) => a.seat - b.seat);
            const J = voters.find((x) => roles[x.id] === "joker")!;
            const T = voters.find((x) => roles[x.id] === "citizen" && x.id !== J.id)!;
            if (p.id === J.id) return T.id;
            if (p.id === T.id) return J.id;
            const rest = voters.filter((x) => x.id !== J.id && x.id !== T.id);
            const k = Math.floor(rest.length / 2);
            const i = rest.findIndex((x) => x.id === p.id);
            return i < k ? J.id : i < 2 * k ? T.id : null;
          },
          onPhase: async (phase, h) => {
            if (phase === "night_act" && h.night === 2) {
              const jokerId = Object.entries(h.sim.roles(h.code)).find(([, role]) => role === "joker")?.[0];
              jokerAliveAfterTie = Boolean(jokerId && h.sim.aliveIds(h.code).has(jokerId));
            }
          },
        },
        (r) => (r.winner === "joker" ? "الجوكر فاز بالتعادل" : r.nights < 2 ? "اللعبة ما كمّلت" : !jokerAliveAfterTie ? "الجوكر طلع بالتعادل" : null)
      );
      report(name, problem, `فائز=${r.winner} ليالي=${r.nights}`);
    }

    // 3) ينذبح بالليل: يخسر واللعبة تكمّل
    {
      const name = `${mode}: الجوكر ينذبح بالليل — يخسر واللعبة تكمّل`;
      const { r, problem } = await scenarioGame(
        base,
        {
          name,
          pick: ({ step, options, roles, alive, night }) => {
            const J = byRole(roles, "joker", alive);
            if (step === "mafia") return night === 1 && J ? J : killAvoiding(options, roles, []);
            if (step === "doctor") return options.find((o) => o.id !== J)?.id;
            return undefined;
          },
          vote: () => null,
        },
        (r, sim, code) => {
          const J = byRole(sim.originalRoles(code), "joker")!;
          if (sim.aliveIds(code).has(J)) return "الجوكر ما مات";
          return r.winner === "joker" ? "الجوكر فاز" : r.nights < 2 ? "اللعبة ما كمّلت" : null;
        }
      );
      report(name, problem, `فائز=${r.winner} ليالي=${r.nights}`);
    }

    // 4) القناص يطلق على الجوكر: يخسر واللعبة تكمّل
    {
      const name = `${mode}: القناص يطلق على الجوكر — يخسر`;
      const { r, problem } = await scenarioGame(
        { ...base, optionalRoles: ["joker", "sniper"] },
        {
          name,
          pick: ({ step, options, roles, alive }) => (step === "mafia" ? killAvoiding(options, roles, [byRole(roles, "joker", alive), byRole(roles, "sniper", alive)]) : undefined),
          snipe: (p, night, roles) => (night === 1 ? byRole(roles, "joker") ?? null : null),
          vote: () => null,
        },
        (r, sim, code) => {
          const J = byRole(sim.originalRoles(code), "joker")!;
          return sim.aliveIds(code).has(J) ? "الجوكر ما مات" : r.winner === "joker" ? "الجوكر فاز" : r.nights < 2 ? "اللعبة ما كمّلت" : null;
        }
      );
      report(name, problem, `فائز=${r.winner} ليالي=${r.nights}`);
    }

    // 5) المنتقم يطلع بالتصويت وينفجر على الجوكر: الجوكر يخسر (مات بالانفجار مو بالتصويت)
    {
      const name = `${mode}: المنتقم يطلع بالتصويت وينفجر على الجوكر — الجوكر يخسر`;
      const { r, problem } = await scenarioGame(
        { ...base, optionalRoles: ["joker", "suicide"] },
        {
          name,
          pick: ({ step, options, roles, alive }) => {
            const J = byRole(roles, "joker", alive);
            if (step === "suicide") return J;
            if (step === "mafia") return killAvoiding(options, roles, [J, byRole(roles, "suicide", alive)]);
            if (step === "doctor") return options.find((o) => roles[o.id] === "mafia")?.id;
            return undefined;
          },
          allVote: true,
          vote: (p, round, roles, alive) => (round === 1 ? (roles[p.id] === "suicide" ? null : alive.find((x) => roles[x.id] === "suicide")?.id ?? null) : null),
        },
        (r, sim, code) => {
          const J = byRole(sim.originalRoles(code), "joker")!;
          if (sim.aliveIds(code).has(J)) return "الجوكر ما مات بالانفجار";
          return r.winner === "joker" ? "الجوكر فاز وهو مات بالانفجار" : null;
        }
      );
      report(name, problem, `فائز=${r.winner} ليالي=${r.nights}`);
    }

    // 6) الصحفي يكشفه "مواطن"، والمحقق "مو مافيا" والصبح "تحقيق فاشل"، والعميل يسرّبه "الجوكر"
    {
      const name = `${mode}: الصحفي والمحقق والعميل مع الجوكر`;
      const { r, problem } = await scenarioGame(
        { maxPlayers: 11, mafiaCount: 2, optionalRoles: ["joker", "journalist", "agent"], mode },
        {
          name,
          pick: ({ step, options, roles, alive, night }) => {
            const J = byRole(roles, "joker", alive);
            if (night === 1 && (step === "journalist" || step === "detective" || step === "agent")) return J;
            if (step === "mafia") return killAvoiding(options, roles, [J, byRole(roles, "journalist", alive), byRole(roles, "detective", alive)]);
            return undefined;
          },
          vote: () => null,
        },
        (r, sim, code) => {
          const m1 = morningOf(r, 1);
          const J = byRole(sim.originalRoles(code), "joker")!;
          const name = sim.db.rows("mafia_players").find((p) => p.id === J)?.display_name;
          if (!m1?.texts.includes(`الصحفي كشف: ${name} فئته مواطن`)) return `الصحفي: ${m1?.texts.find((t) => t.startsWith("الصحفي"))}`;
          if (m1.kinds.includes("investigate_hit") || !m1.kinds.includes("investigate_miss")) return "إعلان التحقيق مع الجوكر";
          const leak = sim.leakRows(code).find((l) => l.night === 1);
          if (!leak || leak.targetId !== J || agentLeakText(leak.targetName, leak.role) !== `🕵️ العميل سرّب لكم: ${name} = الجوكر`) return `التسريب: ${JSON.stringify(leak)}`;
          return null;
        }
      );
      report(name, problem, `صباح 1: ${morningOf(r, 1)?.texts.filter((t) => /الصحفي|تحقيق/.test(t)).join(" | ")}`);
    }

    // 7) المافيا تفوز بالتعادل والجوكر حي: ينحسب من غير المافيا (بدونه كانت تفوز ليلة قبل).
    //    8 لاعبين: الليلة 1 الطبيب، وبعدها مواطن كل ليلة ← بالليلة 4: مافيا 2 ضد المحقق والجوكر (تعادل والطبيب ميت)
    {
      const name = `${mode}: المافيا تفوز بالتعادل والجوكر حي (ينحسب من غير المافيا)`;
      const { r, problem } = await scenarioGame(
        { maxPlayers: 8, mafiaCount: 2, optionalRoles: ["joker"], mode },
        {
          name,
          pick: ({ step, options, roles, alive, night }) => {
            if (step === "mafia") return night === 1 ? byRole(roles, "doctor", alive) : options.find((o) => roles[o.id] === "citizen")?.id;
            if (step === "doctor") return options.find((o) => roles[o.id] === "mafia")?.id;
            return undefined;
          },
          vote: () => null,
        },
        (r, sim, code) => {
          const J = byRole(sim.originalRoles(code), "joker")!;
          if (r.winner !== "mafia") return `الفائز ${r.winner}`;
          if (!sim.aliveIds(code).has(J)) return "الجوكر مات";
          return r.nights !== 4 ? `فازت بالليلة ${r.nights} (المتوقع 4: الجوكر ينحسب من غير المافيا)` : null;
        }
      );
      report(name, problem, `فائز=${r.winner} ليالي=${r.nights}`);
    }

    // 8) المدينة تطلّع المافيا كلهم والجوكر حي: المدينة تفوز
    {
      const name = `${mode}: المافيا ماتوا كلهم والجوكر حي — المدينة تفوز`;
      const { r, problem } = await scenarioGame(
        { ...base, maxPlayers: 11 },
        {
          name,
          pick: ({ step, options, roles, alive }) => (step === "mafia" ? killAvoiding(options, roles, [byRole(roles, "joker", alive)]) : undefined),
          vote: (p, round, roles, alive) => alive.find((x) => roles[x.id] === "mafia" && x.id !== p.id)?.id ?? null,
        },
        (r, sim, code) => {
          const J = byRole(sim.originalRoles(code), "joker")!;
          return r.winner !== "town" ? `الفائز ${r.winner}` : !sim.aliveIds(code).has(J) ? "الجوكر مات" : null;
        }
      );
      report(name, problem, `فائز=${r.winner} ليالي=${r.nights}`);
    }
  }
}

// ---------------------------------------------------------------------
// انتقال قرار المافيا: ضغطة تمويه بلحظة الانتقال ما تنحسب قتل
// ---------------------------------------------------------------------

/**
 * قائد المافيا ما وصلته شاشة الليلة الأولى، فينتقل القرار لعضو ثاني شاشته على سؤال التمويه. ضغطته
 * توصل السيرفر كتمويه (على لاعب X) قبل الانتقال، أو بنفس اللحظة، أو بعده. وبعد ما يمر تجاهل الضغط
 * (ثانية ونص) يختار القتل على لاعب ثاني Y. لازم بكل الحالات: القتل على Y بس، ومن البديل، وما فيه
 * قتل على X أبداً. التمويه اللي وصل قبل الانتقال ينحفظ تمويه، واللي وصل بعده يرفضه السيرفر.
 */
async function handoverScenarios() {
  const variants = [
    { name: "التمويه وصل قبل الانتقال", offsetMs: -400, runs: QUICK ? 3 : 8 },
    { name: "بنفس اللحظة", offsetMs: 0, runs: QUICK ? 8 : 40 },
    { name: "التمويه وصل بعد الانتقال", offsetMs: 400, runs: QUICK ? 3 : 8 },
  ];
  const outcomes = { saved: 0, rejected: 0 };
  for (const mode of ["hype", "fast"] as const) {
    for (const variant of variants) {
      const problems: string[] = [];
      const local = { saved: 0, rejected: 0 };
      for (let i = 0; i < variant.runs; i++) {
        // دورات عشوائية بالقاعدة الوهمية: ترتيب الطلبين المتزامنين يتغير من جولة لجولة
        const sim = new MafiaSim(CALM, Math.random, 0, 4);
        const { code, players } = await sim.setup({ maxPlayers: 9, mafiaCount: 3, optionalRoles: [], mode }, HOST_USER);
        let leader1: string | null | undefined;
        const baseLeader = () => (leader1 ??= mafiaLeaderId(sim.engineOf(code), 1, sim.room(code).settings.leadSeed));
        let X: string | undefined;
        let Y: string | undefined;
        const targets = (roles: Record<string, MafiaRole>) => {
          if (!X) {
            const town = players.filter((p) => roles[p.id] !== "mafia");
            X = town[0].id;
            Y = town[1].id;
          }
          return { X: X!, Y: Y! };
        };
        const scenario: Scenario = {
          name: `${mode}: ${variant.name}`,
          // القائد ما توصله الشاشة، وعضوين المافيا الثانيين توصلهم بنفس اللحظة (فيطلبون القرار بنفس اللحظة:
          // "قبل/بعد الانتقال" بالنسبة للطلبين كلهم)
          ackDelay: (p, night, roles) => (night !== 1 ? undefined : p.id === baseLeader() ? Infinity : roles[p.id] === "mafia" ? 500 : undefined),
          decoyAtClaim: (p, night, roles) => (night === 1 ? { target: targets(roles).X, offsetMs: variant.offsetMs } : undefined),
          pick: ({ step, night, options, roles }) => {
            if (night !== 1) return undefined;
            if (step === "mafia") return targets(roles).Y;
            // الطبيب يحمي واحد من المافيا: القتل ينزل
            if (step === "doctor") return options.find((o) => roles[o.id] === "mafia")?.id;
            return undefined;
          },
        };
        const r = await sim.playRound(code, players, HOST_USER, scenario, scenario.name);
        const acts = sim.db.rows("mafia_actions").filter((a) => a.room_code === code && a.night === 1);
        const standIn = acts.find((a) => a.step === "lead:mafia")?.target_id as string | undefined;
        const kill = acts.find((a) => a.step === "mafia");
        const mine = r.decoyAtClaim.find((d) => d.night === 1 && d.playerId === standIn);
        const morning1 = r.mornings.find((x) => x.night === 1);
        const tag = `جولة ${i + 1}`;
        if (r.hang) problems.push(`${tag}: تعليق ${r.hang}`);
        if (r.violations.length) problems.push(`${tag}: ${r.violations.slice(0, 2).join("; ")}`);
        if (!standIn) problems.push(`${tag}: القرار ما انتقل`);
        else if (!kill) problems.push(`${tag}: ما فيه قتل بالليلة 1`);
        else if (kill.actor_id !== standIn) problems.push(`${tag}: القتل من غير البديل`);
        else if (kill.target_id === X) problems.push(`${tag}: ضغطة التمويه انحسبت قتل!`);
        else if (kill.target_id !== Y) problems.push(`${tag}: القتل على غير المختار`);
        if (acts.some((a) => a.step === "mafia" && a.target_id === X)) problems.push(`${tag}: فيه قتل على هدف التمويه`);
        if (morning1 && !morning1.targets.includes(Y)) problems.push(`${tag}: إعلان الصباح ما ذبح المختار`);
        if (!mine) problems.push(`${tag}: ضغطة التمويه ما انرسلت`);
        else local[mine.outcome]++;
      }
      // قبل الانتقال لازم ينحفظ تمويه، وبعده لازم يرفضه السيرفر
      if (variant.offsetMs < 0 && local.rejected) problems.push(`تمويه وصل قبل الانتقال ورفضه السيرفر ${local.rejected} مرة`);
      if (variant.offsetMs > 0 && local.saved) problems.push(`تمويه وصل بعد الانتقال وانحفظ ${local.saved} مرة`);
      outcomes.saved += local.saved;
      outcomes.rejected += local.rejected;
      const line = `${mode}: ${variant.name} — ${variant.runs} جولة | التمويه انحفظ تمويه ${local.saved} | رفضه السيرفر ${local.rejected} | القتل على المختار من البديل بكل الجولات`;
      if (problems.length) fail(`${mode}: ${variant.name}: ${problems.slice(0, 5).join(" | ")}`);
      else ok(line);
    }
  }
  if (!outcomes.saved || !outcomes.rejected) fail(`ما انختبرت الحالتين: انحفظ ${outcomes.saved} ورُفض ${outcomes.rejected}`);
}

/**
 * إعادة الإرسال: كل اختيار ليل وكل جواب تمويه وكل صوت وكل ضغطة منشئ (ابدأ، تخطي، ابدأ النقاش، ذبح الغشاش/الممنوع،
 * جولة جديدة) ينرسل مرتين — نصها بنفس اللحظة (السيرفر بطيء والأول للحين يكتب)، ونصها بعد ما رد الأول
 * (المرحلة ممكن تغيّرت). لازم الإعادة ترجع نفس الرد، وما يتغير شي: الصوت ينحسب مرة، والغرفة ما تتخطى مرحلة.
 */
const resendConfigs = (): MafiaSettings[] => [
  { maxPlayers: 11, mafiaCount: 3, optionalRoles: ["magician", "journalist", "soldier", "suicide", "silencer", "sheikh"], mode: "fast" },
  { maxPlayers: 11, mafiaCount: 3, optionalRoles: ["magician", "journalist", "soldier", "suicide", "silencer", "sheikh"], mode: "hype" },
  allRoles("fast"),
  allRoles("hype"),
];
/** إعداد واحد من جولات إعادة الإرسال (كل إعداد شغلة لحاله) */
async function resendOne(settings: MafiaSettings) {
  const n = QUICK ? 60 : 300;
  {
    const agg = newAgg();
    const resends = { together: 0, later: 0, hostTogether: 0, hostLater: 0, voteTogether: 0, voteLater: 0, sheikhTogether: 0, sheikhLater: 0, sheikhStale: 0 };
    const sim = new MafiaSim({ ...CALM, resend: 1, hostKill: 0.2 }, rnd, 0, 4);
    const sum = (r: GameResult) => {
      for (const k of Object.keys(resends) as (keyof typeof resends)[]) resends[k] += r.resends[k];
    };
    for (let i = 0; i < n; i++) {
      const r = await oneGame(sim, settings);
      add(agg, r);
      sum(r);
    }
    // "جولة جديدة" بنفس الغرفة (بإعادتها): 3 جولات ورا بعض
    const rooms = QUICK ? 5 : 20;
    for (let i = 0; i < rooms; i++) {
      const { code, players } = await sim.setup(settings, HOST_USER);
      for (let k = 0; k < 3; k++) {
        if (k > 0) {
          const again = await sim.playAgain(code, HOST_USER);
          agg.violations.push(...again.violations);
          resends.hostTogether += again.hostTogether;
          resends.hostLater += again.hostLater;
        }
        const r = await sim.playRound(code, players, HOST_USER, undefined, label(settings) + " again");
        add(agg, r);
        sum(r);
        clock.advance(60_000);
      }
      for (const t of Object.keys(sim.db.tables)) sim.db.tables[t] = sim.db.tables[t].filter((row) => row.room_code !== code);
    }
    const line =
      `${label(settings)}: ${agg.games} جولة كل طلب فيها ينرسل مرتين | الليل: بنفس اللحظة ${resends.together}، بعد الرد ${resends.later}` +
      ` | المنشئ: ${resends.hostTogether} / ${resends.hostLater} | الأصوات: ${resends.voteTogether} / ${resends.voteLater}` +
      ` | الشيخ: ${resends.sheikhTogether} / ${resends.sheikhLater}، ومن صباح قديم ${resends.sheikhStale} | فائز ${JSON.stringify(agg.winners)}`;
    const problems = [
      ...(agg.hangs.length ? [`تعليق ${agg.hangs.length}: ${agg.hangs.slice(0, 3).join("; ")}`] : []),
      ...(agg.winners.none ? [`${agg.winners.none} جولة بدون فائز`] : []),
      ...(agg.violations.length ? [`${agg.violations.length} مخالفة: ${[...new Set(agg.violations)].slice(0, 6).join(" | ")}`] : []),
    ];
    if (problems.length) fail(`${line}\n  ${problems.join("\n  ")}`);
    else ok(line);
  }
}

/**
 * كل كتابة على الغرفة فيها موعد نهاية (انتقال مرحلة، أو بداية مؤقت الليل السريع) تعلق بالطريق 10–20 ثانية
 * (الساعة الوهمية تتقدم قبل ما توصل القاعدة). المتوقع مع 0019: لحظة ما تنكتب، الباقي = مدة المرحلة كاملة،
 * والأصوات قبل نهاية الوقت الكامل بثانية تنقبل. وعلى قاعدة بدون 0019 نفس الجولات لازم تطلع المشكلة.
 */
async function lateWriteGames() {
  const n = QUICK ? 30 : 150;
  /** المدة المتوقعة لكل نوع كتابة (من الإعدادات نفسها) */
  const expected = (kind: string, settings: MafiaSettings): number | null => {
    const sec: Record<string, number> = {
      reveal: MAFIA_CONFIG.ROLE_REVEAL_MAX_SECONDS,
      night_done: MAFIA_CONFIG.NIGHT_DONE_SECONDS,
      discussion: settings.discussionSeconds ?? MAFIA_CONFIG.DISCUSSION_SECONDS,
      voting: MAFIA_CONFIG.VOTING_SECONDS,
      vote_result: MAFIA_CONFIG.VOTE_RESULT_SECONDS,
      night_act: MAFIA_CONFIG.FAST_ROLE_WAIT_SECONDS + MAFIA_CONFIG.FAST_NIGHT_SECONDS,
      "night_act:armed": MAFIA_CONFIG.FAST_NIGHT_SECONDS,
    };
    return kind in sec ? sec[kind] * 1000 : null;
  };
  const run = async (withTrigger: boolean, settings: MafiaSettings) => {
    const st = {
      delayed: 0,
      delayMs: 0,
      timed: 0,
      full: 0,
      short: 0,
      worstShortMs: 0,
      noFrom: [] as string[],
      durWrong: [] as string[],
      byKind: {} as Record<string, number>,
      rejectedVotes: 0,
      /** مؤقت الليل السريع انكتب أكثر من مرة بنفس الليلة (لازم يبدأ مرة وحدة) */
      doubleArm: 0,
    };
    const armedSeen = new Set<string>();
    const agg = newAgg();
    const sim = new MafiaSim(CALM, rnd);
    sim.voteLate = true;
    sim.db.deadlineAtWrite = withTrigger;
    sim.db.beforeRoomUpdate = (patch) => {
      if (!("phase_ends_at" in patch)) return;
      const ms = 10_000 + Math.floor(rnd() * 10_000);
      // توصل عند لحظة حسابها + تأخيرها: كتابات طلعت بنفس اللحظة تتأخر مع بعض (مو ورا بعض) مثل الواقع
      const from = typeof patch.updated_at === "string" ? Date.parse(patch.updated_at) : Date.now();
      clock.to(from + ms);
      st.delayed++;
      st.delayMs += ms;
    };
    sim.db.afterRoomUpdate = (rows, patch) => {
      for (const r of rows) {
        if ("phase_seq" in patch) sim.landedAt.set(`${r.room_code}:${r.phase_seq}`, Date.now());
        if (!patch.phase_ends_at) continue;
        const kind = "phase_seq" in patch ? String(r.phase) : `${r.phase}:armed`;
        st.timed++;
        st.byKind[kind] = (st.byKind[kind] ?? 0) + 1;
        if (kind.endsWith(":armed")) {
          const key = `${r.room_code}:${r.phase_seq}`;
          if (armedSeen.has(key)) st.doubleArm++;
          armedSeen.add(key);
        }
        if (!("updated_at" in patch)) {
          st.noFrom.push(kind);
          continue;
        }
        const intended = Date.parse(patch.phase_ends_at as string) - Date.parse(patch.updated_at as string);
        const want = expected(kind, r.settings as MafiaSettings);
        if (want !== intended) st.durWrong.push(`${kind}: ${intended} بدل ${want}`);
        const left = Date.parse(r.phase_ends_at as string) - Date.now();
        if (Math.abs(left - intended) <= 5) st.full++;
        else {
          st.short++;
          st.worstShortMs = Math.max(st.worstShortMs, intended - left);
        }
      }
    };
    for (let i = 0; i < n; i++) {
      const r = await oneGame(sim, settings);
      st.rejectedVotes += r.violations.filter((x) => x.startsWith("تصويت مرفوض")).length;
      add(agg, r);
    }
    return { st, agg };
  };
  const configs: MafiaSettings[] = [
    { maxPlayers: 11, mafiaCount: 3, optionalRoles: ["magician", "journalist", "soldier", "suicide", "silencer", "sheikh"], mode: "fast" },
    { maxPlayers: 11, mafiaCount: 3, optionalRoles: ["magician", "journalist", "soldier", "suicide", "silencer", "sheikh"], mode: "hype" },
  ];
  for (const settings of configs) {
    const { st, agg } = await run(true, settings);
    const kinds = Object.entries(st.byKind)
      .map(([k, c]) => `${k} ${c}`)
      .join("، ");
    const line =
      `${label(settings)}: ${agg.games} جولة | ${st.delayed} كتابة تأخرت (معدل ${(st.delayMs / Math.max(1, st.delayed) / 1000).toFixed(1)} ث)` +
      ` | مراحل بمؤقت ${st.timed} (${kinds}) | وصلت بوقتها كامل ${st.full} | فائز ${JSON.stringify(agg.winners)}`;
    const problems = [
      ...(st.timed === 0 ? ["ما فيه ولا مرحلة بمؤقت"] : []),
      ...(st.short ? [`${st.short} مرحلة وصلت ناقصة (أسوأها ${(st.worstShortMs / 1000).toFixed(1)} ث)`] : []),
      ...(st.doubleArm ? [`مؤقت الليل السريع انكتب مرتين بنفس الليلة ${st.doubleArm} مرة`] : []),
      ...(st.noFrom.length ? [`كتابة موعد بدون لحظة حسابها: ${[...new Set(st.noFrom)].join("، ")}`] : []),
      ...(st.durWrong.length ? [`مدة غلط: ${[...new Set(st.durWrong)].slice(0, 5).join("، ")}`] : []),
      ...(agg.hangs.length ? [`تعليق ${agg.hangs.length}: ${agg.hangs.slice(0, 3).join("; ")}`] : []),
      ...(agg.winners.none ? [`${agg.winners.none} جولة بدون فائز`] : []),
      ...(agg.violations.length ? [`${agg.violations.length} مخالفة: ${[...new Set(agg.violations)].slice(0, 6).join(" | ")}`] : []),
    ];
    if (problems.length) fail(`${line}\n  ${problems.join("\n  ")}`);
    else ok(`${line} | الأصوات قبل نهاية الوقت الكامل بثانية انقبلت كلها`);

    // نفس الجولات على قاعدة بدون 0019: لازم يبان الفرق، وإلا القسم ما يفحص شي
    const before = await run(false, settings);
    const detected = before.st.short > 0 && before.st.rejectedVotes > 0;
    const bline =
      `${label(settings)} بدون 0019: ${before.st.short} من ${before.st.timed} مرحلة وصلت ناقصة (أسوأها ${(before.st.worstShortMs / 1000).toFixed(1)} ث)` +
      ` | ${before.st.rejectedVotes} صوت انرفض | تعليق ${before.agg.hangs.length}`;
    if (detected) ok(`القسم يكشف المشكلة — ${bline}`);
    else fail(`القسم ما كشف المشكلة على قاعدة بدون 0019 — ${bline}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
