/**
 * محاكي المافيا: يلعب جولات كاملة على كود اللعبة الحقيقي (actions/mafia.ts + lib/game/mafia-engine.ts)
 * فوق قاعدة وهمية في الذاكرة (fakes/fake-supabase.ts) وساعة وهمية — بدون أي اتصال بقاعدة حقيقية.
 *
 * كل "جهاز" (لاعب) يستدعي نفس الدوال اللي يستدعيها الجوال: جلب حالته، "شفت دوري"، تأكيد وصول شاشة الليل،
 * الاختيار أو سؤال التمويه، طلب القرار (مافيا)، الانتقال عند نهاية المؤقت، التصويت. والمنشئ أزراره.
 *
 * يتأكد في كل خطوة:
 *  - اللعبة ما تعلق: كل مرحلة تمشي لما يسوي الكل اللي عليهم، أو يخلص المؤقت، أو يتخطى المنشئ.
 *  - كل جولة تنتهي بفائز.
 *  - ما فيه دور ينكشف لغير صاحبه: حالة كل لاعب (view) فيها دوره هو بس، وأسماء المافيا للمافيا بس،
 *    ونتيجة التحقيق للمحقق بس، والصفوف العامة (الغرفة واللاعبين) ما فيها أدوار قبل النهاية.
 *  - التوزيع عادل (يتجمّع عبر الألعاب ويتقيّم بـ z).
 *  - الساحر بكل حالاته (سيناريوهات موجّهة).
 */
import { randomUUID } from "node:crypto";
import { MAFIA_CONFIG, MAFIA_NIGHT_ORDER, MAFIA_ROLES } from "@/constants/mafia";
import { AGENT_KILLED_TEXT, agentLeakText, buildRoleDeck, checkWinner, countVotes, groupVoters, isAgentNight, isFastMafia, isJokerWin, isSecretVote, mafiaCanPassStep, mafiaLeaderId, mafiaNightSteps, killAnnouncementText, sniperShotText, type EnginePlayer } from "@/lib/game/mafia-engine";
import type { MafiaNightStep, MafiaRole, MafiaRoom, MafiaSettings, MafiaTeam } from "@/types";
import * as mafia from "@/actions/mafia";
import { FakeSupabase } from "./fakes/fake-supabase";
import { asUser, setFakeSupabase } from "./fakes/supabase-server";
import { sessionLog } from "./fakes/game-sessions";

// ---------------------------------------------------------------------
// الساعة الوهمية والعشوائية
// ---------------------------------------------------------------------

export const clock = {
  now: Date.UTC(2026, 0, 1, 20, 0, 0),
  advance(ms: number) {
    this.now += Math.max(0, Math.round(ms));
  },
  to(ms: number) {
    if (ms > this.now) this.now = Math.round(ms);
  },
};
const realNow = Date.now;
export function installClock() {
  Date.now = () => clock.now;
}
export function uninstallClock() {
  Date.now = realNow;
}

/** مولّد عشوائي بذرة (للمحاكي بس — اللعبة نفسها تستخدم Math.random الحقيقي إلا لو طلبت --seed) */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

// ---------------------------------------------------------------------
// أنواع
// ---------------------------------------------------------------------

export type Behavior = {
  /** احتمال إن الجوال يتأخر توصله الشاشة (الحماسي: أكثر من 15 ثانية، السريع: بعد بداية المؤقت) */
  lateAck: number;
  /** احتمال إن الجوال ما توصله الشاشة أبداً بهذي المرحلة */
  offline: number;
  /** احتمال إن اللاعب ما يختار (مع إن الشاشة وصلته) */
  noPick: number;
  /** احتمال إن المنشئ يتخطى الدور بدري (قبل ما يختار الكل) */
  hostSkip: number;
  /** احتمال إن اللاعب ما يضغط "شفت دوري" */
  noSeen: number;
  /**
   * احتمال إن رد اختيار الليل أو التمويه ما يوصل الجوال بالمهلة (4 ثواني) فيعيد نفس الطلب:
   * نصها بنفس اللحظة (السيرفر بطيء والأول للحين يكتب)، ونصها بعد المهلة. الإعادة لازم تنجح مثل الأول.
   */
  resend: number;
  /** احتمال إن المنشئ يذبح لاعب وسط النقاش (غشاش، أو الممنوع من الكلام تكلم) — بضغطة ممكن تنعاد */
  hostKill: number;
  /** احتمال إن القناص (حي وطلقته باقية) يطلق بكل نقاش — على لاعب عشوائي، والطلب ممكن ينعاد */
  snipe: number;
};

export const CALM: Behavior = { lateAck: 0, offline: 0, noPick: 0, hostSkip: 0, noSeen: 0, resend: 0, hostKill: 0, snipe: 0.5 };
export const MESSY: Behavior = { lateAck: 0.15, offline: 0.08, noPick: 0.12, hostSkip: 0.1, noSeen: 0.1, resend: 0.15, hostKill: 0.04, snipe: 0.3 };

export interface Truth {
  id: string;
  name: string;
  seat: number;
  token: string;
  isHost: boolean;
}

/** توجيه السيناريو: المحاكي (مو اللعبة) يعرف الأدوار ويقدر يوجّه اختيارات أجهزة معيّنة */
export interface Scenario {
  name: string;
  /** فئة المنشئ (وضع التجربة بالسيرفر: startMafiaGame(devHostRole)) */
  hostRole?: MafiaRole;
  /** اختيار موجّه لصاحب دور: يرجع معرّف الهدف، أو null = يعدّي (الساحر/الصحفي)، أو undefined = عشوائي */
  pick?: (ctx: PickCtx) => string | null | undefined;
  /** تأخير وصول الشاشة لجوال معيّن بالليلة (ملي ثانية)، أو Infinity = ما توصل أبداً، أو undefined = حسب السلوك */
  ackDelay?: (p: Truth, night: number, roles: Record<string, MafiaRole>) => number | undefined;
  /** لاعب ما يختار (مع إن الشاشة وصلته) */
  noPick?: (p: Truth, night: number, step: MafiaNightStep | null, roles: Record<string, MafiaRole>) => boolean;
  /** تصويت موجّه: معرّف لاعب، أو null = تخطي، أو undefined = عشوائي */
  vote?: (p: Truth, round: number, roles: Record<string, MafiaRole>, alive: Truth[]) => string | null | undefined;
  /**
   * ضغطة تمويه بلحظة انتقال قرار المافيا: عضو مافيا شاشته على سؤال التمويه، وضغطته توصل السيرفر كتمويه
   * (بدون ما يجيب حالته قبل) بفرق offsetMs عن طلبه للقرار (سالب = قبله، 0 = بنفس اللحظة، موجب = بعده).
   * undefined = عادي.
   */
  decoyAtClaim?: (p: Truth, night: number, roles: Record<string, MafiaRole>) => { target: string; offsetMs: number } | undefined;
  /** الكل يصوّت بالسيناريو (بدون الـ 10% اللي ما يصوّتون بالصدفة) — للتعادل المضبوط */
  allVote?: boolean;
  /** القناص بالنقاش: معرّف الهدف، أو null = ما يطلق، أو undefined = حسب السلوك (behavior.snipe) */
  snipe?: (p: Truth, night: number, roles: Record<string, MafiaRole>, alive: Truth[]) => string | null | undefined;
  /** يشتغل أول كل مرحلة (قبل الأجهزة) — للسيناريوهات اللي تجرب طلبات مرفوضة بمراحل معيّنة */
  onPhase?: (phase: string, h: { code: string; players: Truth[]; sim: MafiaSim; night: number; seq: number; v: (m: string) => void }) => Promise<void>;
}

export interface PickCtx {
  player: Truth;
  step: MafiaNightStep;
  options: { id: string; name: string }[];
  night: number;
  roles: Record<string, MafiaRole>;
  originalRoles: Record<string, MafiaRole>;
  alive: Set<string>;
}

export interface GameResult {
  config: string;
  settings: MafiaSettings;
  /** الجوكر: "joker" حتى لو القاعدة قبل 0024 كتبت الفائز فاضي (ومعه إعلان joker_win) */
  winner: MafiaTeam | null;
  nights: number;
  hang: string | null;
  violations: string[];
  /** الدور حسب المقعد */
  rolesBySeat: Record<number, MafiaRole>;
  /** مقعد قائد المافيا بالليلة الأولى */
  leaderSeatNight1: number | null;
  /** كم مرة انتقل قرار المافيا لعضو ثاني (القائد ما وصلته مهمته) */
  leadMoves: number;
  /** الساحر: وش صار */
  magician: MagicianStat | null;
  /** العميل: وش صار (null = مو من فئات اللعبة) */
  agent: AgentStat | null;
  /** القناص: وش صار (null = مو من فئات اللعبة) */
  sniper: SniperStat | null;
  /** ضغطات التمويه بلحظة انتقال القرار: انحفظت تمويه أو رفضها السيرفر ("اختر من مهمتك") */
  decoyAtClaim: { night: number; playerId: string; target: string; outcome: "saved" | "rejected" }[];
  /**
   * إعادات الإرسال اللي صارت (بنفس اللحظة / بعد المهلة) — كلها لازم تنجح مثل الأول:
   * اختيار الليل والتمويه، وضغطات المنشئ (host*)، والأصوات (vote*)
   */
  resends: { together: number; later: number; hostTogether: number; hostLater: number; voteTogether: number; voteLater: number; sheikhTogether: number; sheikhLater: number; sheikhStale: number };
  /** إعلانات كل صباح (رقم الليلة اللي قبله) — لفحص إعلان الساحر */
  /** shieldUsed: لكل جندي (حتى الساحر اللي صار جندي) وقت الصباح — true = درعه راح، false = درعه باقي */
  mornings: { night: number; kinds: string[]; texts: string[]; targets: (string | undefined)[]; shieldUsed: Record<string, boolean> }[];
  dbOps: number;
  /** محاولات مخالفة للقواعد يرسلها المحاكي ويتوقع رفضها: العميل يختار نفسه، والساحر ياخذ عميل/قناص/جوكر ميت */
  rulesTried: { agentSelf: number; magicianNew: number };
  /** الصفوف المتبقية بجدول الأفعال للغرفة (تنظيف) */
  notes: string[];
}

export interface AgentStat {
  /** كم مرة سرّب (صف تسريب) */
  leaks: number;
  /** الليالي اللي سرّب فيها */
  leakNights: number[];
  /** كم مرة جاب عضو مافيا حالته بليلة التسريب وشاف التسريب (بعد ما سرّب) */
  mafiaSaw: number;
  /** بعد ما يأكد العميل اختياره على طول: كل المافيا الأحياء شافوه (مرات) */
  sameMoment: number;
  /** العميل مات (بأي طريقة) */
  died: boolean;
  /** المافيا ذبحوا العميل */
  killedByMafia: boolean;
  /** الليالي اللي طلعت فيها خطوة العميل بالليل (الحماسي: night_step = agent) */
  stepNights: number[];
  /** العميل حي أول كل ليلة؟ (رقم الليلة → حي) */
  aliveAtNight: Record<number, boolean>;
}

export interface SniperStat {
  /** كم طلقة انقبلت (مرة وحدة باللعبة بالكثير) */
  shots: number;
  /** الهدف طلع */
  killed: number;
  /** الجندي صدها بدرعه */
  shielded: number;
  /** الطلقة حسمت اللعبة على طول */
  wins: number;
  /** طلقة ثانية انرفضت (مثل المفروض) */
  secondRejected: number;
  /** الليلة اللي قبل نقاش الطلقة */
  night: number | null;
  targetRole: MafiaRole | null;
}

export interface MagicianStat {
  /** عُرض عليه اختيار فئة (فيه فئة فاضية مات صاحبها بالليل) */
  offered: boolean;
  /** الفئة اللي اختارها (null = ما اختار) */
  picked: MafiaRole | null;
  pickedNight: number | null;
  /** استخدم فئته الجديدة بنفس ليلة الاختيار */
  actedSameNight: boolean;
  /** مات بنفس ليلة الاختيار */
  diedSameNight: boolean;
  /** مهمته ما وصلت جواله أبداً بليلة من الليالي (missed:magician) */
  missed: boolean;
  /** السريع: كم بطاقة انعرضت عليه بشاشة الاختيار (آخر عرض). null = الحماسي أو ما انعرض */
  fastCards: number | null;
  /** السريع: اختار البطاقة والشخص بطلب واحد (false للجندي: الدرع بس) */
  pickedWithPerson: boolean;
}

const ALL_ROLES = Object.keys(MAFIA_ROLES) as MafiaRole[];

/** المراحل اللي ممكن تجي بعد كل مرحلة مباشرة (بانتقال واحد) — ضغطة منشئ ما تتخطاها */
const NEXT_PHASES: Record<string, string[]> = {
  lobby: ["reveal"],
  reveal: ["night_act"],
  night_act: ["night_done"],
  night_done: ["night_act", "morning", "ended"],
  morning: ["discussion", "ended"],
  // ذبح المنشئ وسط النهار ممكن ينهي اللعبة
  discussion: ["voting", "ended"],
  voting: ["vote_result", "ended"],
  vote_result: ["night_act", "ended"],
  ended: ["lobby"],
};

// ---------------------------------------------------------------------
// المشغّل
// ---------------------------------------------------------------------

export class MafiaSim {
  db: FakeSupabase;
  rnd: () => number;
  /**
   * القسم 6 (كتابات متأخرة): الأصوات تنرسل قبل نهاية وقت التصويت الكامل بثانية، محسوب من لحظة ما انكتبت
   * المرحلة بالقاعدة (landedAt) — لو الموعد انحسب قبل الكتابة وتأخرت، هالأصوات تنرفض.
   */
  voteLate = false;
  /** لحظة ما انكتب كل انتقال مرحلة ("كود:رقم المرحلة" → الساعة الوهمية) — يعبّيها خطّاف القاعدة الوهمية */
  landedAt = new Map<string, number>();
  /** jitterTurns: يخلط ترتيب الطلبات المتزامنة (شوف FakeDbOptions) */
  constructor(public behavior: Behavior = CALM, rnd: () => number = Math.random, latencyMs = 0, jitterTurns = 0) {
    this.rnd = rnd;
    this.db = new FakeSupabase({ maxLatencyMs: latencyMs, random: rnd, jitterTurns });
    setFakeSupabase(this.db);
  }

  private chance(p: number): boolean {
    return this.rnd() < p;
  }
  private pickOne<T>(items: T[]): T {
    return items[Math.floor(this.rnd() * items.length)];
  }

  room(code: string): MafiaRoom {
    const r = this.db.rows("mafia_rooms").find((x) => x.room_code === code);
    if (!r) throw new Error("room vanished " + code);
    return r as unknown as MafiaRoom;
  }
  roles(code: string): Record<string, MafiaRole> {
    const out: Record<string, MafiaRole> = {};
    for (const s of this.db.rows("mafia_secrets")) if (s.room_code === code && s.role) out[s.player_id as string] = s.role as MafiaRole;
    return out;
  }
  originalRoles(code: string): Record<string, MafiaRole> {
    const out: Record<string, MafiaRole> = {};
    for (const s of this.db.rows("mafia_secrets")) if (s.room_code === code && s.original_role) out[s.player_id as string] = s.original_role as MafiaRole;
    return out;
  }
  /** تسريبات العميل (من صفوف leak:<فئة> بالقاعدة) */
  leakRows(code: string): { night: number; actorId: string; targetId: string; targetName: string; role: MafiaRole }[] {
    const names = new Map(this.db.rows("mafia_players").filter((p) => p.room_code === code).map((p) => [p.id as string, p.display_name as string]));
    return this.db
      .rows("mafia_actions")
      .filter((a) => a.room_code === code && String(a.step).startsWith("leak:"))
      .map((a) => ({
        night: a.night as number,
        actorId: a.actor_id as string,
        targetId: a.target_id as string,
        targetName: names.get(a.target_id as string) ?? "",
        role: String(a.step).slice(5) as MafiaRole,
      }))
      .sort((x, y) => x.night - y.night);
  }
  aliveIds(code: string): Set<string> {
    return new Set(this.db.rows("mafia_players").filter((p) => p.room_code === code && p.is_alive).map((p) => p.id as string));
  }
  engineOf(code: string): EnginePlayer[] {
    const roles = this.roles(code);
    return this.db
      .rows("mafia_players")
      .filter((p) => p.room_code === code)
      .map((p) => ({
        id: p.id as string,
        name: p.display_name as string,
        seat: p.seat as number,
        alive: p.is_alive as boolean,
        role: roles[p.id as string] ?? "citizen",
        originalRole: roles[p.id as string] ?? "citizen",
        soldierShieldUsed: false,
        abilityUsed: false,
        suicideTarget: null,
        lastProtected: null,
      }));
  }

  /**
   * ضغطة منشئ مثل الجوال: معها رقم المرحلة اللي ضغط فيها. لو صارت إعادة (احتمال behavior.resend):
   * - بنفس اللحظة: الأولى للحين شغالة بالسيرفر والثانية توصل معها.
   * - بعد ما ردت الأولى: المرحلة تغيّرت، والإعادة توصل متأخرة — لازم ما تغيّر شي.
   * بكل الحالات: كل الردود نجاح مثل الأولى، والغرفة تنتقل مرحلة وحدة بالكثير (رقم المرحلة يزيد واحد،
   * والمرحلة الجديدة من اللي بعد القديمة مباشرة) — ما تتخطى مرحلة.
   */
  async hostPress(
    code: string,
    result: GameResult,
    v: (m: string) => void,
    label: string,
    fn: (seq: number) => Promise<{ success: boolean; error?: string }>
  ): Promise<{ success: boolean; error?: string }> {
    // نسخة (صف القاعدة الوهمية يتعدّل مكانه)
    const before = { ...this.room(code) };
    const seq = before.phase_seq;
    const mode = this.chance(this.behavior.resend) ? (this.chance(0.5) ? "together" : "later") : null;
    let r: { success: boolean; error?: string };
    if (mode === "together") {
      result.resends.hostTogether++;
      const [a, b] = await Promise.all([fn(seq), fn(seq)]);
      if (a.success !== b.success) v(`${label}: الضغطة المكررة بنفس اللحظة ما رجعت نفس الرد: ${a.success ? "نجح" : a.error} / ${b.success ? "نجح" : b.error}`);
      r = a.success ? b : a;
    } else r = await fn(seq);
    if (mode === "later") {
      result.resends.hostLater++;
      const mid = { ...this.room(code) };
      const again = await fn(seq);
      if (r.success && !again.success) v(`${label}: إعادة الضغطة بعد ما ردت الأولى رُفضت: ${again.error}`);
      const now = this.room(code);
      if (now.phase_seq !== mid.phase_seq) v(`${label}: إعادة الضغطة نقلت الغرفة مرة ثانية (${mid.phase} ← ${now.phase})`);
    }
    const after = this.room(code);
    if (after.phase_seq > seq + 1) v(`${label}: ضغطة وحدة نقلت الغرفة ${after.phase_seq - seq} مراحل (${before.phase} ← ${after.phase})`);
    else if (after.phase_seq === seq + 1 && !NEXT_PHASES[before.phase]?.includes(after.phase)) v(`${label}: الغرفة تخطّت مرحلة (${before.phase} ← ${after.phase})`);
    return r;
  }

  private secretOf(id: string) {
    return this.db.rows("mafia_secrets").find((s) => s.player_id === id);
  }

  /**
   * القناص بالنقاش: يطلق (السيناريو أو behavior.snipe) ويتأكد: طلقة وحدة باللعبة (صف واحد، وطلقة ثانية تنرفض)،
   * الهدف طلع وفئته ما انكشفت (أو الجندي صدها بدرعه)، ما مات أحد ثاني (المنتقم ما ينفجر)، القناص حي وانكشف بالإعلان
   * مرة وحدة، والفوز انفحص على طول. الإعادة (بنفس اللحظة أو بعد الرد) ترجع نفس الرد وما تغيّر شي.
   */
  private async snipe(code: string, players: Truth[], scenario: Scenario, result: GameResult, v: (m: string) => void): Promise<"ended" | null> {
    const room = this.room(code);
    const roles = this.roles(code);
    const alive = players.filter((p) => this.aliveIds(code).has(p.id));
    const sniper = alive.find((p) => roles[p.id] === "sniper");
    if (!sniper || this.secretOf(sniper.id)?.ability_used) return null;
    const others = alive.filter((p) => p.id !== sniper.id);
    const want = scenario.snipe?.(sniper, room.night_number, roles, alive);
    const target = want === undefined ? (this.chance(this.behavior.snipe) && others.length ? this.pickOne(others).id : null) : want;
    if (!target) return null;
    const targetP = players.find((p) => p.id === target)!;
    const aliveBefore = this.aliveIds(code);
    const bombsBefore = (room.announcements ?? []).filter((a) => a.kind === "bomb").length;
    const shieldCase = roles[target] === "soldier" && !this.secretOf(target)?.soldier_shield_used;
    const send = () => mafia.shootMafiaSniper({ roomCode: code, token: sniper.token, targetId: target, seq: room.phase_seq });
    const mode = this.chance(this.behavior.resend) ? (this.chance(0.5) ? "together" : "later") : null;
    let res: Awaited<ReturnType<typeof send>>;
    if (mode === "together") {
      const [a, b] = await Promise.all([send(), send()]);
      if (!a.success || !b.success) v(`القناص: الطلقة المكررة بنفس اللحظة: ${a.success ? "نجح" : a.error} / ${b.success ? "نجح" : b.error}`);
      res = a.success ? a : b;
    } else res = await send();
    if (!res.success) {
      v(`القناص: الطلقة انرفضت: ${res.error}`);
      return null;
    }
    if (mode === "later") {
      const again = await send();
      if (!again.success) v(`القناص: إعادة الطلقة بعد الرد انرفضت: ${again.error}`);
    }
    const s = result.sniper!;
    s.shots++;
    s.night = room.night_number;
    s.targetRole = roles[target];
    const after = this.room(code);
    const rows = this.db.rows("mafia_actions").filter((a) => a.room_code === code && a.step === "snipe");
    if (rows.length !== 1 || rows[0].target_id !== target || rows[0].actor_id !== sniper.id) v(`القناص: صفوف الطلقة ${rows.length}`);
    if (!this.secretOf(sniper.id)?.ability_used) v("القناص: طلقته ما انحسبت عليه");
    const aliveNow = this.aliveIds(code);
    if (!aliveNow.has(sniper.id)) v("القناص مات بطلقته");
    if (shieldCase) {
      if (!aliveNow.has(target) || !this.secretOf(target)?.soldier_shield_used) v("القناص: الجندي ما صد الطلقة بدرعه");
      s.shielded++;
    } else {
      if (aliveNow.has(target)) v("القناص: اللي انضرب ما طلع");
      s.killed++;
    }
    // ما مات غيره (المنتقم ما ينفجر بالطلقة، والطبيب ما ينقذ بالنهار)
    const newlyDead = [...aliveBefore].filter((id) => !aliveNow.has(id));
    if (newlyDead.length !== (shieldCase ? 0 : 1)) v(`القناص: الطلقة طلّعت ${newlyDead.length} لاعب`);
    // إعلانات اليوم فيها انفجار الليلة اللي قبل (لو فيه): المهم ما انضاف انفجار جديد مع الطلقة
    if (after.phase !== "ended" && (after.announcements ?? []).filter((a) => a.kind === "bomb").length !== bombsBefore) v("القناص: المنتقم انفجر بالطلقة");
    // الإعلان: مرة وحدة بنص القناص واسمه (القناص ينكشف، وفئة الهدف لا)
    const text = sniperShotText(sniper.name, targetP.name, shieldCase ? "shield" : "killed");
    const anns = (after.announcements ?? []).filter((a) => a.kind === "snipe" || a.kind === "snipe_shield");
    if (anns.length !== 1 || anns[0].text !== text || anns[0].actorId !== sniper.id || anns[0].targetId !== target) v(`القناص: الإعلان ${JSON.stringify(anns)}`);
    if (anns.some((a) => /مافيا|مواطن|المحقق|الطبيب|العميل|الجوكر|المنتقم/.test(a.text))) v(`القناص: الإعلان كشف فئة: ${anns[0]?.text}`);
    // الفوز ينفحص على طول بعد الطلقة
    const expected = checkWinner(this.engineOf(code));
    if (expected) {
      if (after.phase !== "ended" || after.winner !== expected) v(`القناص: بعد الطلقة الفائز المفروض ${expected} والغرفة ${after.phase}/${after.winner}`);
      else s.wins++;
      return "ended";
    }
    if (after.phase !== "discussion") v(`القناص: بعد الطلقة المرحلة صارت ${after.phase}`);
    // طلقة ثانية (على غير الأول — نفس الهدف = إعادة لنفس الطلقة، ترجع نجاح وما تغيّر شي): مرفوضة وما تغيّر شي
    const rest = players.filter((p) => aliveNow.has(p.id) && p.id !== sniper.id && p.id !== target);
    if (rest.length && this.chance(0.3)) {
      const second = await mafia.shootMafiaSniper({ roomCode: code, token: sniper.token, targetId: this.pickOne(rest).id, seq: after.phase_seq });
      if (second.success) v("القناص: طلقة ثانية انقبلت");
      else s.secondRejected++;
      if (this.aliveIds(code).size !== aliveNow.size) v("القناص: الطلقة الثانية غيّرت شي");
    }
    return null;
  }

  /** "جولة جديدة بنفس اللاعبين" (ضغطة منشئ، بإعادتها) — يرجّع المخالفات */
  async playAgain(code: string, hostUser: string): Promise<{ violations: string[]; hostTogether: number; hostLater: number }> {
    const violations: string[] = [];
    const result = { resends: { together: 0, later: 0, hostTogether: 0, hostLater: 0, voteTogether: 0, voteLater: 0, sheikhTogether: 0, sheikhLater: 0, sheikhStale: 0 } } as GameResult;
    const r = await this.hostPress(code, result, (m) => violations.push(m), "جولة جديدة", (seq) => asUser(hostUser, () => mafia.playMafiaAgain(code, seq)));
    if (!r.success) throw new Error("again: " + r.error);
    if (this.room(code).phase !== "lobby") violations.push(`جولة جديدة: الغرفة ما رجعت للانتظار (${this.room(code).phase})`);
    // كل شي تصفّر (ما عدا حجوزات ضغطات المنشئ — ليلة -1)
    const leftovers = this.db.rows("mafia_actions").filter((a) => a.room_code === code && a.night !== -1);
    if (leftovers.length) violations.push(`جولة جديدة: باقي ${leftovers.length} فعل من الجولة اللي قبل`);
    if (this.db.rows("mafia_secrets").some((s) => s.room_code === code && s.role)) violations.push("جولة جديدة: باقي أدوار من الجولة اللي قبل");
    return { violations, hostTogether: result.resends.hostTogether, hostLater: result.resends.hostLater };
  }

  /** ينشئ الغرفة ويدخل اللاعبين */
  async setup(settings: MafiaSettings, hostUser: string): Promise<{ code: string; players: Truth[] }> {
    const created = await asUser(hostUser, () => mafia.createMafiaRoom({ displayName: "المنشئ", settings }));
    if (!created.success) throw new Error("create: " + created.error);
    const code = created.data.roomCode;
    const tokens: Record<string, string> = { المنشئ: created.data.token };
    for (let i = 2; i <= settings.maxPlayers; i++) {
      const name = `لاعب ${i}`;
      const j = await mafia.joinMafiaRoom({ roomCode: code, displayName: name });
      if (!j.success) throw new Error("join: " + j.error);
      tokens[name] = j.data.token;
    }
    const room = this.room(code);
    const players: Truth[] = this.db
      .rows("mafia_players")
      .filter((p) => p.room_code === code)
      .map((p) => ({
        id: p.id as string,
        name: p.display_name as string,
        seat: p.seat as number,
        token: tokens[p.display_name as string],
        isHost: p.id === room.host_player_id,
      }))
      .sort((a, b) => a.seat - b.seat);
    return { code, players };
  }

  /**
   * يلعب جولة كاملة من "ابدأ" لين "انتهت". الغرفة لازم تكون بالانتظار (جديدة أو بعد "جولة جديدة").
   */
  async playRound(code: string, players: Truth[], hostUser: string, scenario: Scenario = { name: "random" }, label = ""): Promise<GameResult> {
    const settings = this.room(code).settings;
    const violations: string[] = [];
    const notes: string[] = [];
    const opsBefore = Object.values(this.db.stats).reduce((a, b) => a + b, 0);
    const host = players.find((p) => p.isHost)!;
    const result: GameResult = {
      config: label,
      settings,
      winner: null,
      nights: 0,
      hang: null,
      violations,
      rolesBySeat: {},
      leaderSeatNight1: null,
      leadMoves: 0,
      magician: null,
      agent: null,
      sniper: null,
      rulesTried: { agentSelf: 0, magicianNew: 0 },
      decoyAtClaim: [],
      resends: { together: 0, later: 0, hostTogether: 0, hostLater: 0, voteTogether: 0, voteLater: 0, sheikhTogether: 0, sheikhLater: 0, sheikhStale: 0 },
      mornings: [],
      dbOps: 0,
      notes,
    };
    const v = (msg: string) => {
      if (violations.length < 20) violations.push(msg);
    };

    const sessionsBefore = sessionLog.filter((s) => s.room === code && s.op === "count").length;
    const beginsBefore = sessionLog.filter((s) => s.room === code && s.op === "begin").length;
    const started = await this.hostPress(code, result, v, "ابدأ", (seq) =>
      asUser(hostUser, () => mafia.startMafiaGame(code, scenario.hostRole ?? null, seq))
    );
    if (!started.success) throw new Error("start: " + started.error);
    // "ابدأ" وصلت مرتين: لعبة وحدة انحجزت، وتوزيع واحد كامل (ما انكتب توزيعين فوق بعض)
    const begins = sessionLog.filter((s) => s.room === code && s.op === "begin").length - beginsBefore;
    if (begins !== 1) v(`ابدأ: انحجزت ${begins} لعبة بدل وحدة`);
    const dealt = Object.values(this.roles(code)).sort().join(",");
    if (dealt !== [...buildRoleDeck(settings)].sort().join(",")) v(`ابدأ: التوزيع ما يطابق فئات الإعداد (${dealt})`);

    const roles = this.roles(code);
    const originalRoles = this.originalRoles(code);
    for (const p of players) result.rolesBySeat[p.seat] = roles[p.id];
    if (settings.optionalRoles.includes("magician")) {
      result.magician = { offered: false, picked: null, pickedNight: null, actedSameNight: false, diedSameNight: false, missed: false, fastCards: null, pickedWithPerson: false };
    }
    const magicianId = players.find((p) => originalRoles[p.id] === "magician")?.id ?? null;
    if (settings.optionalRoles.includes("agent")) {
      result.agent = { leaks: 0, leakNights: [], mafiaSaw: 0, sameMoment: 0, died: false, killedByMafia: false, stepNights: [], aliveAtNight: {} };
    }
    const agentId = players.find((p) => originalRoles[p.id] === "agent")?.id ?? null;
    const agentName = players.find((p) => p.id === agentId)?.name ?? "";
    if (settings.optionalRoles.includes("sniper")) {
      result.sniper = { shots: 0, killed: 0, shielded: 0, wins: 0, secondRejected: 0, night: null, targetRole: null };
    }

    // الأدوار العامة (الصفوف المبثوثة) ما فيها أدوار
    const checkPublic = () => {
      const room = this.room(code);
      if (room.phase !== "ended" && room.final_roles) v(`final_roles ظاهرة قبل النهاية (${room.phase})`);
      for (const p of this.db.rows("mafia_players").filter((x) => x.room_code === code)) {
        for (const k of Object.keys(p)) if (/role/i.test(k)) v(`عمود دور في mafia_players: ${k}`);
      }
      // "تم اغتيال العميل": بس بسطر ذبح المافيا للعميل (نص الذبح نفسه وبعده الجملة)، ولا بأي إعلان ثاني
      for (const a of room.announcements ?? []) {
        const agentKill = a.kind === "kill" && Boolean(agentId) && a.targetId === agentId;
        if (a.text.includes(AGENT_KILLED_TEXT) !== agentKill) v(`"${AGENT_KILLED_TEXT}" ${agentKill ? "ما طلعت بسطر ذبح العميل" : `طلعت بإعلان ${a.kind}`}: ${a.text}`);
        else if (agentKill && a.text !== killAnnouncementText(agentName, true)) v(`نص ذبح العميل: ${a.text}`);
      }
      // العميل: حي أول كل ليلة؟ وخطوته بالليل ما تطلع وهو ميت
      if (result.agent && agentId && (room.phase === "night_act" || room.phase === "night_done")) {
        const aliveNow = this.aliveIds(code).has(agentId);
        if (!(room.night_number in result.agent.aliveAtNight)) result.agent.aliveAtNight[room.night_number] = aliveNow;
        if (room.night_step === "agent") {
          if (!result.agent.stepNights.includes(room.night_number)) result.agent.stepNights.push(room.night_number);
          if (!aliveNow) v(`خطوة العميل طلعت بالليلة ${room.night_number} وهو ميت`);
        }
      }
      // قائمة "باقي ما اختار" اللي تنعرض فعلاً (نفس الليلة ونفس الدور) ما فيها ميت
      const nr = room.night_ready;
      if (nr?.waiting && room.phase === "night_act" && nr.night === room.night_number && nr.step === room.night_step) {
        const alive = this.aliveIds(code);
        for (const id of nr.waiting) if (!alive.has(id)) v("قائمة الانتظار فيها ميت/مطرود");
      }
    };

    // حالة لاعب: دوره هو بس
    const checkView = async (p: Truth): Promise<Awaited<ReturnType<typeof mafia.getMafiaMyView>>> => {
      // التسريبات قبل الطلب وبعده: طلب جاي بنفس لحظة اختيار العميل ممكن يشوف قبل أو بعد
      const leaksBefore = this.leakRows(code);
      const res = await mafia.getMafiaMyView({ roomCode: code, token: p.token });
      if (!res.success) return res;
      const view = res.data;
      const room = this.room(code);
      const liveRoles = this.roles(code);
      const myRole = liveRoles[p.id];
      if (room.phase !== "lobby" && view.me.role !== myRole) v(`${p.name}: شاف دور ${view.me.role} وهو ${myRole}`);
      if (view.mafiaTeam.length > 0 && myRole !== "mafia") v(`${p.name}: شاف أسماء المافيا وهو ${myRole}`);
      if (myRole === "mafia" && room.phase !== "lobby" && room.phase !== "reveal" && view.mafiaTeam.length === 0 && (room.phase === "night_act" || room.phase === "night_done")) {
        // المافيا يشوف عصابته وقت الليل (needsEngine)
        v(`${p.name}: مافيا بدون أسماء العصابة بالليل`);
      }
      if (view.task) {
        const step = view.task.step;
        const okStep = step === myRole || (step === "magician" && originalRoles[p.id] === "magician");
        if (!okStep) v(`${p.name}: مهمة ${step} وهو ${myRole}`);
      }
      if (view.detectiveResult && myRole !== "detective") v(`${p.name}: نتيجة تحقيق وهو ${myRole}`);
      // رسائل خاصة: الساحر (تغيّرت فئته)، والمافيا (تسريب العميل) بس — والتسريب ما يوصل لغير المافيا أبداً
      const leakNotes = view.notes.filter((n) => n.startsWith(AGENT_LEAK_PREFIX));
      if (view.notes.length > leakNotes.length && originalRoles[p.id] !== "magician") v(`${p.name}: رسائل خاصة وهو ${myRole}`);
      if (myRole !== "mafia" && (leakNotes.length || view.agentLeakTonight)) v(`${p.name}: وصله تسريب العميل وهو ${myRole}`);
      if (myRole === "mafia" && room.phase !== "lobby" && view.phaseSeq === room.phase_seq) {
        const leaksAfter = this.leakRows(code);
        if (leakNotes.length < leaksBefore.length || leakNotes.length > leaksAfter.length) {
          v(`${p.name}: رسائل التسريب ${leakNotes.length} والتسريبات ${leaksBefore.length}–${leaksAfter.length}`);
        }
        const night = room.phase === "night_act" || room.phase === "night_done";
        const textOf = (list: typeof leaksAfter) => {
          const t = list.find((l) => l.night === room.night_number);
          return t && night ? agentLeakText(t.targetName, t.role) : null;
        };
        const got = view.agentLeakTonight ?? null;
        if (got !== textOf(leaksBefore) && got !== textOf(leaksAfter)) v(`${p.name}: تسريب الليلة على شاشته ${got} والمتوقع ${textOf(leaksAfter)}`);
        else if (got && result.agent) result.agent.mafiaSaw++;
      }
      return res;
    };

    const advanceBy = async (p: Truth) => {
      const room = this.room(code);
      await mafia.advanceMafiaPhase({ roomCode: code, token: p.token, seq: room.phase_seq });
    };
    const skipByHost = () =>
      this.hostPress(code, result, v, "تخطي", (seq) => asUser(hostUser, () => mafia.skipMafiaPhase(code, seq)));

    let guard = 0;
    let lastSeq = -1;
    let sameSeq = 0;
    /** رقم الصباح اللي قبل (لفحص اختيار شيخ متأخر من صباح أمس) */
    let prevMorningSeq: number | null = null;
    const alivePlayers = () => {
      const alive = this.aliveIds(code);
      return players.filter((p) => alive.has(p.id));
    };
    /**
     * أسماء المصوّتين بالغرفة (توصل لكل الجوالات): التصويت السري = ولا اسم أبداً،
     * والمكشوف = نفس الأصوات بالضبط
     */
    const checkVoterNames = (voteRows: Record<string, unknown>[]) => {
      const r = this.room(code);
      const names = r.vote_voters ?? {};
      if (isSecretVote(r.settings)) {
        if (Object.values(names).some((ids) => ids.length > 0)) v("التصويت السري: أسماء المصوّتين انكتبت بالغرفة");
        return;
      }
      const want = groupVoters(voteRows.map((x) => ({ voterId: x.voter_id as string, targetId: (x.target_id as string | null) ?? null })));
      const norm = (o: Record<string, string[]>) =>
        JSON.stringify(Object.entries(o).filter(([, ids]) => ids.length).map(([k, ids]) => [k, [...ids].sort()]).sort());
      if (norm(names) !== norm(want)) v(`التصويت المكشوف: أسماء المصوّتين ${norm(names)} ما تطابق الأصوات ${norm(want)}`);
    };

    while (true) {
      const room = this.room(code);
      checkPublic();
      if (room.phase === "ended" || room.phase === "closed") break;
      if (++guard > 400) {
        result.hang = `أكثر من 400 دورة (${room.phase} seq=${room.phase_seq} night=${room.night_number} step=${room.night_step})`;
        break;
      }
      if (room.phase_seq === lastSeq) {
        if (++sameSeq > 6) {
          result.hang = `علقت: ${room.phase} seq=${room.phase_seq} night=${room.night_number} step=${room.night_step} ends=${room.phase_ends_at}`;
          break;
        }
      } else {
        sameSeq = 0;
        lastSeq = room.phase_seq;
      }

      if (scenario.onPhase) await scenario.onPhase(room.phase, { code, players, sim: this, night: room.night_number, seq: room.phase_seq, v });
      if (this.room(code).phase_seq !== room.phase_seq) continue;

      switch (room.phase) {
        case "reveal": {
          const seq = room.phase_seq;
          let anyMissing = false;
          for (const p of players) {
            await checkView(p);
            if (this.chance(this.behavior.noSeen)) {
              anyMissing = true;
              continue;
            }
            clock.advance(50 + this.rnd() * 300);
            await mafia.markMafiaRoleSeen({ roomCode: code, token: p.token, seq });
          }
          if (this.room(code).phase === "reveal") {
            if (!anyMissing) v("الكشف ما خلص مع إن الكل ضغطوا");
            clock.to(Date.parse(room.phase_ends_at!) + 500);
            await advanceBy(this.pickOne(players));
          }
          break;
        }

        case "night_act": {
          result.nights = Math.max(result.nights, room.night_number);
          if (room.night_number === 1 && result.leaderSeatNight1 === null) {
            // البذرة من الغرفة بعد البدء (startMafiaGame يكتبها)، مو من الإعدادات اللي قبل البدء
            const leader = mafiaLeaderId(this.engineOf(code), 1, room.settings.leadSeed);
            result.leaderSeatNight1 = players.find((p) => p.id === leader)?.seat ?? null;
          }
          await this.playNightStep(code, players, host, hostUser, scenario, result, v, checkView, advanceBy, skipByHost);
          break;
        }

        case "night_done": {
          clock.to(Date.parse(room.phase_ends_at!) + 500);
          await advanceBy(this.pickOne(alivePlayers()));
          break;
        }

        case "morning": {
          result.mornings.push({
            night: room.night_number,
            kinds: (room.announcements ?? []).map((a) => a.kind),
            texts: (room.announcements ?? []).map((a) => a.text),
            targets: (room.announcements ?? []).map((a) => a.targetId),
            shieldUsed: Object.fromEntries(
              this.db
                .rows("mafia_secrets")
                .filter((s) => s.room_code === code && s.role === "soldier")
                .map((s) => [s.player_id as string, Boolean(s.soldier_shield_used)])
            ),
          });
          // الشيخ يختار (مثل الجوال: معه رقم الصباح، وممكن ينعاد)، والمنشئ يبدأ النقاش
          const liveRoles = this.roles(code);
          for (const p of alivePlayers()) {
            await checkView(p);
            if (liveRoles[p.id] !== "sheikh") continue;
            const led = this.chance(0.5);
            const sheikhRows = () =>
              this.db
                .rows("mafia_actions")
                .filter((x) => x.room_code === code && x.night === room.night_number && x.step === "sheikh" && x.actor_id === p.id);
            // طلب متأخر من صباح أمس وصل اليوم: ينرفض وما ينحفظ شي
            if (prevMorningSeq !== null && this.chance(this.behavior.resend)) {
              result.resends.sheikhStale++;
              const stale = await mafia.chooseMafiaSheikhMode({ roomCode: code, token: p.token, led: !led, seq: prevMorningSeq });
              if (stale.success || sheikhRows().length) v(`${p.name}: اختيار شيخ من صباح قديم انحفظ اليوم`);
            }
            const send = () => mafia.chooseMafiaSheikhMode({ roomCode: code, token: p.token, led, seq: room.phase_seq });
            const mode = this.chance(this.behavior.resend) ? (this.chance(0.5) ? "together" : "later") : null;
            if (mode === "together") {
              result.resends.sheikhTogether++;
              const [a, b] = await Promise.all([send(), send()]);
              if (!a.success || !b.success) v(`${p.name}: اختيار الشيخ المكرر بنفس اللحظة انرفض`);
            } else {
              const res = await send();
              if (!res.success) v(`${p.name}: اختيار الشيخ انرفض: ${res.error}`);
              if (mode === "later") {
                result.resends.sheikhLater++;
                const again = await send();
                if (!again.success) v(`${p.name}: إعادة اختيار الشيخ انرفضت: ${again.error}`);
              }
            }
            // صف واحد للشيخ بالليلة، على آخر اختيار
            const rows = sheikhRows();
            if (rows.length !== 1 || (rows[0].target_id ?? null) !== (led ? p.id : null)) {
              v(`${p.name}: صفوف اختيار الشيخ ${rows.length} (المفروض 1 على ${led ? "منظم" : "حر"})`);
            }
          }
          prevMorningSeq = room.phase_seq;
          // الساحر: مات بنفس ليلة اختياره؟
          if (result.magician?.picked && magicianId && !this.aliveIds(code).has(magicianId) && result.magician.pickedNight === room.night_number) {
            result.magician.diedSameNight = true;
          }
          await this.hostPress(code, result, v, "ابدأ النقاش", (seq) =>
            asUser(hostUser, () => mafia.startMafiaDiscussion({ roomCode: code, seconds: 120, seq }))
          );
          break;
        }

        case "discussion": {
          // القناص يطلق (مثل الجوال: بعد ما يختار ويأكد، ومعه رقم مرحلة النقاش، والطلب ممكن ينعاد)
          if (result.sniper && (await this.snipe(code, players, scenario, result, v)) === "ended") break;
          // المنشئ يذبح وسط النقاش (الممنوع تكلم، أو غشاش) — والضغطة ممكن تنعاد: ينذبح مرة وحدة وإعلان واحد
          if (this.chance(this.behavior.hostKill)) {
            const silenced = (room.announcements ?? []).find((a) => a.kind === "silence")?.targetId;
            const aliveNow = this.aliveIds(code);
            const hush = Boolean(silenced && aliveNow.has(silenced) && this.chance(0.5));
            const victims = alivePlayers().filter((p) => !p.isHost);
            const target = hush ? silenced! : victims.length ? this.pickOne(victims).id : null;
            if (target) {
              const kind = hush ? "hushed_kill" : "cheat_kill";
              const res = await this.hostPress(code, result, v, hush ? "ذبح الممنوع" : "ذبح الغشاش", (seq) =>
                asUser(hostUser, () =>
                  hush ? mafia.killSilencedMafiaPlayer(code, seq) : mafia.killCheaterMafiaPlayer({ roomCode: code, playerId: target, seq })
                )
              );
              if (!res.success) v(`${kind}: رُفض: ${res.error}`);
              const cur = this.room(code);
              const n = (cur.announcements ?? []).filter((a) => a.kind === kind && a.targetId === target).length;
              if (this.aliveIds(code).has(target)) v(`${kind}: اللاعب ما مات`);
              if (cur.phase !== "ended" && n !== 1) v(`${kind}: الإعلان طلع ${n} مرة`);
              result.notes.push(`المنشئ ذبح (${kind})`);
              if (cur.phase === "ended") break;
            }
          }
          if (this.chance(0.5)) await skipByHost();
          else {
            clock.to(Date.parse(room.phase_ends_at!) + 500);
            await advanceBy(this.pickOne(alivePlayers()));
          }
          break;
        }

        case "voting": {
          const alive = alivePlayers();
          const lateVotes: { p: Truth; send: () => ReturnType<typeof mafia.castMafiaVote> }[] = [];
          const landed = this.landedAt.get(`${code}:${room.phase_seq}`);
          if (this.voteLate && landed !== undefined) clock.to(landed + MAFIA_CONFIG.VOTING_SECONDS * 1000 - 1000);
          const liveRoles = this.roles(code);
          for (const p of alive) {
            await checkView(p);
            let target: string | null | undefined = scenario.vote?.(p, room.night_number, liveRoles, alive);
            if (target === p.id) target = null; // السيناريو وجّه التصويت على نفسه: يتخطى
            if (target === undefined) {
              // عشوائي، مع ميل بسيط يخلي اللعبة تنتهي: المدينة تصوّت على مافيا 40%، والمافيا على مواطن
              const others = alive.filter((x) => x.id !== p.id);
              const mafiaIds = others.filter((x) => liveRoles[x.id] === "mafia");
              const townIds = others.filter((x) => liveRoles[x.id] !== "mafia");
              if (this.chance(0.15)) target = null;
              else if (liveRoles[p.id] === "mafia") target = this.pickOne(townIds.length ? townIds : others).id;
              else target = this.chance(0.4) && mafiaIds.length ? this.pickOne(mafiaIds).id : this.pickOne(others).id;
            }
            if (!scenario.allVote && this.chance(0.1)) continue; // ما صوّت
            // مثل الجوال: الصوت معه رقم مرحلة التصويت، ولو رده ما وصل ينعاد (بنفس اللحظة، أو بعد ما يخلص التصويت)
            const send = () => mafia.castMafiaVote({ roomCode: code, token: p.token, targetId: target ?? null, seq: room.phase_seq });
            const mode = this.chance(this.behavior.resend) ? (this.chance(0.5) ? "together" : "later") : null;
            let res: Awaited<ReturnType<typeof send>>;
            if (mode === "together") {
              result.resends.voteTogether++;
              const [a, b] = await Promise.all([send(), send()]);
              if (a.success !== b.success) v(`${p.name}: الصوت المكرر بنفس اللحظة ما رجع نفس الرد`);
              res = a.success ? b : a;
            } else res = await send();
            if (!res.success) v(`تصويت مرفوض: ${res.error}`);
            else if (mode === "later") lateVotes.push({ p, send });
          }
          // كل مصوّت صوته ينحسب مرة وحدة: العداد اللي تشوفه الجوالات = الأصوات نفسها
          const voteRows = this.db.rows("mafia_votes").filter((x) => x.room_code === code && x.round === room.night_number);
          const voters = voteRows.map((x) => x.voter_id as string);
          if (new Set(voters).size !== voters.length) v("مصوّت له أكثر من صوت");
          const tally = this.room(code).vote_counts ?? {};
          const truth = countVotes(voteRows.map((x) => ({ targetId: (x.target_id as string | null) ?? null })));
          const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
          if (sum(tally) !== voters.length || JSON.stringify(Object.entries(tally).sort()) !== JSON.stringify(Object.entries(truth).sort())) {
            v(`عداد الأصوات ${JSON.stringify(tally)} ما يطابق الأصوات ${JSON.stringify(truth)}`);
          }
          checkVoterNames(voteRows);
          clock.to(Date.parse(room.phase_ends_at!) + 500);
          await advanceBy(this.pickOne(alive));
          // الجوكر طلع بالتصويت: اللعبة تنتهي على طول (بدون نتيجة تصويت ولا ليلة)، وغيره ما يفوّز الجوكر
          {
            const after = this.room(code);
            const outId = after.vote_result?.eliminatedId;
            const jokerOut = Boolean(outId && originalRoles[outId] === "joker");
            if (jokerOut && (after.phase !== "ended" || !isJokerWin(after))) v(`الجوكر طلع بالتصويت واللعبة ${after.phase}/${after.winner}`);
            if (!jokerOut && isJokerWin(after)) v("الجوكر فاز وهو ما طلع بالتصويت");
          }
          // إعادات الأصوات اللي وصلت بعد ما خلص التصويت: نفس الرد (نجاح)، وما تغيّر النتيجة
          if (lateVotes.length) {
            const resultBefore = JSON.stringify(this.room(code).vote_result);
            for (const lv of lateVotes) {
              result.resends.voteLater++;
              const again = await lv.send();
              if (!again.success) v(`${lv.p.name}: إعادة الصوت بعد التصويت رُفضت: ${again.error}`);
            }
            if (JSON.stringify(this.room(code).vote_result) !== resultBefore) v("إعادة صوت متأخرة غيّرت نتيجة التصويت");
            lateVotes.length = 0;
          }
          break;
        }

        case "vote_result": {
          // بعد العد النهائي بنهاية التصويت
          checkVoterNames(this.db.rows("mafia_votes").filter((x) => x.room_code === code && x.round === room.night_number));
          clock.to(Date.parse(room.phase_ends_at!) + 500);
          await advanceBy(this.pickOne(alivePlayers()));
          break;
        }

        default:
          result.hang = `مرحلة غير متوقعة ${room.phase}`;
          break;
      }
      if (result.hang) break;
    }

    const finalRoom = this.room(code);
    result.winner = isJokerWin(finalRoom) ? "joker" : finalRoom.winner;
    result.leadMoves = this.db.rows("mafia_actions").filter((a) => a.room_code === code && a.step === "lead:mafia").length;

    // إعلان الساحر: مرة وحدة بس، بصباح ليلة اختياره، بدون ذكر أي فئة (ولو مات بنفس الليلة يطلع مع إعلان موته).
    // لو انتهت اللعبة بتلك الليلة ما فيه صباح أصلاً.
    if (result.magician) {
      const m = result.magician;
      const withMagic = result.mornings.filter((x) => x.kinds.includes("magic"));
      if (m.picked && m.pickedNight !== null) {
        const morning = result.mornings.find((x) => x.night === m.pickedNight);
        if (morning) {
          const magic = morning.kinds.filter((k) => k === "magic").length;
          if (magic !== 1) v(`إعلان الساحر طلع ${magic} مرة بصباح ليلة اختياره`);
          const text = morning.texts[morning.kinds.indexOf("magic")] ?? "";
          if (/المحقق|الطبيب|الجندي|محقق|طبيب|جندي/.test(text)) v(`إعلان الساحر يذكر الفئة: ${text}`);
          if (text !== "الساحر اختار فئة") v(`نص إعلان الساحر: ${text}`);
          if (m.diedSameNight && !morning.targets.includes(magicianId ?? "")) v("الساحر مات بليلة اختياره بدون إعلان موته");
        }
        if (withMagic.some((x) => x.night !== m.pickedNight)) v("إعلان الساحر طلع بصباح غير ليلة اختياره");
      } else if (withMagic.length) {
        v("إعلان الساحر طلع وهو ما اختار");
      }
      // الساحر ياخذ بس المحقق أو الطبيب أو الجندي — أبد مو العميل ولا القناص ولا الجوكر (حتى لو مات صاحبها)
      const magicianNow = magicianId ? this.roles(code)[magicianId] : null;
      if (magicianNow && !["magician", "detective", "doctor", "soldier"].includes(magicianNow)) v(`الساحر صار ${magicianNow}`);
    }
    if (result.agent) {
      const a = result.agent;
      const acts = this.db.rows("mafia_actions").filter((x) => x.room_code === code);
      const leaks = this.leakRows(code);
      a.leaks = leaks.length;
      a.leakNights = leaks.map((l) => l.night);
      a.died = Boolean(agentId && !this.aliveIds(code).has(agentId));
      a.killedByMafia = result.mornings.some((m) => m.kinds.some((k, i) => k === "kill" && m.targets[i] === agentId));
      for (const row of acts.filter((x) => x.step === "agent")) {
        if ((row.night as number) % 2 === 0) v(`العميل اختار بليلة زوجية (${row.night})`);
        // العميل ما يختار نفسه (يكشف نفسه للمافيا)
        if (row.target_id && row.target_id === row.actor_id) v(`العميل اختار نفسه (ليلة ${row.night})`);
        const leak = leaks.filter((l) => l.night === row.night && l.actorId === row.actor_id);
        if (row.target_id && leak.length !== 1) v(`العميل اختار بالليلة ${row.night} والتسريبات ${leak.length}`);
        else if (row.target_id && leak[0].targetId !== row.target_id) v("التسريب على غير اللي اختاره العميل");
      }
      for (const l of leaks) {
        if (!acts.some((x) => x.step === "agent" && x.night === l.night && x.actor_id === l.actorId && x.target_id === l.targetId)) v(`تسريب بدون اختيار العميل (ليلة ${l.night})`);
        // الفئة المسرّبة = فئته (الحالية، أو الأصلية لو الساحر تغيّرت فئته بعد التسريب)
        if (l.role !== this.roles(code)[l.targetId] && l.role !== originalRoles[l.targetId]) v(`التسريب قال ${l.role} واللاعب ${this.roles(code)[l.targetId]}`);
      }
      // إعلان الصباح: بس بالليلة اللي سرّب فيها العميل فعلاً (مرة وحدة)، وبعد موته ما يطلع
      for (const m of result.mornings) {
        const n = m.kinds.filter((k) => k === "agent_leak").length;
        const want = leaks.some((l) => l.night === m.night) ? 1 : 0;
        if (n !== want) v(`إعلان العميل طلع ${n} مرة بصباح الليلة ${m.night} (المتوقع ${want}: ${want ? "سرّب" : "ما سرّب"})`);
        if (n && a.aliveAtNight[m.night] === false) v(`إعلان العميل طلع بصباح الليلة ${m.night} والعميل ميت قبلها`);
        const text = m.texts[m.kinds.indexOf("agent_leak")];
        if (n && text !== "العميل سرّب معلومة للمافيا") v(`نص إعلان العميل: ${text}`);
      }
      for (const l of leaks) if (a.aliveAtNight[l.night] === false) v(`العميل سرّب بالليلة ${l.night} وهو ميت`);
      // الحماسي: خطوة العميل تطلع بكل ليلة فردية وهو حي أولها (وخلصت لين الصباح)، وما تطلع وهو ميت
      if (!isFastMafia(settings)) {
        for (const [key, alive] of Object.entries(a.aliveAtNight)) {
          const night = Number(key);
          if (!isAgentNight(settings, night) || !alive || !result.mornings.some((m) => m.night === night)) continue;
          if (!a.stepNights.includes(night)) v(`خطوة العميل ما طلعت بالليلة ${night} وهو حي`);
        }
      }
    }
    // الصحفي كشف الجوكر: "مواطن"
    for (const m of result.mornings) {
      for (const t of m.texts) {
        const hit = t.match(/^الصحفي كشف: (.+) فئته (.+)$/);
        const who = hit && players.find((p) => p.name === hit[1]);
        if (who && originalRoles[who.id] === "joker" && hit![2] !== "مواطن") v(`الصحفي كشف الجوكر: ${hit![2]}`);
      }
    }
    if (finalRoom.phase === "ended") {
      // الفائز لازم يطابق الحالة. الجوكر: طلع بالتصويت (هو اللي بنتيجة التصويت، وميت)، وإعلانه مرة وحدة،
      // والفائز بالقاعدة 'joker' — أو فاضي لو القاعدة قبل 0024
      if (isJokerWin(finalRoom)) {
        const jokerId = finalRoom.vote_result?.eliminatedId;
        if (!jokerId || originalRoles[jokerId] !== "joker") v("فوز الجوكر بدون ما يطلع الجوكر بالتصويت");
        if (jokerId && this.aliveIds(code).has(jokerId)) v("الجوكر فاز وهو للحين حي");
        const wantWinner = this.db.legacyWinnerCheck ? null : "joker";
        if (finalRoom.winner !== wantWinner) v(`فائز الجوكر بالغرفة ${finalRoom.winner} (المتوقع ${wantWinner})`);
        const jw = (finalRoom.announcements ?? []).filter((a) => a.kind === "joker_win");
        if (jw.length !== 1 || jw[0].targetId !== jokerId || jw[0].text !== "🃏 الجوكر ضحك عليكم!") v(`إعلان الجوكر: ${JSON.stringify(jw)}`);
      } else {
        const expected = checkWinner(this.engineOf(code));
        if (finalRoom.winner !== expected) v(`الفائز ${finalRoom.winner} والمتوقع ${expected}`);
      }
      if (!finalRoom.final_roles || finalRoom.final_roles.length !== players.length) v("final_roles ناقصة");
      // تنحسب مع أول صباح (وتنعاد كل صباح — الدالة بالقاعدة ما تحسب إلا مرة): لازم مرة على الأقل
      const counted = sessionLog.filter((s) => s.room === code && s.op === "count").length - sessionsBefore;
      if (counted < 1) v("اللعبة ما انحسبت");
    } else if (!result.hang) {
      result.hang = `انتهت الحلقة والمرحلة ${finalRoom.phase}`;
    }
    result.dbOps = Object.values(this.db.stats).reduce((a, b) => a + b, 0) - opsBefore;
    return result;
  }

  /**
   * دور ليل واحد (الحماسي: دور واحد من الأدوار، السريع: الليل كله). كل جهاز: يأكد وصول الشاشة
   * (أو يتأخر أو ما توصله)، ثم يختار أو يجاوب التمويه (أو ما يختار). المافيا غير القائد يطلبون القرار
   * لو القائد ما وصلته. ولو ما خلص الدور: المنشئ يتخطى (الحماسي) أو المؤقت يخلص (السريع).
   */
  private async playNightStep(
    code: string,
    players: Truth[],
    host: Truth,
    hostUser: string,
    scenario: Scenario,
    result: GameResult,
    v: (m: string) => void,
    checkView: (p: Truth) => Promise<Awaited<ReturnType<typeof mafia.getMafiaMyView>>>,
    advanceBy: (p: Truth) => Promise<void>,
    skipByHost: () => Promise<unknown>
  ) {
    const room = this.room(code);
    const seq = room.phase_seq;
    const fast = isFastMafia(room.settings);
    const night = room.night_number;
    const step = room.night_step;
    const roles = this.roles(code);
    const originalRoles = this.originalRoles(code);
    const alive = this.aliveIds(code);
    const aliveP = players.filter((p) => alive.has(p.id));
    const t0 = clock.now;

    // run = حدث جاهز (ضغطة تمويه بلحظة انتقال القرار، أو إعادة إرسال بعد المهلة)
    // inflight = إعادة إرسال انرسلت فعلاً: لو تغيّرت المرحلة قبل موعدها توصل متأخرة (مثل طلب كان بالطريق)
    type Ev = { at: number; kind: "ack" | "act" | "claim" | "run"; p: Truth; run?: () => Promise<unknown>; inflight?: boolean };
    const events: Ev[] = [];
    const ackAt = new Map<string, number>();
    for (const p of aliveP) {
      let delay = scenario.ackDelay?.(p, night, roles);
      if (delay === undefined) {
        delay = this.chance(this.behavior.offline) ? Infinity : this.chance(this.behavior.lateAck) ? 16000 + this.rnd() * 6000 : 200 + this.rnd() * 2500;
      }
      if (delay === Infinity) continue;
      ackAt.set(p.id, t0 + delay);
      events.push({ at: t0 + delay, kind: "ack", p });
      const noPick = scenario.noPick?.(p, night, step, roles) ?? this.chance(this.behavior.noPick);
      if (!noPick) events.push({ at: t0 + delay + 500 + this.rnd() * 3000, kind: "act", p });
    }
    // المافيا غير القائد: يطلبون القرار بعد أقصى انتظار (مثل الجوال: 15 ثانية من أول ما شافوا المرحلة)
    const leaderId = mafiaLeaderId(this.engineOf(code), night, room.settings.leadSeed);
    if (step === "mafia" || fast) {
      for (const p of aliveP) {
        if (roles[p.id] !== "mafia" || p.id === leaderId || !ackAt.has(p.id)) continue;
        // مثل الجوال: أول طلب بعد أقصى انتظار من لحظة ما وصلته الشاشة، وبعدها كل 4 ثواني لين ينحسم (runClaim)
        const claimAt = ackAt.get(p.id)! + MAFIA_CONFIG.FAST_ROLE_WAIT_SECONDS * 1000 + 300;
        events.push({ at: claimAt, kind: "claim", p });
        // ضغطة تمويه بلحظة انتقال القرار (شاشته على سؤال التمويه): بدل اختياره العادي
        const spec = scenario.decoyAtClaim?.(p, night, roles);
        if (spec) {
          for (let i = events.length - 1; i >= 0; i--) if (events[i].kind === "act" && events[i].p.id === p.id) events.splice(i, 1);
          events.push({
            at: claimAt + spec.offsetMs,
            kind: "run",
            p,
            run: async () => {
              const cur = this.room(code);
              if (cur.phase !== "night_act" || cur.phase_seq !== seq) return;
              const outcome = await sendDecoy(p, spec.target);
              if (outcome !== "error") result.decoyAtClaim.push({ night, playerId: p.id, target: spec.target, outcome });
            },
          });
        }
      }
    }
    events.sort((a, b) => a.at - b.at);

    const hostSkipsEarly = !fast && this.chance(this.behavior.hostSkip);
    const skipAt = hostSkipsEarly ? t0 + 4000 + this.rnd() * 8000 : Infinity;
    const acted = new Set<string>();
    const executed = new Set<Ev>();
    const magicianId = players.find((x) => originalRoles[x.id] === "magician")?.id ?? "";

    const runAck = (p: Truth) => mafia.ackMafiaNightTask({ roomCode: code, token: p.token, seq });
    const runClaim = async (p: Truth) => {
      const r = await mafia.claimMafiaLead({ roomCode: code, token: p.token, seq });
      // صار القائد: ياخذ مهمته ويختار — بعد ما يمر تجاهل الضغط (ثانية ونص) على شاشته اللي تبدلت
      if (r.success && r.data.leader && !acted.has(p.id)) events.push({ at: clock.now + 1600, kind: "act", p });
      // بدري للحين: يعيد الطلب بعد 4 ثواني (مثل الجوال)
      else if (r.success && !r.data.stop) events.push({ at: clock.now + 4000, kind: "claim", p });
    };
    const resendMode = (): "together" | "later" | null =>
      this.chance(this.behavior.resend) ? (this.chance(0.5) ? "together" : "later") : null;
    type Investigation = { targetName: string; isMafia: boolean; agent?: boolean } | null | undefined;
    const sameInvestigation = (a: Investigation, b: Investigation) =>
      (a?.targetName ?? null) === (b?.targetName ?? null) && (a?.isMafia ?? null) === (b?.isMafia ?? null) && Boolean(a?.agent) === Boolean(b?.agent);
    /**
     * جواب التمويه (ومعه إعادة الإرسال لو الرد ما وصل). rejected = انتقل له قرار المافيا قبل ما يوصل:
     * الجوال يبدّل الشاشة ("انتقل لك قرار القتل") ويتجاهل الضغط ثانية ونص، وبعدها يختار من مهمته.
     */
    const sendDecoy = async (p: Truth, targetId: string): Promise<"saved" | "rejected" | "error"> => {
      const send = () => mafia.submitMafiaDecoy({ roomCode: code, token: p.token, targetId, seq });
      const mode = resendMode();
      let r: Awaited<ReturnType<typeof send>>;
      if (mode === "together") {
        result.resends.together++;
        const [a, b] = await Promise.all([send(), send()]);
        const moved = (x: typeof a) => !x.success && x.error.includes("اختر من مهمتك");
        if (a.success !== b.success && !moved(a) && !moved(b)) v(`${p.name}: إعادة التمويه بنفس اللحظة ما رجعت نفس الرد`);
        r = a.success ? b : a;
      } else r = await send();
      if (!r.success) {
        if (r.error.includes("اختر من مهمتك")) {
          result.notes.push(`${p.name}: انتقل له القرار وهو على التمويه`);
          events.push({ at: clock.now + 1600, kind: "act", p });
          return "rejected";
        }
        v(`${p.name}: تمويه مرفوض: ${r.error}`);
        return "error";
      }
      if (mode === "later") {
        events.push({
          at: clock.now + 4000,
          kind: "run",
          p,
          inflight: true,
          run: async () => {
            result.resends.later++;
            const again = await send();
            if (!again.success && !again.error.includes("اختر من مهمتك")) v(`${p.name}: إعادة التمويه بعد المهلة رُفضت: ${again.error}`);
          },
        });
      }
      return "saved";
    };
    const runAct = async (ev: Ev): Promise<void> => {
      const cur = this.room(code);
      if (cur.phase !== "night_act" || cur.phase_seq !== seq) return;
      const res = await checkView(ev.p);
      if (!res.success) {
        v(`${ev.p.name}: جلب الحالة فشل: ${res.error}`);
        return;
      }
      const view = res.data;
      const liveRoles = this.roles(code);
      if (view.task && !view.task.locked) {
        const task = view.task;
        // العميل ما يختار نفسه: مو بخياراته، والسيرفر يرفضه لو انرسل (الطلب المرفوض ما يكتب شي)
        if (task.step === "agent") {
          if (task.options.some((o) => o.id === ev.p.id)) v(`${ev.p.name}: العميل نفسه بخيارات مهمته`);
          const self = await mafia.submitMafiaNightAction({ roomCode: code, token: ev.p.token, seq, targetId: ev.p.id });
          result.rulesTried.agentSelf++;
          if (self.success) v(`${ev.p.name}: السيرفر قبل إن العميل يختار نفسه`);
        }
        // الساحر: خياراته المحقق أو الطبيب أو الجندي بس، والعميل أو القناص أو الجوكر الميت يرفضه السيرفر
        if (task.step === "magician") {
          if (task.options.some((o) => !["detective", "doctor", "soldier"].includes(liveRoles[o.id]))) v(`${ev.p.name}: الساحر عنده خيار فئة مو مسموحة`);
          const deadNew = players.find((x) => !alive.has(x.id) && ["agent", "sniper", "joker"].includes(liveRoles[x.id]));
          if (deadNew) {
            const bad = await mafia.submitMafiaNightAction({ roomCode: code, token: ev.p.token, seq, targetId: deadNew.id });
            result.rulesTried.magicianNew++;
            if (bad.success) v(`${ev.p.name}: السيرفر قبل إن الساحر ياخذ ${liveRoles[deadNew.id]}`);
          }
        }
        let target: string | null | undefined = scenario.pick?.({ player: ev.p, step: task.step, options: task.options, night, roles: liveRoles, originalRoles, alive });
        if (target === undefined) {
          if (mafiaCanPassStep(task.step) && this.chance(0.3)) target = null;
          else if (task.options.length === 0) target = null;
          else {
            // المافيا ما يذبحون زميلهم بالعشوائي (التمويه نادر)، والباقي عشوائي
            const opts = task.step === "mafia" ? task.options.filter((o) => liveRoles[o.id] !== "mafia") : task.options;
            target = this.pickOne(opts.length ? opts : task.options).id;
          }
        }
        if (target === null && !mafiaCanPassStep(task.step)) target = task.options[0]?.id ?? null;

        // السريع، الساحر: شاشة وحدة — البطاقة (target) والشخص بطلب واحد. الشخص من أهداف البطاقة بنفس
        // توجيه السيناريو لفئتها (الطبيب يحمي فلان…)، والجندي بدون شخص (الدرع بس)
        let card: string | undefined;
        let person: string | null = null;
        if (task.step === "magician") {
          if (fast !== Boolean(task.cards)) v(`الساحر بالسريع=${fast} وبطاقات الشاشة الواحدة=${Boolean(task.cards)}`);
          if (task.cards) {
            result.magician!.fastCards = task.cards.length;
            if (task.cards.length !== task.options.length) v("بطاقات الساحر ما تطابق خياراته");
            if (target) {
              const c = task.cards.find((x) => x.id === target);
              if (!c) v("الساحر اختار بطاقة مو موجودة");
              else {
                card = c.id;
                if (c.role === "soldier" && c.options.length) v("بطاقة الجندي معها أهداف");
                if (c.options.length) {
                  let who = scenario.pick?.({ player: ev.p, step: c.role as MafiaNightStep, options: c.options, night, roles: liveRoles, originalRoles, alive });
                  if (who === undefined || who === null || !c.options.some((o) => o.id === who)) who = this.pickOne(c.options).id;
                  person = who;
                }
              }
            }
          }
        }
        // مثل الجوال: الطلب معه رقم المرحلة، ولو رده ما وصل بالمهلة يعيده (بنفس اللحظة أو بعد المهلة)
        const payload = card ? { targetId: person, card } : { targetId: target ?? null };
        const send = () => mafia.submitMafiaNightAction({ roomCode: code, token: ev.p.token, seq, ...payload });
        const mode = resendMode();
        let r: Awaited<ReturnType<typeof send>>;
        if (mode === "together") {
          result.resends.together++;
          const [a, b] = await Promise.all([send(), send()]);
          if (a.success !== b.success || (a.success && b.success && !sameInvestigation(a.data.detectiveResult, b.data.detectiveResult))) {
            v(`${ev.p.name} (${task.step}): إعادة الإرسال بنفس اللحظة ما رجعت نفس الرد: ${a.success ? "نجح" : a.error} / ${b.success ? "نجح" : b.error}`);
          }
          r = a.success ? a : b;
        } else r = await send();
        if (!r.success) {
          v(`${ev.p.name} (${task.step}): اختيار مرفوض: ${r.error}`);
          return;
        }
        if (mode === "later") {
          const first = r.data.detectiveResult;
          const stepName = task.step;
          events.push({
            at: clock.now + 4000,
            kind: "run",
            p: ev.p,
            inflight: true,
            run: async () => {
              result.resends.later++;
              const again = await send();
              if (!again.success) v(`${ev.p.name} (${stepName}): إعادة الإرسال بعد المهلة رُفضت: ${again.error}`);
              else if (!sameInvestigation(first, again.data.detectiveResult)) v(`${ev.p.name}: نتيجة التحقيق اختلفت بإعادة الإرسال`);
            },
          });
        }
        acted.add(ev.p.id);
        if (task.step === "agent" && result.agent) {
          const liveNow = this.roles(code);
          const mafiaNow = players.filter((x) => liveNow[x.id] === "mafia" && this.aliveIds(code).has(x.id));
          const leak = this.leakRows(code).find((l) => l.night === night);
          if (!leak) v(`العميل اختار بالليلة ${night} وما انحفظ التسريب`);
          let all = Boolean(leak);
          for (const m of mafiaNow) {
            const mv = await checkView(m);
            if (!mv.success || !leak || mv.data.agentLeakTonight !== agentLeakText(leak.targetName, leak.role)) all = false;
          }
          if (all) result.agent.sameMoment++;
          else if (leak) v(`العميل اختار بالليلة ${night} وواحد من المافيا ما شاف التسريب على طول`);
        }
        if (task.step === "magician") {
          result.magician!.offered = true;
          if (target) {
            const picked = this.roles(code)[ev.p.id];
            result.magician!.picked = picked;
            result.magician!.pickedNight = night;
            if (picked === "magician") v("الساحر اختار فئة وما تغيّرت فئته");
            if (card) {
              // السريع: فعل فئته الجديدة لازم يكون مسجّل بنفس الطلب (المحقق/الطبيب)، وما فيه مهمة ثانية
              result.magician!.pickedWithPerson = Boolean(person);
              if (person) {
                const row = this.db.rows("mafia_actions").find((a) => a.room_code === code && a.night === night && a.actor_id === ev.p.id && a.step === picked && a.target_id === person);
                if (!row) v("السريع: اختيار الساحر للشخص ما انسجّل مع البطاقة");
                result.magician!.actedSameNight = true;
                if (picked === "detective") {
                  const truth = liveRoles[person] === "mafia";
                  if (!r.data.detectiveResult || r.data.detectiveResult.isMafia !== truth) v("السريع: نتيجة تحقيق الساحر غلط أو ناقصة");
                }
              }
              const again = await checkView(ev.p);
              if (again.success && again.data.task && !again.data.task.locked) v(`السريع: بعد اختيار البطاقة طلعت للساحر مهمة ثانية (${again.data.task.step})`);
            } else if (fast && MAFIA_NIGHT_ORDER.includes(picked as MafiaNightStep)) {
              // طلب بدون بطاقة (الطريقة القديمة): فئته الجديدة لها دور — يختار له بعد شوي بنفس الليل
              events.push({ at: clock.now + 1500 + this.rnd() * 2000, kind: "act", p: ev.p });
            }
          }
        } else if (ev.p.id === magicianId && result.magician?.picked && result.magician.pickedNight === night) {
          result.magician.actedSameNight = true;
        }
        if (task.step === "detective" && r.data.detectiveResult) {
          const target2 = players.find((x) => x.id === target);
          const truth = target2 ? liveRoles[target2.id] === "mafia" : false;
          if (r.data.detectiveResult.isMafia !== truth) v("نتيجة التحقيق غلط");
          // العميل: "عميل!" للمحقق بس (والصبح "تحقيق فاشل")
          if (Boolean(r.data.detectiveResult.agent) !== (target2 ? liveRoles[target2.id] === "agent" : false)) v("نتيجة التحقيق مع العميل غلط");
        }
      } else if (!view.task && view.decoyId === null) {
        const others = [...alive].filter((id) => id !== ev.p.id);
        if (others.length) await sendDecoy(ev.p, this.pickOne(others));
      }
    };

    // الأحداث اللي وقتها متقارب (أقل من 300 ملي ثانية) تنفّذ مع بعض — طلبات متزامنة فعلاً، والقاعدة الوهمية
    // تتداخل بينها — عشان نصيد سباقات التزامن (مثل اختيار الساحر مع اختيار لاعب ثاني بنفس اللحظة)
    for (;;) {
      events.sort((a, b) => a.at - b.at);
      const pending = events.filter((e) => !executed.has(e));
      if (pending.length === 0) break;
      const cur = this.room(code);
      if (cur.phase !== "night_act" || cur.phase_seq !== seq) break; // الدور خلص
      const deadline = cur.phase_ends_at ? Date.parse(cur.phase_ends_at) : Infinity;
      const first = pending[0];
      if (first.at > deadline || first.at > skipAt) break;
      clock.to(first.at);
      // نفس اللاعب ما يرسل اختيارين بنفس اللحظة (الجوال الحقيقي يمنعها بنفسه): اختياره الثاني ينتظر الدفعة الجاية
      const actors = new Set<string>();
      const batch = pending.filter((e) => {
        if (e.at > first.at + 300 || e.at > deadline || e.at > skipAt) return false;
        if (e.kind !== "act") return true;
        if (actors.has(e.p.id)) return false;
        actors.add(e.p.id);
        return true;
      });
      for (const e of batch) executed.add(e);
      await Promise.all(
        batch.map((e) => {
          if (e.kind === "ack") return runAck(e.p);
          if (e.kind === "claim") return runClaim(e.p);
          if (e.kind === "run") return e.run!();
          return runAct(e);
        })
      );
    }

    // إعادات الإرسال اللي كانت بالطريق لما خلص الدور: توصل متأخرة — لازم تنجح مثل الأول
    const flushInflight = async () => {
      for (const e of events) {
        if (executed.has(e) || !e.inflight) continue;
        executed.add(e);
        await e.run!();
      }
    };

    // الدور ما خلص لحاله: السريع ينتهي بالمؤقت، والحماسي بتخطي المنشئ
    const cur = this.room(code);
    if (cur.phase !== "night_act" || cur.phase_seq !== seq) {
      await flushInflight();
      return;
    }
    if (fast) {
      const deadline = Date.parse(cur.phase_ends_at!);
      clock.to(deadline + 500);
      await advanceBy(this.pickOne(aliveP.length ? aliveP : players));
    } else {
      clock.to(Math.min(skipAt, clock.now + 20000));
      await skipByHost();
    }
    const after = this.room(code);
    if (after.phase === "night_act" && after.phase_seq === seq) v(`الدور ${step ?? "fast"} ما مشى بعد التخطي/المؤقت`);
    await flushInflight();
    // الساحر: مهمته ما وصلته أبداً (missed)
    if (result.magician && !result.magician.picked) {
      const missed = this.db.rows("mafia_actions").some((a) => a.room_code === code && a.night === night && a.step === "missed:magician");
      if (missed) result.magician.missed = true;
    }
  }
}

/** بداية رسالة تسريب العميل (agentLeakText) — تفرّقها عن رسائل الساحر */
const AGENT_LEAK_PREFIX = "🕵️ العميل سرّب لكم";

export const ROLE_LABELS: Record<MafiaRole, string> = {
  mafia: "مافيا",
  detective: "المحقق",
  doctor: "الطبيب",
  citizen: "مواطن",
  magician: "الساحر",
  journalist: "الصحفي",
  soldier: "الجندي",
  suicide: "المنتقم",
  silencer: "المسكت",
  sheikh: "الشيخ",
  agent: "العميل",
  sniper: "القناص",
  joker: "الجوكر",
};
export { ALL_ROLES, mafiaNightSteps, randomUUID };
