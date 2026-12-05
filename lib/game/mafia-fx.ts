"use client";

import { getMafiaSoundTiming, playMafiaSound, type MafiaSound } from "@/lib/game/mafia-sounds";
import { MAFIA_ROLES } from "@/constants/mafia";
import type { MafiaNightStep, MafiaRole } from "@/types";

/**
 * مؤثرات لعبة المافيا (التصميم المعتمد 4 ديسمبر 2026): البطاقة هي البطل — كل حدث يصير على بطاقة
 * (تنشق، تنختم، تنقلب، تنحمى). المؤثرات العامة على "بطاقة اسم" عشان الفئة ما تنكشف، والنسخة الخاصة
 * على جوال الشخص المعني بس. الصوت الحالي ينربط مع اللحظة المفتاحية لكل مؤثر (أقوى لحظة بالصوت).
 * الحركات تشتغل حتى لو الصوت مكتوم.
 */

export type MafiaFxKind =
  /** 02 الاغتيال: الشق على بطاقة اسم الضحية (الكل) */
  | "kill"
  /** 02 على جوال الضحية: نفس الشق على بطاقة "أنت"، و"أنت مقتول!" */
  | "victim"
  /** 04 الحماية: الدرع حول بطاقة اسم اللي انحمى (الكل) */
  | "saved"
  /** 04 على جوال اللي انحمى: "أنت" وشارة الطبيب، و"المافيا حاولوا يذبحونك! بس فكك الله" */
  | "escaped"
  /** 13 درع الجندي: الضربة على الدرع، ينكسر، وبطاقة اسمه تنقلب لبطاقة الجندي (الكل) */
  | "soldier"
  /** 13 على جوال الجندي: بطاقته هو، و"درعك صدّ الضربة!" */
  | "soldier_me"
  /** 05 المسكت: موجة الصوت تنقطع على بطاقة اسمه (الكل) */
  | "silence"
  /** 05 على جوال الممنوع: نفس الشي على بطاقة "أنت" */
  | "silence_me"
  /** 03 الصباح: ختم "تحقيق صحيح" */
  | "investigate_hit"
  /** 03 الصباح: ختم "تحقيق فاشل" */
  | "investigate_miss"
  /** 12 الصباح: دائرة سحر وبطاقة "؟" (بدون الفئة) */
  | "magic"
  /** الصحفي: فلاش، وبعده بطاقة اللاعب اللي انكشف مثل صورة صحفية */
  | "journalist"
  /** 08 انفجار المنتقم */
  | "bomb"
  /** على جوال هدف المنتقم اللي مات: المؤثر الحالي للضحية */
  | "victim_bomb"
  /** طلع بالتصويت: بطاقة اسمه تطيح وتختفي في الظلام */
  | "doom"
  /** طلع بالتصويت، على جواله هو: نفس الطيحة على بطاقة "أنت"، و"أنت مقتول!" (نفس الطول) */
  | "victim_doom"
  /** المنشئ ذبح الممنوع اللي تكلم أو الغشاش: شق 02 على بطاقة اسمه مع أيقونة المسكت أو المافيا */
  | "hushed"
  | "victim_hushed"
  | "victim_cheat"
  /** 07 طلقة القناص (الكل) */
  | "snipe"
  /** 07 الطلقة على الجندي: نفس المنظار، والبطاقة ما تطيح (بعدها درع الجندي 13) */
  | "snipe_shield"
  /** 07 على جوال اللي انضرب: بطاقة "أنت"، و"أنت مقتول!" */
  | "victim_snipe"
  /** 14 الشيخ: منظم (باب المجلس ينفتح) أو عشوائي (فقاعات كلام) */
  | "sheikh_led"
  | "sheikh_open";

/** بيانات المؤثر — كلها من الإعلانات العامة أو حالة الجهاز نفسه، ما فيها شي جديد */
export interface MafiaFxData {
  /** الاسم على بطاقة الاسم */
  name?: string;
  /** نص الإعلان (حرفياً) */
  text?: string;
  /** العنوان والسطر تحته (النسخ الخاصة) */
  title?: string;
  sub?: string;
  /** بطاقة الفئة اللي تطلع (الضحية: فئته هو، الصحفي: الفئة اللي انكشفت) */
  role?: MafiaRole;
  /** أيقونة صغيرة على البطاقة (المنشئ ذبح: المسكت أو المافيا) */
  icon?: MafiaRole;
  /** المسكت: الممنوع مات الليلة (بدون شريط "ممنوع من الكلام") */
  died?: boolean;
  /** الاغتيال: الضحية العميل — من نص الإعلان نفسه ("… — تم اغتيال العميل")، مو من أي حقل فئة */
  agentKilled?: boolean;
  /** المنتقم: مصير هدفه */
  fate?: "killed" | "saved" | "shield";
  /** الشيخ العشوائي: أسماء الأحياء (فقاعات الكلام) */
  names?: string[];
}

export interface MafiaFxEvent {
  id: number;
  kind: MafiaFxKind;
  /** طول المشهد كامل (ثواني) */
  length: number;
  /** تأخير بداية المشهد (ثواني) — لو أقوى لحظة بالصوت بعد اللحظة المفتاحية */
  delay: number;
  /** تقليل الحركة: بدون اهتزاز ولا جزيئات، والحركة أقصر */
  reduced: boolean;
  data: MafiaFxData;
}

/** مدة مؤثرات الصباح: كل واحد لحاله بالترتيب بدون تداخل */
export const MORNING_FX_SECONDS = 3.5;

/** طول كل مشهد (ثواني) ولحظته المفتاحية (جزء من الطول) — الصوت يتزامن عليها */
const FX_SPEC: Record<MafiaFxKind, { length: number; key: number }> = {
  kill: { length: MORNING_FX_SECONDS, key: 0.31 },
  victim: { length: MORNING_FX_SECONDS, key: 0.31 },
  saved: { length: MORNING_FX_SECONDS, key: 0.3 },
  escaped: { length: MORNING_FX_SECONDS, key: 0.3 },
  soldier: { length: MORNING_FX_SECONDS, key: 0.28 },
  soldier_me: { length: MORNING_FX_SECONDS, key: 0.28 },
  silence: { length: MORNING_FX_SECONDS, key: 0.33 },
  silence_me: { length: MORNING_FX_SECONDS, key: 0.33 },
  investigate_hit: { length: MORNING_FX_SECONDS, key: 0.42 },
  investigate_miss: { length: MORNING_FX_SECONDS, key: 0.42 },
  magic: { length: MORNING_FX_SECONDS, key: 0.3 },
  journalist: { length: MORNING_FX_SECONDS, key: 0.1 },
  bomb: { length: MORNING_FX_SECONDS, key: 0.31 },
  victim_bomb: { length: MORNING_FX_SECONDS, key: 0.31 },
  doom: { length: 2.8, key: 0.35 },
  victim_doom: { length: 2.8, key: 0.35 },
  hushed: { length: MORNING_FX_SECONDS, key: 0.31 },
  victim_hushed: { length: MORNING_FX_SECONDS, key: 0.31 },
  victim_cheat: { length: MORNING_FX_SECONDS, key: 0.31 },
  snipe: { length: 4, key: 0.32 },
  snipe_shield: { length: 2.6, key: 0.5 },
  victim_snipe: { length: 4, key: 0.32 },
  sheikh_led: { length: 3, key: 0.22 },
  sheikh_open: { length: 2.6, key: 0.2 },
};

/** طول المشهد (ثواني) — للترتيب: اللي بعده يبدأ بعد ما يخلص */
export function mafiaFxSeconds(kind: MafiaFxKind, length?: number): number {
  return length ?? FX_SPEC[kind].length;
}

/**
 * مزامنة الصوت مع اللحظة المفتاحية (keyAt ثواني من بداية المؤثر): أقوى لحظة بالصوت تجي عليها.
 * الصوت هو اللي يتأخر بس — المؤثر نفسه ما يتأخر أبداً، عشان المؤثر العام يطلع بنفس اللحظة على كل الجوالات
 * (توقيت الصوت يختلف بين جوال حمّل ملف الصوت وجوال يستخدم الصوت المولّد). لو ذروة الصوت بعد اللحظة
 * المفتاحية: يبدأ على طول وذروته تجي بعدها بشوي.
 */
export function mafiaSoundSync(sound: MafiaSound, keyAt: number): { soundDelay: number; fxDelay: number } {
  const main = getMafiaSoundTiming(sound).main;
  return { soundDelay: Math.max(0, keyAt - main), fxDelay: 0 };
}

/** يشغّل الصوت بعد تأخير (ثواني) */
export function playMafiaSoundIn(sound: MafiaSound, seconds: number) {
  if (seconds <= 0.02) playMafiaSound(sound);
  else setTimeout(() => playMafiaSound(sound), seconds * 1000);
}

/** المستخدم طالب تقليل الحركة من إعدادات جهازه */
export function mafiaReducedMotion(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

type Listener = (e: MafiaFxEvent) => void;
const listeners = new Set<Listener>();
let nextId = 1;

export function subscribeMafiaFx(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * يشغّل الصوت والمؤثر مع بعض: أقوى لحظة بالصوت على اللحظة المفتاحية للمؤثر.
 * بدون fx: الصوت بس. silent: المؤثر بدون صوت (المسكت والشيخ).
 * length: طول غير الافتراضي (نتيجة التصويت أقصر عشان تركب بوقتها).
 * يرجّع طول المشهد كامل بالثواني (مع التأخير) — للي بعده بالترتيب.
 */
export function cueMafia(
  sound: MafiaSound | null,
  fx?: MafiaFxKind,
  opts: { silent?: boolean; data?: MafiaFxData; length?: number } = {}
): number {
  if (!fx) {
    if (sound && !opts.silent) playMafiaSound(sound);
    return 0;
  }
  const spec = FX_SPEC[fx];
  const length = opts.length ?? spec.length;
  const keyAt = spec.key * length;
  const sync = sound ? mafiaSoundSync(sound, keyAt) : { soundDelay: 0, fxDelay: 0 };
  if (sound && !opts.silent) playMafiaSoundIn(sound, sync.soundDelay);
  const event: MafiaFxEvent = {
    id: nextId++,
    kind: fx,
    length,
    delay: sync.fxDelay,
    reduced: mafiaReducedMotion(),
    data: opts.data ?? {},
  };
  listeners.forEach((l) => l(event));
  return sync.fxDelay + length;
}

/**
 * شاشات نهاية كل دور بالحماسي (نفسها عند الكل): اللحظة المفتاحية لكل دور (ثواني من بداية الشاشة) —
 * الصوت الحالي لكل دور يتزامن عليها.
 */
export const STEP_DONE_KEY: Record<MafiaNightStep, number> = {
  doctor: 0.45,
  mafia: 0.55,
  detective: 0.35,
  magician: 0.4,
  journalist: 0.15,
  suicide: 0,
  silencer: 0,
  agent: 0,
};

/**
 * المؤثرات الخاصة الهادية (نتيجة المحقق، تسريب العميل، الساحر) تنعرض مرة وحدة بس —
 * نفس النتيجة تظل ظاهرة بعدها بدون ما تتحرك من جديد (حتى لو حدّث الصفحة).
 */
const seenMemory = new Set<string>();
export function mafiaFxSeen(key: string): boolean {
  if (seenMemory.has(key)) return true;
  try {
    return window.sessionStorage.getItem(`mafia_fx:${key}`) === "1";
  } catch {
    return false;
  }
}
export function markMafiaFxSeen(key: string) {
  seenMemory.add(key);
  try {
    window.sessionStorage.setItem(`mafia_fx:${key}`, "1");
  } catch {
    // التخزين مقفل (تصفح خاص): الذاكرة تكفي لين يحدّث الصفحة
  }
}

/**
 * السريع: اختيار الساحر ينحفظ لحظة ما يأكد (ويتمسح لو فشل الطلب)، عشان الذوبان يطلع فوق مهمته الجديدة
 * لبقية الليل — شاشته تتحول على طول لمهمة الفئة الجديدة. لو عدّى الليلة: ما ينحفظ شي.
 */
const magPicks = new Map<string, MafiaRole>();
export function rememberMagicianPick(key: string, role: MafiaRole | null) {
  if (role) magPicks.set(key, role);
  else magPicks.delete(key);
  try {
    if (role) window.sessionStorage.setItem(`mafia_magpick:${key}`, role);
    else window.sessionStorage.removeItem(`mafia_magpick:${key}`);
  } catch {
    // التخزين مقفل: الذاكرة تكفي
  }
}
export function magicianPickOf(key: string): MafiaRole | null {
  const hit = magPicks.get(key);
  if (hit) return hit;
  try {
    const v = window.sessionStorage.getItem(`mafia_magpick:${key}`);
    return v && v in MAFIA_ROLES ? (v as MafiaRole) : null;
  } catch {
    return null;
  }
}

/**
 * جولة جديدة بنفس الغرفة (غرفة الانتظار أو كشف الأدوار): مفاتيح المؤثرات الخاصة واختيار الساحر فيها كود الغرفة
 * ورقم الليلة بس، والليالي ترجع تبدأ من 1 — فاللي من الجولة اللي قبل ينمسح، وإلا مؤثر الجولة الجديدة ما يتحرك
 * (يحسبه "انشاف")، والذوبان يطلع لجوال كان ساحر بنفس رقم الليلة
 */
export function forgetMafiaRoomFx(roomCode: string) {
  const ofRoom = (key: string) => key.split(":")[1] === roomCode;
  [...seenMemory].filter(ofRoom).forEach((k) => seenMemory.delete(k));
  [...magPicks.keys()].filter(ofRoom).forEach((k) => magPicks.delete(k));
  try {
    const stored: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) stored.push(window.sessionStorage.key(i) ?? "");
    stored
      .filter((k) => (k.startsWith("mafia_fx:") || k.startsWith("mafia_magpick:")) && ofRoom(k.slice(k.indexOf(":") + 1)))
      .forEach((k) => window.sessionStorage.removeItem(k));
  } catch {
    // التخزين مقفل: الذاكرة انمسحت وتكفي
  }
}
