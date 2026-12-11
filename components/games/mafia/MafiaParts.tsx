"use client";

import React, { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Volume2, VolumeX, Eye, Users, VenetianMask, Moon, WifiOff } from "lucide-react";
import { MAFIA_CONFIG, MAFIA_ROLES, mafiaCardSrc, mafiaIconSrc } from "@/constants/mafia";
import { isMafiaMuted, setMafiaMuted, subscribeMafiaMuted, unlockMafiaAudio } from "@/lib/game/mafia-sounds";
import type { MafiaAnnouncementKind, MafiaRole } from "@/types";
import { mafiaRoleCardLines } from "@/lib/guides/mafia";
import { AGENT_KILLED_TEXT, killAnnouncementText } from "@/lib/game/mafia-engine";
import { GuideText } from "@/components/guides/GuideContent";
import { BAR_BTN, CARD } from "./mafiaUi";

export function Panel({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <section className={`w-full ${CARD} animate-in zoom-in-95 ${className}`}>{children}</section>;
}

/**
 * تحت التحميل اللي ينتظر حالتي الخاصة: لو طوّل أو فشلت محاولة (ctx.weakNet) — سطر واضح بدل تحميل بدون نهاية.
 * المحاولات تكمل لحالها، وأول ما توصل الحالة يختفي السطر مع التحميل.
 */
export function WeakNetLine({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p role="status" className="flex items-center justify-center gap-2 text-center text-[14px] font-black text-ludn-gold-text animate-in fade-in">
      <WifiOff size={17} className="shrink-0" />
      النت ضعيف، نحاول نوصلك...
    </p>
  );
}

export function TimerBadge({ seconds, danger = 5, reserve = false }: { seconds: number | null; danger?: number; reserve?: boolean }) {
  // reserve: بدون رقم، المكان يظل محجوز بنفس المقاس (الشريط العلوي ما يطول فجأة وينزّل القائمة)
  if (seconds === null && !reserve) return null;
  if (seconds === null) {
    return (
      <span aria-hidden className="invisible min-w-14 px-3 py-1 rounded-xl font-display text-[22px] leading-tight tabular-nums text-center">
        0
      </span>
    );
  }
  const hot = seconds <= danger;
  const mm = Math.floor(seconds / 60);
  const ss = seconds % 60;
  return (
    <span
      className={`min-w-14 px-3 py-1 rounded-xl font-display text-[22px] leading-tight tabular-nums text-center ${
        hot ? "bg-rose-600 text-white animate-pulse" : "bg-ludn-surface-2 text-ludn-fg"
      }`}
      dir="ltr"
      aria-live="off"
    >
      {mm > 0 ? `${mm}:${String(ss).padStart(2, "0")}` : ss}
    </span>
  );
}

export function SoundToggle() {
  const muted = useSyncExternalStore(subscribeMafiaMuted, isMafiaMuted, () => false);
  return (
    <button
      type="button"
      onClick={() => {
        unlockMafiaAudio();
        setMafiaMuted(!muted);
      }}
      aria-label={muted ? "تشغيل الصوت" : "كتم الصوت"}
      title={muted ? "تشغيل الصوت" : "كتم الصوت"}
      className={`${BAR_BTN} ${muted ? "text-ludn-muted" : "text-ludn-green"}`}
    >
      {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
    </button>
  );
}

/** أيقونة الدور الدائرية (بدون كلام) */
export function RoleIcon({ role, className = "w-10 h-10" }: { role: MafiaRole; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={mafiaIconSrc(role)}
      alt={MAFIA_ROLES[role].label}
      draggable={false}
      className={`shrink-0 object-contain select-none ${className}`}
    />
  );
}

/**
 * بطاقة اسم: إطار ذهبي ورسمة شخص واسم اللاعب — المؤثرات العامة (الاغتيال، الحماية، المسكت، الطلقة…)
 * تصير عليها بدل بطاقة الفئة، عشان فئة اللاعب ما تنكشف.
 * width: عرض البطاقة (أي قيمة CSS، مثل "min(56vw, 220px)") — الخطوط والمسافات تتناسب معه.
 * name: بدون اسم = "؟" (مؤثرات الليل اللي ما تكشف مين). me: "أنت" بدل "لاعب" (على جوال الشخص نفسه).
 */
export function NameCard({
  name,
  me = false,
  width = "min(56vw, 220px, 30dvh)",
  className = "",
  children,
}: {
  name?: string;
  me?: boolean;
  width?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const shown = name?.trim() || "؟";
  // الاسم الطويل يصغر خطه بدل ما ينقص
  const fit = Math.min(1, 7 / Math.max(1, [...shown].length));
  return (
    <div className={`mfx-nc ${className}`} style={{ "--nc-w": width, "--nc-fit": fit } as React.CSSProperties}>
      <span className="mfx-nc-label">{me ? "أنت" : "لاعب"}</span>
      <svg viewBox="0 0 120 140" className="mfx-nc-fig" aria-hidden>
        <circle cx="60" cy="44" r="26" />
        <path d="M14 134c4-34 22-50 46-50s42 16 46 50" />
      </svg>
      <span className="mfx-nc-name">{shown}</span>
      {children}
    </div>
  );
}

/** كل إعلان من إعلانات الصباح بأيقونة الدور اللي سوّاه */
const ANNOUNCEMENT_ROLE: Partial<Record<MafiaAnnouncementKind, MafiaRole>> = {
  kill: "mafia",
  saved: "doctor",
  soldier: "soldier",
  bomb: "suicide",
  investigate_hit: "detective",
  investigate_miss: "detective",
  investigate_none: "detective",
  magic: "magician",
  journalist: "journalist",
  silence: "silencer",
  hushed_kill: "silencer",
  // المنشئ ذبح غشاش: أيقونة المافيا علامة اللعبة نفسها
  cheat_kill: "mafia",
  sheikh_open: "sheikh",
  sheikh_led: "sheikh",
  agent_leak: "agent",
  snipe: "sniper",
  snipe_shield: "sniper",
  joker_win: "joker",
};

export function AnnouncementIcon({ kind, className = "w-12 h-12" }: { kind: MafiaAnnouncementKind; className?: string }) {
  const role = ANNOUNCEMENT_ROLE[kind];
  if (role) return <RoleIcon role={role} className={className} />;
  // ليلة هادئة: ما أحد سوّى شي
  return (
    <span
      className={`shrink-0 rounded-full bg-ludn-surface-2 border-2 border-ludn-line text-ludn-gold-text flex items-center justify-center ${className}`}
    >
      <Moon className="w-1/2 h-1/2" />
    </span>
  );
}

/**
 * مكان "تم اغتيال العميل" بسطر الإعلان — بس لو السطر نفس نص ذبح العميل بالضبط (killAnnouncementText(اسم, true))،
 * وإلا -1. نفس المقارنة بالنص اللي بالمؤثر، وبدون أي معلومة ثانية
 */
function agentKilledAt(a: { kind: MafiaAnnouncementKind; text: string }): number {
  if (a.kind !== "kill") return -1;
  const head = killAnnouncementText("");
  const tail = killAnnouncementText("", true).slice(head.length);
  if (!a.text.startsWith(head) || !a.text.endsWith(tail)) return -1;
  const name = a.text.slice(head.length, a.text.length - tail.length);
  if (!name || killAnnouncementText(name, true) !== a.text) return -1;
  return a.text.length - AGENT_KILLED_TEXT.length;
}

/** نص سطر الإعلان (الصباح، نتائج الليلة، ليلة الحسم): "تم اغتيال العميل" عريضة وحمرا، وباقي السطر مثل ما هو */
export function AnnouncementText({ a }: { a: { kind: MafiaAnnouncementKind; text: string } }) {
  const at = agentKilledAt(a);
  if (at < 0) return <>{a.text}</>;
  return (
    <>
      {a.text.slice(0, at)}
      {/* الجملة كلها بسطر واحد (ما تنقسم بين سطرين) */}
      <span className="font-black text-red-400 whitespace-nowrap">{AGENT_KILLED_TEXT}</span>
    </>
  );
}

let artPreloaded = false;
/** البطاقات والأيقونات تنحمّل من أول ما يدخل الغرفة — كشف الدور ثواني بس، فما نبي الصورة تتأخر */
export function preloadMafiaArt() {
  if (artPreloaded || typeof window === "undefined") return;
  artPreloaded = true;
  for (const role of Object.keys(MAFIA_ROLES) as MafiaRole[]) {
    for (const src of [mafiaCardSrc(role), mafiaIconSrc(role)]) {
      const img = new Image();
      img.src = src;
    }
  }
}

/** شرارات تطلع حول البطاقة بعد ما تنقلب — قيم ثابتة عشان الرسم ما يتغير مع كل تحديث */
const EMBERS = [
  { left: -4, dx: -14, delay: 1.1, dur: 2.2 },
  { left: 8, dx: 10, delay: 1.6, dur: 2.6 },
  { left: 22, dx: -8, delay: 1.3, dur: 2.0 },
  { left: 38, dx: 12, delay: 1.9, dur: 2.4 },
  { left: 55, dx: -10, delay: 1.2, dur: 2.3 },
  { left: 70, dx: 8, delay: 1.7, dur: 2.1 },
  { left: 86, dx: -12, delay: 1.4, dur: 2.5 },
  { left: 100, dx: 14, delay: 2.0, dur: 2.2 },
];

/** ظهر البطاقة — يطلع أول شي وبعدين تنقلب على الدور */
function CardBack() {
  return (
    <div aria-hidden className="mfx-card-face mfx-card-back">
      <span className="absolute top-[4%] right-[7%] text-xl text-[#e9dcc3]/80">{"\u2660\uFE0E"}</span>
      <span className="absolute top-[4%] left-[7%] text-xl text-red-500/80">{"\u2665\uFE0E"}</span>
      <span className="absolute bottom-[4%] right-[7%] text-xl text-red-500/80">{"\u2666\uFE0E"}</span>
      <span className="absolute bottom-[4%] left-[7%] text-xl text-[#e9dcc3]/80">{"\u2663\uFE0E"}</span>
      <div className="w-[46%] aspect-square rounded-full border-[3px] border-[#e9dcc3] flex items-center justify-center bg-black/50 shadow-[0_0_0_6px_rgba(0,0,0,0.6),0_0_0_8px_rgba(185,28,28,0.9),0_0_40px_rgba(220,38,38,0.5)]">
        <VenetianMask className="w-[55%] h-[55%] text-[#e9dcc3]" strokeWidth={1.6} />
      </div>
      <p className="mt-[8%] text-4xl font-black text-[#e9dcc3] [text-shadow:0_0_18px_rgba(220,38,38,0.9),0_3px_0_#7f1d1d]">
        المافيا
      </p>
      <p className="mt-1 text-xs font-black tracking-[0.5em] text-red-500/90" dir="ltr">
        MAFIA
      </p>
    </div>
  );
}

/**
 * بطاقة مقفولة (ظهرها بس) — بعد ما يضغط اللاعب "شفت دوري": الدور ما يظل ظاهر على الشاشة،
 * ويشوفه وقت ما يبي من زر "دوري".
 */
export function ClosedCard({ small = false }: { small?: boolean }) {
  return (
    <div className={`mfx-card mfx-card-static ${small ? "mfx-card-sm" : ""}`}>
      <div className="mfx-card-inner">
        <CardBack />
      </div>
    </div>
  );
}

/**
 * بطاقة الدور بالصورة.
 * flip: كشف الدور — يطلع ظهر البطاقة وتنقلب بحركة، وبعدها لمعة وتوهج بلون الدور.
 * بدونه (زر "دوري"): البطاقة تطلع على طول.
 */
export function RoleCard({
  role,
  teammates = [],
  flip = false,
  small = false,
}: {
  role: MafiaRole;
  /** المافيا: أسماء زملائه — تطلع تحت البطاقة عشان ما تفوته */
  teammates?: string[];
  flip?: boolean;
  /** زر "دوري": بطاقة أصغر */
  small?: boolean;
}) {
  const def = MAFIA_ROLES[role];
  const isMafia = def.team === "mafia";
  const isJoker = def.team === "joker";
  return (
    <div
      className={`flex flex-col items-center w-full ${small ? "gap-3 max-w-xs" : "gap-4"}`}
      style={{ "--glow": def.glow } as React.CSSProperties}
    >
      <div className={`mfx-card ${flip ? "mfx-card-flip" : "mfx-card-static"} ${small ? "mfx-card-sm" : ""}`}>
        <div aria-hidden className="mfx-card-glow" />
        {flip &&
          EMBERS.map((e, i) => (
            <span
              key={i}
              aria-hidden
              className="mfx-ember"
              style={
                {
                  left: `${e.left}%`,
                  "--dx": `${e.dx}px`,
                  animationDelay: `${e.delay}s`,
                  animationDuration: `${e.dur}s`,
                } as React.CSSProperties
              }
            />
          ))}
        <div className="mfx-card-inner">
          {flip && <CardBack />}
          <div className="mfx-card-face mfx-card-front">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mafiaCardSrc(role)} alt={def.label} draggable={false} className="w-full h-full select-none" />
            <span aria-hidden className="mfx-card-shine" />
          </div>
        </div>
      </div>

      <div className={`flex flex-col items-center gap-3 text-center w-full max-w-sm ${flip ? "mfx-card-after" : ""}`}>
        <span
          className={`px-4 py-1 rounded-full text-[13px] font-black border ${
            isMafia
              ? "bg-rose-950/80 border-rose-700/70 text-rose-200"
              : isJoker
                ? "bg-fuchsia-950/80 border-fuchsia-600/70 text-fuchsia-200"
                : "bg-ludn-gold/10 border-ludn-gold/35 text-ludn-gold-text"
          }`}
        >
          {isMafia ? "فريق المافيا" : isJoker ? "لحالك" : "فريق المدينة"}
        </span>
        {teammates.length > 0 && (
          <div className="w-full p-3 rounded-2xl bg-rose-950/60 border border-rose-800/70">
            <p className="font-black text-[13px] mb-2 flex items-center justify-center gap-1.5 text-rose-200">
              <Users size={16} /> عصابتك
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {teammates.map((n) => (
                <span key={n} className="px-3 py-1.5 rounded-xl bg-ludn-fg text-rose-800 font-black text-[15px]">
                  {n}
                </span>
              ))}
            </div>
          </div>
        )}
        {/* وصف الدور: أول سطرين من شرحه بالتعليمات (lib/guides/mafia.ts) */}
        <div className={`grid gap-1 font-bold text-ludn-muted leading-relaxed ${small ? "text-xs" : "text-[13px]"}`}>
          {mafiaRoleCardLines(role).map((line, i) => (
            <p key={i}>
              <GuideText text={line} />
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}

/** زر "دوري" — اضغط مطوّل عشان تشوف دورك، وأول ما ترفع إصبعك يختفي */
export function RolePeek({ role, teammates = [] }: { role: MafiaRole | null; teammates?: string[] }) {
  const [show, setShow] = useState(false);
  if (!role) return null;
  return (
    <>
      <button
        type="button"
        onPointerDown={() => setShow(true)}
        onPointerUp={() => setShow(false)}
        onPointerLeave={() => setShow(false)}
        onContextMenu={(e) => e.preventDefault()}
        className={`${BAR_BTN} touch-none`}
      >
        <Eye size={17} /> دوري
      </button>
      {/* على body مباشرة: بنص الشاشة فوق كل شي، وصغيرة عشان اللي جنبك ما يشوفها (dark: اللعبة ليلية دايماً) */}
      {show &&
        createPortal(
          <div
            dir="rtl"
            className="dark fixed inset-0 z-[3000] flex items-center justify-center p-6 bg-ludn-bg/95 text-ludn-fg pointer-events-none animate-in fade-in duration-150"
          >
            <RoleCard small role={role} teammates={teammates} />
          </div>,
          document.body
        )}
    </>
  );
}

/** عدد الأصوات داخل الزر نفسه — ما ينقص حتى على الشاشات الصغيرة */
export function VoteCount({ count }: { count: number }) {
  return (
    <span
      key={count}
      className="shrink-0 min-w-9 h-8 px-2 rounded-xl bg-ludn-gold text-ludn-gold-ink text-[15px] font-black flex items-center justify-center gap-0.5 shadow-md animate-in zoom-in-50"
      aria-label={`${count} أصوات`}
    >
      ✓ {count}
    </span>
  );
}

/** أسماء المصوّتين تحت الاسم — التصويت مكشوف عشان الكل يحلل */
export function VoterNames({ names, className = "" }: { names: string[]; className?: string }) {
  return (
    <span className={`flex flex-wrap gap-1 justify-start ${className}`}>
      {names.map((n) => (
        <span
          key={n}
          className="px-1.5 py-0.5 rounded-md bg-black/30 text-[11px] font-bold leading-tight animate-in fade-in zoom-in-95"
        >
          {n}
        </span>
      ))}
    </span>
  );
}

export interface PickerOption {
  id: string;
  name: string;
}

/**
 * قائمة اللاعبين للاختيار — تُستخدم في أدوار الليل وفي التصويت.
 * أكثر من 8 أسماء: 3 أعمدة بخط أصغر، عشان القائمة تبان كاملة على الجوال بدون سكرول
 */
export function PlayerPicker({
  options,
  selectedId,
  disabled,
  onPick,
  badge,
  voters,
  accent = "red",
  tint,
}: {
  options: PickerOption[];
  selectedId: string | null;
  disabled?: boolean;
  onPick: (id: string) => void;
  /** رقم صغير جنب الاسم (عدد الأصوات) */
  badge?: (id: string) => number | undefined;
  /** أسماء اللي صوّتوا على هذا اللاعب — تطلع تحت اسمه */
  voters?: (id: string) => string[];
  accent?: "red" | "emerald" | "sky" | "purple" | "amber" | "orange";
  /** الأزرار كلها بلون (مو بس المختار) — قائمة القتل لما ينتقل القرار، عشان تبان غير قائمة التمويه */
  tint?: "red";
}) {
  const selectedStyle: Record<string, string> = {
    red: "bg-red-600 border-red-800",
    emerald: "bg-emerald-600 border-emerald-800",
    sky: "bg-sky-600 border-sky-800",
    purple: "bg-purple-600 border-purple-800",
    amber: "bg-amber-600 border-amber-800",
    orange: "bg-orange-600 border-orange-800",
  };
  const dense = options.length > 8;
  return (
    <div className={`grid gap-2 ${dense ? "grid-cols-3" : "grid-cols-2"}`}>
      {options.map((o) => {
        const selected = o.id === selectedId;
        const count = badge?.(o.id);
        const names = voters?.(o.id) ?? [];
        return (
          <button
            key={o.id}
            type="button"
            disabled={disabled}
            onClick={() => onPick(o.id)}
            aria-pressed={selected}
            className={`min-h-[46px] flex flex-col items-stretch justify-center gap-1 py-2 rounded-[14px] font-black border border-b-[3px] transition-all ${
              dense ? "px-2 text-[13.5px]" : "px-3 text-[15px]"
            } ${
              selected
                ? `${selectedStyle[accent]} text-white scale-[1.03]`
                : tint === "red"
                  ? "bg-red-950/70 border-red-500/70 border-b-red-900 text-ludn-fg"
                  : "bg-ludn-surface-2 border-ludn-line border-b-black/40 text-ludn-fg hover:border-white/20"
            } disabled:cursor-not-allowed ${disabled && !selected ? "opacity-45" : ""}`}
          >
            {/* الاسم بسطر كامل عشان ما ينكسر، والعدد والمصوّتين تحته */}
            <span className="w-full break-words leading-tight text-right">{o.name}</span>
            {((count ?? 0) > 0 || names.length > 0) && (
              <span className="flex flex-wrap items-center gap-1">
                {count !== undefined && count > 0 && <VoteCount count={count} />}
                {names.length > 0 && <VoterNames names={names} />}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** اسم وقت النقاش: 0 = مفتوح */
export function discussionLabel(secs: number): string {
  if (secs === 0) return "مفتوح";
  return secs === 120 ? "دقيقتين" : `${secs / 60} دقائق`;
}

/** اختيار وقت النقاش: 2 / 3 / 5 دقائق / مفتوح */
export function DiscussionTimePicker({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (seconds: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-ludn-surface-2" role="radiogroup" aria-label="وقت النقاش">
      {MAFIA_CONFIG.DISCUSSION_OPTIONS.map((secs) => {
        const on = secs === value;
        return (
          <button
            key={secs}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(secs)}
            className={`min-h-10 px-1 rounded-xl font-black text-[13px] transition-colors disabled:opacity-50 ${
              on ? "bg-ludn-gold text-ludn-gold-ink" : "text-ludn-muted hover:text-ludn-fg"
            }`}
          >
            {discussionLabel(secs)}
          </button>
        );
      })}
    </div>
  );
}
