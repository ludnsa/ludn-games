"use client";

import React, { useEffect, useState } from "react";
import {
  Loader2,
  LogOut,
  AlertCircle,
  X,
  Crown,
  Users,
  VenetianMask,
  Moon,
  Sunrise,
  MessagesSquare,
  Vote,
  Gavel,
  Flag,
  DoorClosed,
  Ghost,
  Lock,
  ChevronDown,
  FlaskConical,
  Check,
  Eye,
  type LucideIcon,
} from "lucide-react";
import { MAFIA_CONFIG, MAFIA_GAME } from "@/constants/mafia";
import type { MafiaGameCtx } from "@/hooks/games/mafia/useMafiaGame";
import type { MafiaPhase } from "@/types";
import {
  ClosedCard,
  Panel,
  preloadMafiaArt,
  RoleCard,
  RoleIcon,
  RolePeek,
  SoundToggle,
  TimerBadge,
  WeakNetLine,
} from "./MafiaParts";
import MafiaLobby from "./MafiaLobby";
import { MafiaNightAct, MafiaNightDone, NightWaiting } from "./MafiaNight";
import {
  MafiaDiscussion,
  MafiaMorning,
  MafiaVoteResult,
  MafiaVoting,
} from "./MafiaDay";
import MafiaGameOver from "./MafiaGameOver";
import RevealWaiting from "./RevealWaiting";
import MafiaHostMenu, { MafiaHostHush, MafiaHostSkip } from "./MafiaHostMenu";
import { cueMafia, type MafiaFxData, type MafiaFxKind } from "@/lib/game/mafia-fx";
import { BAR_BTN, BTN_GOLD, BTN_SOFT, ERROR, H_CARD, LABEL, NOTE } from "./mafiaUi";
import { GuideButton } from "@/components/guides/GuideButton";
import { mafiaRoomRoleIds } from "@/lib/guides/mafia";
import { unlockMafiaAudio, type MafiaSound } from "@/lib/game/mafia-sounds";

const NIGHT_PHASES: MafiaPhase[] = ["night_act", "night_done"];

function phaseLabel(phase: MafiaPhase, night: number): string {
  switch (phase) {
    case "lobby":
      return "غرفة الانتظار";
    case "reveal":
      return "كشف الأدوار";
    case "night_act":
    case "night_done":
      return `الليلة ${night}`;
    case "morning":
      return "الصباح";
    case "discussion":
      return "النقاش";
    case "voting":
      return "التصويت";
    case "vote_result":
      return "نتيجة التصويت";
    case "ended":
      return "انتهت اللعبة";
    case "closed":
      return "الغرفة انقفلت";
  }
}

const PHASE_ICON: Record<MafiaPhase, LucideIcon> = {
  lobby: Users,
  reveal: VenetianMask,
  night_act: Moon,
  night_done: Moon,
  morning: Sunrise,
  discussion: MessagesSquare,
  voting: Vote,
  vote_result: Gavel,
  ended: Flag,
  closed: DoorClosed,
};

/** الشاشة الرئيسية للعبة — نفسها للمنشئ ولكل لاعب */
export default function MafiaScreen({
  ctx,
  onLeave,
}: {
  ctx: MafiaGameCtx;
  onLeave: () => void;
}) {
  const { room, me, view, error, setError, secondsLeft } = ctx;

  useEffect(() => {
    preloadMafiaArt();
  }, []);

  if (!room || !me) {
    return (
      <div className="flex flex-col items-center justify-center gap-4 py-24 text-ludn-muted">
        <Loader2 size={40} className="animate-spin text-ludn-gold" />
        <p className="font-black">جاري الدخول للغرفة...</p>
        <WeakNetLine show={ctx.weakNet} />
      </div>
    );
  }

  const phase = room.phase;
  const isNight = NIGHT_PHASES.includes(phase);
  const isDead = !me.alive && phase !== "lobby" && phase !== "ended" && phase !== "closed";
  // الممنوع: شريطه نفس نص مؤثره بالصباح ("أنت ممنوع من الكلام اليوم!") — متخفي (مكانه محجوز) لين ينشال المؤثر
  const silenceIdx = (phase === "morning" || phase === "discussion") && ctx.phaseLive ? (room.announcements ?? []).findIndex((a) => a.kind === "silence") : -1;
  // الصباح: بعد ما ينشال مؤثر الممنوع. النقاش (المنشئ بدأه ومؤثر الممنوع للحين شغّال): بعد ما ينشال
  const silenceWait =
    silenceIdx >= 0 && (phase === "morning" ? !ctx.fxTextShown(`m${silenceIdx}`) : ctx.morningFxHeld.includes(silenceIdx));
  const showTimer =
    phase !== "discussion" && phase !== "morning" && phase !== "lobby" && phase !== "ended" && phase !== "closed";
  const PhaseIcon = PHASE_ICON[phase];

  return (
    <div className="w-full max-w-lg mx-auto flex flex-col gap-3">
      {/*
        الشريط العلوي — نفس الترتيب بكل المقاسات (جوال، آيباد، لابتوب)، ويظل فوق وقت السكرول:
        سطر 1: اسم اللاعب وجنبه أزرار التحكم
        سطر 2: المرحلة (الليلة كم…) والمؤقت بطرفها لما يكون فيه وقت
      */}
      <header className="sticky top-[env(safe-area-inset-top,0px)] z-20 flex flex-col gap-2 rounded-[20px] bg-ludn-bg/80 backdrop-blur-md border border-ludn-line px-3 py-2.5">
        <div className="flex items-center gap-2">
          {/* اسم اللاعب بس — اسم اللعبة هنا كان يلخبط ("المافيا · فلان" ينقرا كأنه مافيا) */}
          <p className="flex-1 min-w-0 flex items-center gap-1.5 text-[15px] font-black text-ludn-fg">
            {me.isHost && <Crown size={16} className="text-ludn-gold shrink-0" />}
            <span className="truncate">{me.name}</span>
          </p>
          <div className="flex items-center gap-2 shrink-0">
            {phase !== "lobby" && (
              <RolePeek
                // دور قديم (من جولة قبل) ما يطلع: لين توصل حالتي من هاللعبة
                role={ctx.roleReady ? me.role : null}
                teammates={me.role === "mafia" ? (view?.mafiaTeam ?? []).filter((m) => m.id !== me.id).map((m) => m.name) : []}
              />
            )}
            {/* طريقة اللعب: تعرض فئات هاللعبة بس (من إعداد الغرفة) */}
            <GuideButton gameId="mafia" className={BAR_BTN} dark itemIds={mafiaRoomRoleIds(room.settings)} itemsNote="الفئات اللي في هاللعبة" />
            <SoundToggle />
            {me.isHost && <MafiaHostMenu ctx={ctx} />}
            {phase === "lobby" && !me.isHost && (
              <button type="button" onClick={onLeave} aria-label="خروج" className={`${BAR_BTN} text-ludn-muted`}>
                <LogOut size={18} />
              </button>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 pt-2 border-t border-ludn-line">
          <h1 className="flex-1 min-w-0 font-display text-2xl leading-none text-ludn-fg flex items-center gap-2">
            <PhaseIcon size={20} className={`shrink-0 ${isNight ? "text-indigo-300" : "text-ludn-gold-text"}`} />
            <span className="truncate pt-1">{phaseLabel(phase, room.night_number)}</span>
          </h1>
          {/* الليل السريع قبل ما يبدأ مؤقته (ننتظر أصحاب المهام يوصلهم دورهم): بدون عداد */}
          {showTimer && <TimerBadge seconds={ctx.nightArming ? null : secondsLeft} danger={3} reserve={isNight} />}
        </div>
      </header>

      {error && (
        <div className={`${ERROR} animate-in fade-in`}>
          <AlertCircle size={18} className="shrink-0" />
          <span className="flex-1">{error}</span>
          {/* المنشئ خلصت تجربته وما عنده اشتراك: زر للباقات */}
          {error === MAFIA_CONFIG.NO_ACCESS_MESSAGE && (
            <a href="/packages" className="shrink-0 px-3 py-1.5 -my-1 rounded-xl bg-ludn-gold text-ludn-gold-ink font-black">
              الباقات
            </a>
          )}
          <button
            type="button"
            onClick={() => setError("")}
            aria-label="إغلاق"
            className="shrink-0 w-9 h-9 -my-1.5 -me-1 rounded-xl flex items-center justify-center hover:bg-rose-500/20"
          >
            <X size={18} />
          </button>
        </div>
      )}

      {/* مت وأنا فاتح الصفحة: الشريط بعد ما يخلص مؤثر موتي ("أنت مقتول!" — نفس المعلومة) */}
      {isDead && !ctx.deathHeld && (
        <div className="text-center p-3.5 rounded-[22px] bg-ludn-surface/90 border border-dashed border-ludn-line animate-in zoom-in-95">
          <span className="mfx-ghost mb-1 text-ludn-muted">
            <Ghost size={34} />
          </span>
          <p className="font-display text-2xl leading-tight">{MAFIA_CONFIG.DEAD_MESSAGE}</p>
          <p className={`${NOTE} mt-1`}>تقدر تتفرج بس لا تفضح أحد</p>
        </div>
      )}

      {/* المسكت: الممنوع من الكلام يشوف تنبيه، وبالتصويت الكل يتذكر مين الممنوع */}
      {ctx.silencedId && ctx.silencedId === me.id && (
        <div
          key={silenceWait ? "w" : "s"}
          className={`text-center p-3.5 rounded-[22px] bg-sky-950/70 border border-sky-600/70 animate-in zoom-in-95 ${silenceWait ? "invisible" : ""}`}
        >
          <RoleIcon role="silencer" className="w-14 h-14 mx-auto mb-1.5" />
          <p className="font-display text-2xl leading-tight">أنت ممنوع من الكلام اليوم!</p>
          <p className="text-xs font-bold text-sky-200 mt-1">إذا تكلمت ينقتل — بس تقدر تصوّت عادي</p>
        </div>
      )}
      {ctx.silencedId && ctx.silencedId !== me.id && phase === "voting" && (
        <p className="flex items-center justify-center gap-2 text-center text-[13px] font-black text-sky-200 bg-sky-950/50 border border-sky-800/70 rounded-2xl p-2">
          <RoleIcon role="silencer" className="w-8 h-8" /> {ctx.nameOf(ctx.silencedId)} ممنوع من الكلام اليوم
        </p>
      )}

      {/* محتوى المرحلة */}
      {phase === "lobby" && <MafiaLobby ctx={ctx} />}
      {phase === "reveal" && <MafiaReveal ctx={ctx} />}
      {phase === "night_act" && !isDead && <MafiaNightAct ctx={ctx} />}
      {phase === "night_act" && isDead && (
        <>
          <p className="flex items-center justify-center gap-2 font-black text-[15px] text-indigo-300 py-8 animate-pulse">
            <Moon size={22} /> الليل شغال… نام وارتاح
          </p>
          <NightWaiting ctx={ctx} />
        </>
      )}
      {phase === "night_done" && <MafiaNightDone ctx={ctx} />}
      {phase === "morning" && <MafiaMorning ctx={ctx} />}
      {phase === "discussion" && <MafiaDiscussion ctx={ctx} />}
      {phase === "voting" && <MafiaVoting ctx={ctx} />}
      {phase === "vote_result" && <MafiaVoteResult ctx={ctx} />}
      {phase === "ended" && <MafiaGameOver ctx={ctx} />}
      {phase === "closed" && <MafiaClosed newCode={room.settings.movedTo} />}

      {/* المنشئ: تخطي سريع تحت الشاشة لو أحد تأخر */}
      {me.isHost && (phase === "night_act" || phase === "voting") && <MafiaHostSkip ctx={ctx} />}
      {/* المنشئ: الممنوع من الكلام تكلم */}
      {me.isHost && <MafiaHostHush ctx={ctx} />}

      {/* رسائل خاصة (الساحر، وتسريبات العميل للمافيا): للكل بنفس الشكل — شوف PrivateNotes */}
      {phase !== "lobby" && phase !== "night_act" && phase !== "closed" && (
        <PrivateNotes notes={view ? view.notes : null} seq={room.phase_seq} />
      )}

      {ctx.devMode && me.isHost && phase !== "lobby" && (
        <DevRolesPanel ctx={ctx} />
      )}
      {ctx.devMode && me.isHost && <DevFxPanel />}
    </div>
  );
}

/**
 * "رسائل لك بس": زر مقفل يطلع لكل اللاعبين بنفس الشكل بالضبط — حتى اللي ما عنده رسائل — بدون عداد
 * ولا نقطة ولا لون مختلف، عشان وجوده أو شكله ما يكشف المافيا (تسريبات العميل) أو الساحر لأي أحد يطل
 * على الجوال بالنهار. ينفتح بضغطة، واللي ما عنده شي يشوف "ما عندك رسائل".
 * وينقفل لحاله مع كل مرحلة جديدة، عشان ما يظل مفتوح على الشاشة.
 */
function PrivateNotes({ notes, seq }: { notes: string[] | null; seq: number }) {
  // مفتوح بس بالمرحلة اللي انفتح فيها (رقم المرحلة يتغير = ينقفل)
  const [openSeq, setOpenSeq] = useState<number | null>(null);
  const open = openSeq === seq;
  return (
    <section className="w-full rounded-[22px] bg-ludn-surface/90 border border-purple-500/40">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mafia-private-notes"
        onClick={() => setOpenSeq(open ? null : seq)}
        className="w-full flex items-center gap-2 p-4 text-[15px] font-black text-start"
      >
        <Lock size={16} className="shrink-0" />
        <span className="flex-1">رسائل لك بس</span>
        <ChevronDown size={18} className={`shrink-0 text-ludn-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div id="mafia-private-notes" className="px-4 pb-4 -mt-1">
          {notes === null ? (
            <p className={NOTE}>جاري التحميل...</p>
          ) : notes.length === 0 ? (
            <p className={NOTE}>ما عندك رسائل</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {notes.map((n, i) => (
                <li key={i} className="text-[15px] font-bold text-purple-200">
                  {n}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * كشف الأدوار: الدور يطلع بس لو وصل من هالجولة (نفس رقم المرحلة) — مثل شاشات الليل —
 * وإلا "جاري تحميل دورك...". كل لاعب يضغط "شفت دوري"، والكشف يخلص لما الكل يضغط (أو يخلص الوقت).
 * بعد الضغطة البطاقة تنقفل على طول (ما يحتاج يخبي جواله)، ودوره يشوفه من زر "دوري" فوق.
 * الضغطة تنعاد تلقائياً لين يأكدها السيرفر، والسطر تحت يقول له وصلت ولا لسا.
 */
function MafiaReveal({ ctx }: { ctx: MafiaGameCtx }) {
  // قائمة "باقي ما شافوا" بنفس المكان بكل الحالات (تحميل، الدور، البطاقة انقفلت) — عشان لما يضغط
  // "شفت دوري" تختفي كبسولته بحركة على جواله هو بعد، مو تنرسم القائمة من جديد
  return (
    <div className="flex w-full flex-col items-center gap-5">
      <RevealBody ctx={ctx} />
      <RevealWaiting ctx={ctx} />
    </div>
  );
}

function RevealBody({ ctx }: { ctx: MafiaGameCtx }) {
  const { me, view, viewFresh, iSawRole, seenConfirmed } = ctx;
  const role = viewFresh ? (me?.role ?? null) : null;
  if (!me || !role) {
    return (
      <div className="flex flex-col items-center gap-4 pt-16 pb-6">
        <Loader2 size={40} className="animate-spin text-ludn-gold" />
        <p className="font-black text-ludn-muted">جاري تحميل دورك...</p>
        <WeakNetLine show={ctx.weakNet} />
      </div>
    );
  }
  if (iSawRole) {
    return (
      <div className="flex flex-col items-center gap-5">
        <p className="text-center text-[15px] font-black text-ludn-muted">بطاقتك انقفلت</p>
        <ClosedCard />
        {seenConfirmed ? (
          <p className="flex w-full items-center justify-center gap-2 rounded-2xl border border-ludn-green/35 bg-ludn-green/10 px-4 py-3 text-center text-[15px] font-black text-ludn-green animate-in fade-in">
            تم — ننتظر الباقين يشوفون أدوارهم
            <Check size={19} className="shrink-0" />
          </p>
        ) : (
          <p className="text-center text-[15px] font-black text-ludn-gold-text animate-in fade-in">
            <Loader2 size={18} className="inline -mt-1 me-1 animate-spin" />
            جاري إرسال ضغطتك…
          </p>
        )}
        <p className={`${NOTE} text-center`}>تبي تشوف دورك مرة ثانية؟ اضغط مطوّل على «دوري» فوق</p>
      </div>
    );
  }
  const teammates = (view?.mafiaTeam ?? []).filter((m) => m.id !== me.id);
  return (
    <div className="flex w-full flex-col items-center gap-5">
      <p className="text-center text-[15px] font-black text-ludn-muted">غطّ جوالك… هذا دورك</p>
      <RoleCard flip role={role} teammates={role === "mafia" ? teammates.map((m) => m.name) : []} />
      <button type="button" onClick={() => void ctx.seeRole()} className={BTN_GOLD}>
        <Eye size={20} /> شفت دوري
      </button>
    </div>
  );
}

/** وضع التجربة (localhost فقط): المنشئ يشوف كل الأدوار عشان يختبر */
function DevRolesPanel({ ctx }: { ctx: MafiaGameCtx }) {
  return (
    <details className="bg-indigo-950/60 border-2 border-dashed border-indigo-600 rounded-2xl p-3 text-sm">
      <summary className="font-black text-indigo-200 cursor-pointer">
        <FlaskConical size={16} className="inline -mt-0.5" /> الأدوار (وضع التجربة — localhost فقط)
      </summary>
      <ul className="grid grid-cols-2 gap-1.5 mt-3">
        {ctx.players.map((p) => {
          const role = ctx.devRoles[p.id];
          return (
            <li
              key={p.id}
              className={`flex items-center gap-1.5 font-bold ${p.is_alive ? "" : "line-through opacity-50"}`}
            >
              {role && <RoleIcon role={role} className="w-7 h-7" />} {p.display_name}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/** وضع التجربة: كل مؤثر بأسماء ونصوص تجربة (نفس شكل نصوص اللعبة) */
const DEV_CUES: { label: string; sound: MafiaSound | null; fx?: MafiaFxKind; data?: MafiaFxData; silent?: boolean }[] = [
  { label: "اغتيال", sound: "horror", fx: "kill", data: { name: "فهد", text: "حماية فاشلة… المافيا ذبحوا فهد" } },
  { label: "اغتيال العميل", sound: "horror", fx: "kill", data: { name: "فهد", text: "حماية فاشلة… المافيا ذبحوا فهد — تم اغتيال العميل", agentKilled: true } },
  { label: "الضحية", sound: "horror", fx: "victim", data: { name: "فهد", title: "أنت مقتول!", sub: "لا تتكلم" } },
  { label: "حماية", sound: "heal", fx: "saved", data: { name: "عبدالله", text: "حماية صحيحة! محاولة الذبح كانت على عبدالله" } },
  { label: "انحميت", sound: "heal", fx: "escaped", data: { name: "عبدالله" } },
  { label: "جندي", sound: "shield", fx: "soldier", data: { name: "تركي", text: "المافيا حاولوا يذبحون تركي… بس طلع الجندي ودافع عن نفسه ونجا!" } },
  { label: "درعي", sound: "shield", fx: "soldier_me", data: { name: "تركي" } },
  { label: "مسكت", sound: null, fx: "silence", data: { name: "خالد", text: "خالد ممنوع من الكلام اليوم — إذا تكلم ينقتل!" } },
  { label: "انسكتّ", sound: null, fx: "silence_me", data: { name: "خالد" } },
  { label: "تحقيق صحيح", sound: "dramatic", fx: "investigate_hit", data: { text: "تحقيق صحيح! المحقق وصل لواحد من المافيا" } },
  { label: "تحقيق فاشل", sound: "womp", fx: "investigate_miss", data: { text: "تحقيق فاشل… المحقق ما وصل للمافيا الليلة" } },
  { label: "ساحر", sound: "magic", fx: "magic", data: { text: "الساحر اختار فئة" } },
  { label: "صحفي", sound: "camera", fx: "journalist", data: { name: "نورة", role: "citizen", text: "الصحفي كشف: نورة فئته مواطن" } },
  { label: "منتقم", sound: "bomb", fx: "bomb", data: { name: "خالد", fate: "killed", text: "المنتقم فجّر نفسه وأخذ معه خالد!" } },
  { label: "هدف المنتقم", sound: "bomb", fx: "victim_bomb", data: { title: "أنت مقتول!", sub: "لا تتكلم" } },
  { label: "طلع بالتصويت", sound: "horror", fx: "doom", data: { name: "ماجد", text: "ماجد طلع بالتصويت!" } },
  { label: "انطردت", sound: "horror", fx: "victim_doom", data: { name: "ماجد", title: "أنت مقتول!", sub: "لا تتكلم" } },
  { label: "الممنوع انقتل", sound: "horror", fx: "hushed", data: { name: "خالد", icon: "silencer", text: "خالد تكلم وهو ممنوع… وانقتل!" } },
  { label: "قناص", sound: "shot", fx: "snipe", data: { name: "فهد", text: "🎯 سعد القناص أطلق على فهد" } },
  { label: "صادك القناص", sound: "shot", fx: "victim_snipe", data: { name: "فهد", title: "أنت مقتول!", sub: "لا تتكلم" } },
  { label: "شيخ منظم", sound: null, fx: "sheikh_led", data: { name: "سلطان" }, silent: true },
  { label: "شيخ عشوائي", sound: null, fx: "sheikh_open", data: { names: ["فهد", "نورة", "تركي", "ريم", "سلطان", "هند"] }, silent: true },
  { label: "بومة", sound: "owl" },
  { label: "الليل", sound: "night" },
  { label: "الصبح", sound: "rooster" },
];

/** وضع التجربة (localhost فقط): زر لكل صوت وحركة عشان تجربها فوراً */
function DevFxPanel() {
  return (
    <details className="bg-indigo-950/60 border-2 border-dashed border-indigo-600 rounded-2xl p-3 text-sm">
      <summary className="font-black text-indigo-200 cursor-pointer">
        <FlaskConical size={16} className="inline -mt-0.5" /> تجربة الأصوات والحركات (localhost فقط)
      </summary>
      <div className="grid grid-cols-2 gap-2 mt-3">
        {DEV_CUES.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => {
              unlockMafiaAudio();
              cueMafia(c.sound, c.fx, { data: c.data, silent: c.silent });
            }}
            className="py-2.5 px-2 rounded-xl bg-indigo-900/70 hover:bg-indigo-800 font-black"
          >
            {c.label}
          </button>
        ))}
      </div>
    </details>
  );
}

/** الغرفة انقفلت: لو المنشئ سوّى غرفة جديدة نوجّه للكود الجديد، وإلا أي واحد يقدر يسوي غرفته */
function MafiaClosed({ newCode }: { newCode?: string }) {
  return (
    <Panel className="text-center grid gap-3 justify-items-center">
      <DoorClosed size={52} className="text-ludn-muted" strokeWidth={1.6} />
      <h2 className={H_CARD}>{newCode ? "المنشئ سوّى غرفة جديدة" : "المنشئ قفل الغرفة"}</h2>
      {newCode ? (
        <>
          <p className={LABEL}>الكود الجديد</p>
          <p className="font-display text-[44px] leading-none tracking-[0.22em] text-ludn-gold-text" dir="ltr">
            {newCode}
          </p>
          <a href={`${MAFIA_GAME.joinPath}?room=${newCode}`} className={BTN_GOLD}>
            ادخل الغرفة الجديدة
          </a>
        </>
      ) : (
        <>
          <p className={`${LABEL} leading-relaxed`}>
            تبون تكملون؟ واحد منكم يسجّل دخول ويسوي غرفة جديدة، ويرسل الكود للباقين
          </p>
          <a href={MAFIA_GAME.path} className={BTN_GOLD}>
            سوّ غرفة جديدة
          </a>
          <a href={MAFIA_GAME.joinPath} className={`${BTN_SOFT} w-full`}>
            ادخل غرفة بكود
          </a>
        </>
      )}
    </Panel>
  );
}
