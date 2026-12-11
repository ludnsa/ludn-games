"use client";

import React, { useState } from "react";
import Link from "next/link";
import { RotateCcw, Loader2, Home, DoorOpen, Moon, VenetianMask, Ghost, Crosshair } from "lucide-react";
import { MAFIA_ROLES } from "@/constants/mafia";
import { isJokerWin } from "@/lib/game/mafia-engine";
import type { MafiaGameCtx } from "@/hooks/games/mafia/useMafiaGame";
import { AnnouncementIcon, AnnouncementText, Panel, RoleIcon } from "./MafiaParts";
import { WinHero } from "./MafiaWinFx";
import MafiaHomeButton from "./MafiaHomeButton";
import { BTN_DANGER, BTN_GOLD, BTN_SOFT, NOTE } from "./mafiaUi";

export default function MafiaGameOver({ ctx }: { ctx: MafiaGameCtx }) {
  const { room, players, me, isHost, host, busy } = ctx;
  const [confirmNew, setConfirmNew] = useState(false);
  if (!room) return null;
  // الجوكر طلع بالتصويت: فاز لحاله والكل خسر (قبل 0024 الفائز ينكتب فاضي ومعه إعلان joker_win)
  const jokerWon = isJokerWin(room);
  const jokerName = jokerWon ? ctx.nameOf(room.announcements.find((a) => a.kind === "joker_win")?.targetId) : "";
  const mafiaWon = !jokerWon && room.winner === "mafia";
  const stopped = !jokerWon && room.winner === null;
  const roleOf = new Map((room.final_roles ?? []).map((r) => [r.playerId, r]));
  // بطاقات الفريق الفايز بشاشة النهاية: الأحياء أول، بحد أقصى 5 (فوز المافيا ومعهم العميل)
  const winTeam = jokerWon ? null : mafiaWon ? "mafia" : "town";
  const winCards = winTeam
    ? players
        .filter((p) => {
          const r = roleOf.get(p.id);
          return r && MAFIA_ROLES[r.role].team === winTeam;
        })
        .sort((a, b) => Number(b.is_alive) - Number(a.is_alive))
        .slice(0, 5)
        .map((p) => ({ name: p.display_name, role: roleOf.get(p.id)!.role }))
    : [];
  // إعلانات النهاية تحت البطاقة (ليلة الحسم أو الطلقة) — إعلان الجوكر نفسه هو البطاقة فوق
  const endNotes = (room.announcements ?? []).filter((a) => a.kind !== "joker_win");
  // الانفجار أو الطلقة اللي حسمت اللعبة (نفس المعلومة) ينشال أول: اللوحة متخفية (مكانها محجوز) وبعدها تنركّب بحركتها
  const endWait = ctx.phaseLive && !ctx.fxTextShown("end");

  return (
    <div className="flex flex-col gap-3">
      {stopped ? (
        // المنشئ أنهى اللعبة: مثل قبل
        <div className="relative overflow-hidden rounded-[22px] p-5 text-center shadow-2xl animate-in zoom-in-50 duration-500 bg-gradient-to-br from-ludn-surface-2 to-ludn-surface border border-ludn-line">
          <div className="relative flex justify-center mb-2">
            {/* أيقونة المافيا علامة اللعبة */}
            <RoleIcon role="mafia" className="w-24 h-24 drop-shadow-[0_0_24px_rgba(0,0,0,0.6)]" />
          </div>
          <h2 className="relative font-display text-[38px] leading-tight mb-0.5">انتهت اللعبة</h2>
          <p className="relative text-[15px] font-bold opacity-90">المنشئ أنهى الجولة… شوفوا مين كان مين</p>
        </div>
      ) : (
        <WinHero
          kind={jokerWon ? "joker" : mafiaWon ? "mafia" : "town"}
          title={jokerWon ? "🃏 الجوكر ضحك عليكم!" : mafiaWon ? "المافيا فازوا!" : "المواطنين فازوا!"}
          sub={
            jokerWon
              ? `طلّعتوا ${jokerName || "الجوكر"} بالتصويت… وكان الجوكر! فاز لحاله والكل خسر`
              : mafiaWon
                ? "خلصوا على المدينة وما أحد كشفهم"
                : "طلّعوا كل المافيا والمدينة بأمان"
          }
          cards={winCards}
          live={ctx.livePhaseSeq === room.phase_seq}
          introMs={ctx.endIntroMs}
        />
      )}

      {/* اللعبة انحسمت بالليل (مين مات في ليلة الحسم)، أو بطلقة القناص */}
      {endNotes.length > 0 && (
        <div key={endWait ? "w" : "s"} className={endWait ? "invisible" : ""}>
        <Panel className="border-rose-500/40">
          <h3 className="text-[15px] font-black mb-2 flex items-center gap-2">
            {endNotes.every((a) => a.kind === "snipe" || a.kind === "snipe_shield") ? (
              <>
                <Crosshair size={18} className="text-ludn-gold-text" /> الطلقة اللي حسمت اللعبة
              </>
            ) : (
              <>
                <Moon size={18} className="text-ludn-gold-text" /> ليلة الحسم
              </>
            )}
          </h3>
          <ul className="flex flex-col gap-1.5">
            {endNotes.map((a, i) => (
              <li key={i} className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-rose-950/50 border border-rose-500/25 text-[15px] font-black">
                <AnnouncementIcon kind={a.kind} className="w-9 h-9" />
                <span className="flex-1 min-w-0 break-words leading-snug">
                  <AnnouncementText a={a} />
                </span>
              </li>
            ))}
          </ul>
        </Panel>
        </div>
      )}

      <Panel>
        <h3 className="text-[15px] font-black mb-2 flex items-center gap-2">
          <VenetianMask size={18} className="text-ludn-gold-text" /> كشف كل الأدوار
        </h3>
        {/* عمودين بأيقونات أصغر — القائمة تنقص للنص تقريباً على الجوال */}
        <ul className="grid grid-cols-2 gap-1.5">
          {players.map((p) => {
            const r = roleOf.get(p.id);
            if (!r) return null;
            const def = MAFIA_ROLES[r.role];
            const changed = r.originalRole !== r.role;
            return (
              <li
                key={p.id}
                className={`rounded-2xl bg-ludn-surface-2 border flex items-center gap-2 p-2 ${p.id === me?.id ? "border-ludn-gold/60" : "border-ludn-line"} ${
                  p.is_alive ? "" : "opacity-60"
                }`}
              >
                <RoleIcon role={r.role} className="w-9 h-9" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-black break-words leading-tight">
                    {p.display_name}
                    {!p.is_alive && <Ghost size={13} className="inline -mt-1 ms-1 text-ludn-muted" />}
                  </span>
                  <span
                    className={`block text-xs font-bold ${def.team === "mafia" ? "text-rose-400" : def.team === "joker" ? "text-fuchsia-300" : "text-ludn-muted"}`}
                  >
                    {changed ? `${MAFIA_ROLES[r.originalRole].label} ← ` : ""}
                    {def.label}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </Panel>

      {isHost ? (
        <button
          type="button"
          onClick={() => host.playAgain()}
          disabled={busy}
          className={BTN_GOLD}
        >
          {busy ? <Loader2 className="animate-spin" size={20} /> : <RotateCcw size={20} />}
          جولة جديدة بنفس اللاعبين
        </button>
      ) : null}

      {isHost && (
        <button
          type="button"
          onClick={() => (confirmNew ? host.newRoom() : setConfirmNew(true))}
          disabled={busy}
          className={confirmNew ? `${BTN_DANGER} animate-pulse` : `${BTN_SOFT} w-full`}
        >
          <DoorOpen size={18} />
          {confirmNew ? "متأكد؟ الكل بيطلع ويدخلون بكود جديد" : "غرفة جديدة بكود جديد"}
        </button>
      )}

      {isHost ? null : (
        <p className={`${NOTE} text-[13px]`}>بانتظار المنشئ يبدأ جولة جديدة...</p>
      )}

      {isHost ? (
        <MafiaHomeButton
          ctx={ctx}
          className={`${BTN_SOFT} w-full`}
        >
          <Home size={18} /> الصفحة الرئيسية
        </MafiaHomeButton>
      ) : (
        <Link
          href="/"
          className={`${BTN_SOFT} w-full`}
        >
          <Home size={18} /> الصفحة الرئيسية
        </Link>
      )}
    </div>
  );
}
