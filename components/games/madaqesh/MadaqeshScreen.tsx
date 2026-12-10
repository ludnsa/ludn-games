/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useState } from "react";
import { createPortal } from "react-dom";
import {
  Loader2,
  AlertCircle,
  X,
  Crown,
  Copy,
  Check,
  QrCode,
  ChevronDown,
  Shuffle,
  Play,
  Bot,
  Settings2,
  Undo2,
  Square,
  RotateCcw,
  Home,
  DoorClosed,
  History,
  LogOut,
  UserX,
  Pencil,
  Eye,
  DoorOpen,
  SkipForward,
  CheckCheck,
  ListOrdered,
  UserPlus,
} from "lucide-react";
import {
  MADAQESH_CONFIG,
  MADAQESH_GAME,
  MADAQESH_ORDINALS,
  formatMoney,
  madaqeshBankruptLabel,
} from "@/constants/madaqesh";
import type { MadaqeshGameCtx } from "@/hooks/games/madaqesh/useMadaqeshGame";
import { writeMadaqeshSession } from "@/lib/game/madaqesh-session";
import { clampPlayerName } from "@/lib/player-name";
import type { MadaqeshPhase } from "@/types/madaqesh";
import { currentBidderId } from "@/lib/game/madaqesh-engine";
import { BalanceBoard, btn, Delta, Money, MoneyInput, Panel } from "./MadaqeshParts";
import {
  MQ_BACKDROP,
  MQ_GOLD,
  MQ_GOLD_GLOW,
  MQ_ICON,
  MQ_ICON_BTN,
  MQ_INPUT,
  MQ_MODAL,
  MQ_MUTED,
  MQ_SELECTED,
  MQ_SMALL_BTN,
  MQ_TILE,
  MQ_WELL,
} from "./madaqeshUi";
import MadaqeshSettingsForm from "./MadaqeshSettingsForm";
import { GuideButton } from "@/components/guides/GuideButton";
import { MadaqeshBidding, MadaqeshDeciding, MadaqeshResponding, MadaqeshResult, MadaqeshShowdown, roundHeadline } from "./MadaqeshRound";

function phaseLabel(phase: MadaqeshPhase, round: number): string {
  switch (phase) {
    case "lobby":
      return "غرفة الانتظار";
    case "bidding":
      return `الجولة ${round} — السوم`;
    case "deciding":
      return `الجولة ${round} — القرار`;
    case "responding":
      return `الجولة ${round} — الردود`;
    case "showdown":
      return `الجولة ${round} — المداقشة`;
    case "result":
      return `الجولة ${round} — النتيجة`;
    case "ended":
      return "انتهت اللعبة";
    case "closed":
      return "الغرفة انقفلت";
  }
}

export default function MadaqeshScreen({ ctx, onLeave }: { ctx: MadaqeshGameCtx; onLeave: () => void }) {
  const { room, me, error, setError } = ctx;

  if (!room || !me) {
    return (
      <div className={`flex flex-col items-center justify-center gap-4 py-24 ${MQ_MUTED}`}>
        <Loader2 size={40} className={`animate-spin ${MQ_GOLD}`} />
        <p className="font-black">جاري الدخول للغرفة...</p>
      </div>
    );
  }

  const phase = room.phase;
  const inGame = phase !== "lobby" && phase !== "closed";

  return (
    <div className="w-full max-w-lg mx-auto flex flex-col gap-4">
      <header className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <p className={`text-xs font-bold ${MQ_MUTED} break-words flex items-center gap-1.5`}>
            <img src={MQ_ICON} alt="" className="w-5 h-5 shrink-0 rounded-full" />
            {MADAQESH_GAME.title} · {me.display_name}
            {ctx.isHost ? " 👑" : ""}
          </p>
          <h1 className="text-xl font-black leading-tight break-words [text-shadow:0_2px_10px_rgba(0,0,0,0.6)]">{phaseLabel(phase, room.round_number)}</h1>
        </div>
        {/* طريقة اللعب (وفيها ترتيب القوى) — يشوفها الكل */}
        {phase !== "closed" && <GuideButton gameId="madaqesh" dark className={`h-11 px-3 rounded-2xl text-sm text-slate-100 ${MQ_SMALL_BTN}`} />}
        {inGame && <HistoryButton ctx={ctx} />}
        {ctx.isHost && phase !== "closed" && <HostMenu ctx={ctx} />}
        {phase === "lobby" && !ctx.isHost && (
          <button
            type="button"
            onClick={onLeave}
            aria-label="خروج"
            className={`${MQ_ICON_BTN} !text-slate-300`}
          >
            <LogOut size={20} />
          </button>
        )}
      </header>

      {error && (
        <div className="flex items-center gap-2 text-sm font-bold text-red-100 bg-[#b3202a]/30 backdrop-blur-sm border border-[#b3202a]/70 rounded-xl p-3 animate-in fade-in">
          <AlertCircle size={18} className="shrink-0" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError("")} aria-label="إغلاق" className="shrink-0 w-10 h-10 -my-2 -me-2 rounded-xl flex items-center justify-center">
            <X size={20} />
          </button>
        </div>
      )}

      {me.is_out && inGame && phase !== "ended" && (
        <p className={`text-center p-3 rounded-2xl ${MQ_WELL} !border-2 !border-dashed !border-white/20 font-black`}>
          ☠️ طلعت من اللعبة — تقدر تتفرج
        </p>
      )}

      {/* دخل (أو رجع للعب) والجولة شغالة: ترتيبها ثابت، فيلعب من الجولة الجاية */}
      {!me.is_out && inGame && phase !== "ended" && phase !== "result" && room.round && !room.round.order.includes(me.id) && (
        <p className={`text-center p-3 rounded-2xl ${MQ_WELL} !border-2 !border-dashed !border-[#d6a531]/50 font-black`}>
          ⏳ هالجولة بدأت بدونك — تلعب من الجولة الجاية
        </p>
      )}

      {phase === "lobby" && <MadaqeshLobby ctx={ctx} />}
      {phase === "bidding" && <MadaqeshBidding key={room.round_number} ctx={ctx} />}
      {phase === "deciding" && <MadaqeshDeciding key={room.round_number} ctx={ctx} />}
      {phase === "responding" && <MadaqeshResponding ctx={ctx} />}
      {phase === "showdown" && <MadaqeshShowdown key={room.round_number} ctx={ctx} />}
      {phase === "result" && <MadaqeshResult ctx={ctx} />}
      {phase === "ended" && <MadaqeshGameOver ctx={ctx} />}
      {phase === "closed" && <MadaqeshClosed newCode={room.settings.movedTo} />}

      {inGame && phase !== "ended" && <BalanceBoard ctx={ctx} />}
    </div>
  );
}

// ---------------------------------------------------------------------
// غرفة الانتظار
// ---------------------------------------------------------------------

function MadaqeshLobby({ ctx }: { ctx: MadaqeshGameCtx }) {
  const { room, players, isHost, me, host, busy, devMode } = ctx;
  const [copied, setCopied] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [editing, setEditing] = useState(false);
  const [kickArmed, setKickArmed] = useState<string | null>(null);
  // المنشئ يعدّل اسم لاعب: رقم اللاعب والاسم اللي يكتبه
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  // قائمة الترتيب المفتوحة (لاعب واحد بكل مرة)
  const [orderOpen, setOrderOpen] = useState<string | null>(null);
  if (!room) return null;
  const joinUrl = typeof window !== "undefined" ? `${window.location.origin}${MADAQESH_GAME.joinPath}?room=${room.room_code}` : "";
  const s = room.settings;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setShowQR(true);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Panel className="text-center">
        <p className={`font-bold ${MQ_MUTED} text-sm mb-1`}>رمز الغرفة</p>
        <p className={`text-5xl font-black tracking-[0.3em] ${MQ_GOLD_GLOW} mb-4`} dir="ltr">
          {room.room_code}
        </p>
        <div className="flex gap-2 justify-center">
          <button type="button" onClick={copyLink} className={`flex-1 max-w-44 py-3 rounded-2xl ${MQ_SMALL_BTN} font-black flex items-center justify-center gap-2`}>
            {copied ? <Check size={18} className="text-emerald-400" /> : <Copy size={18} />}
            {copied ? "تم النسخ" : "نسخ الرابط"}
          </button>
          <button type="button" onClick={() => setShowQR((v) => !v)} className={`flex-1 max-w-44 py-3 rounded-2xl ${MQ_SMALL_BTN} font-black flex items-center justify-center gap-2`}>
            <QrCode size={18} /> باركود
          </button>
        </div>
        {showQR && (
          <div className="bg-white p-3 rounded-2xl mx-auto w-fit mt-4 animate-in zoom-in-95">
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(joinUrl)}`}
              alt={`باركود الانضمام لغرفة ${room.room_code}`}
              className="w-52 h-52"
            />
          </div>
        )}
      </Panel>

      <Panel>
        <div className="flex items-center justify-between gap-2 mb-1">
          <h2 className="text-xl font-black">👥 ترتيب اللعب</h2>
          {isHost && players.length > 1 && (
            <button type="button" onClick={() => host.shuffle()} disabled={busy} className={`px-3 py-2 rounded-xl ${MQ_SMALL_BTN} font-black text-sm flex items-center gap-1.5`}>
              <Shuffle size={16} /> سحب عشوائي
            </button>
          )}
        </div>
        <p className={`text-xs font-bold ${MQ_MUTED} mb-3`}>
          الجولة الأولى تبدأ من الأول، وكل جولة يبدأ اللي بعده
          {isHost && players.length > 1 && " — اضغط على الاسم عشان تحدد ترتيبه"}
        </p>
        <ol className="flex flex-col gap-2">
          {players.map((p, i) =>
            renaming?.id === p.id ? (
              <li key={p.id} className="py-2 px-3 rounded-2xl bg-[#d6a531]/15 border-2 border-[#d6a531]/70">
                <form
                  className="flex gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const name = renaming.name.trim();
                    if (name === p.display_name) return setRenaming(null);
                    const res = await host.rename(p.id, name);
                    if (res?.success) setRenaming(null);
                  }}
                >
                  <input
                    autoFocus
                    value={renaming.name}
                    onChange={(e) => setRenaming({ id: p.id, name: clampPlayerName(e.target.value) })}
                    aria-label={`اسم ${p.display_name} الجديد`}
                    className={`flex-1 min-w-0 px-3 py-2 ${MQ_INPUT} rounded-xl font-black`}
                  />
                  <button
                    type="submit"
                    disabled={busy || renaming.name.trim().length < 2}
                    className="px-4 rounded-xl bg-[#d6a531] text-[#1a1204] font-black disabled:opacity-40"
                  >
                    حفظ
                  </button>
                  <button type="button" onClick={() => setRenaming(null)} className={`px-3 rounded-xl ${MQ_SMALL_BTN} font-black`}>
                    إلغاء
                  </button>
                </form>
              </li>
            ) : (
              <li
                key={p.id}
                className={`relative flex items-center gap-2 py-2 px-3 rounded-2xl font-black animate-in zoom-in-95 ${
                  p.id === me?.id ? "bg-[#d6a531]/15 border-2 border-[#d6a531]/70" : MQ_TILE
                }`}
              >
                {isHost && players.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setOrderOpen(p.id)}
                    aria-haspopup="dialog"
                    aria-expanded={orderOpen === p.id}
                    aria-label={`ترتيب ${p.display_name}: ${MADAQESH_ORDINALS[i] ?? i + 1}`}
                    className="flex-1 min-w-0 flex items-center gap-2 text-start -my-1 py-1 rounded-xl"
                  >
                    <OrderBadge index={i} />
                    {p.id === room.host_player_id && <Crown size={16} className={`${MQ_GOLD} shrink-0`} />}
                    <span className="flex-1 min-w-0 break-words leading-tight">{p.display_name}</span>
                    <ChevronDown size={18} className="shrink-0 text-slate-300" />
                  </button>
                ) : (
                  <>
                    <OrderBadge index={i} />
                    {p.id === room.host_player_id && <Crown size={16} className={`${MQ_GOLD} shrink-0`} />}
                    <span className="flex-1 min-w-0 break-words leading-tight">{p.display_name}</span>
                  </>
                )}
                {orderOpen === p.id && (
                  <OrderSheet
                    name={p.display_name}
                    index={i}
                    count={players.length}
                    onClose={() => setOrderOpen(null)}
                    onPick={(pos) => {
                      setOrderOpen(null);
                      if (pos !== i) host.setPosition(p.id, pos);
                    }}
                  />
                )}
                {isHost && (
                  <>
                    {p.id !== room.host_player_id && kickArmed !== p.id && (
                      <button
                        type="button"
                        onClick={() => setRenaming({ id: p.id, name: p.display_name })}
                        aria-label={`تعديل اسم ${p.display_name}`}
                        className="shrink-0 w-9 h-9 rounded-xl flex items-center justify-center bg-black/30 text-slate-300"
                      >
                        <Pencil size={16} />
                      </button>
                    )}
                    {p.id !== room.host_player_id && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (kickArmed !== p.id) return setKickArmed(p.id);
                          setKickArmed(null);
                          await host.kick(p.id);
                        }}
                        onBlur={() => setKickArmed((c) => (c === p.id ? null : c))}
                        aria-label={kickArmed === p.id ? `تأكيد طرد ${p.display_name}` : `طرد ${p.display_name}`}
                        className={`shrink-0 h-9 rounded-xl flex items-center justify-center ${
                          kickArmed === p.id ? "px-2.5 bg-[#b3202a] text-xs animate-pulse" : "w-9 bg-black/30 text-slate-300"
                        }`}
                      >
                        {kickArmed === p.id ? "طرد؟" : <X size={18} />}
                      </button>
                    )}
                  </>
                )}
              </li>
            )
          )}
        </ol>
      </Panel>

      <Panel>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xl font-black">⚙️ الإعدادات</h2>
          {isHost && !editing && (
            <button type="button" onClick={() => setEditing(true)} className={`px-3 py-2 rounded-xl ${MQ_SMALL_BTN} font-black text-sm flex items-center gap-1.5`}>
              <Settings2 size={16} /> تعديل
            </button>
          )}
        </div>
        {editing ? (
          <MadaqeshSettingsForm
            initial={s}
            busy={busy}
            submitLabel="حفظ"
            onSubmit={async (next) => {
              const res = await host.updateSettings(next);
              if (res?.success) setEditing(false);
            }}
          />
        ) : (
          <ul className="grid grid-cols-3 gap-2 text-center">
            <li className={`p-3 rounded-2xl ${MQ_TILE}`}>
              <p className={`text-xs font-bold ${MQ_MUTED}`}>البداية</p>
              <Money value={s.startBalance} className="font-black" />
            </li>
            <li className={`p-3 rounded-2xl ${MQ_TILE}`}>
              <p className={`text-xs font-bold ${MQ_MUTED}`}>الفوز</p>
              <Money value={s.targetAmount} className="font-black" />
            </li>
            <li className={`p-3 rounded-2xl ${MQ_TILE}`}>
              <p className={`text-xs font-bold ${MQ_MUTED}`}>الإفلاس</p>
              <span className="font-black">{madaqeshBankruptLabel(s.maxBankrupts)}</span>
            </li>
          </ul>
        )}
      </Panel>

      {isHost ? (
        <>
          {devMode && players.length < 7 && (
            <button type="button" onClick={() => host.addBots()} disabled={busy} className={btn.ghost}>
              <Bot size={20} /> إضافة لاعبين وهميين (تجربة)
            </button>
          )}
          <button
            type="button"
            onClick={() => host.start()}
            disabled={busy || players.length < MADAQESH_CONFIG.MIN_PLAYERS}
            className={btn.primary}
          >
            {busy ? <Loader2 className="animate-spin" size={22} /> : <Play size={22} />}
            {players.length < MADAQESH_CONFIG.MIN_PLAYERS ? "بانتظار اللاعبين…" : "ابدأ اللعب"}
          </button>
        </>
      ) : (
        <p className={`text-center font-bold ${MQ_MUTED} animate-pulse`}>بانتظار المنشئ يبدأ اللعب...</p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// سجل الجولات
// ---------------------------------------------------------------------

function OrderBadge({ index }: { index: number }) {
  return (
    <span className={`w-8 h-8 shrink-0 rounded-xl bg-black/40 ${MQ_GOLD} tabular-nums flex items-center justify-center`}>
      {index + 1}
    </span>
  );
}

/**
 * نافذة من تحت: يختار المنشئ ترتيب اللاعب (الأول، الثاني…) والباقين يتزحزحون.
 * نافذة فوق كل شي (مو قائمة منسدلة داخل اللوحة): اللوحات زجاج مغبّش وكل وحدة طبقة لحالها،
 * فالقائمة المنسدلة كانت تنزل تحت لوحة الإعدادات وما تنضغط
 */
function OrderSheet({
  name,
  index,
  count,
  note,
  onPick,
  onClose,
}: {
  name: string;
  index: number;
  count: number;
  note?: string;
  onPick: (position: number) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={`ترتيب ${name}`} onClose={onClose}>
      {note && <p className={`pb-3 text-xs font-bold ${MQ_MUTED}`}>{note}</p>}
      <div role="listbox" aria-label={`ترتيب ${name}`}>
        <div className="grid grid-cols-3 gap-1.5">
          {Array.from({ length: count }, (_, i) => {
            const on = i === index;
            return (
              <button
                key={i}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => onPick(i)}
                className={`py-3 px-1 rounded-xl font-black text-sm flex flex-col items-center leading-tight transition-colors ${
                  on ? MQ_SELECTED : "bg-[#1b2338] hover:bg-[#25304b]"
                }`}
              >
                <span className="text-xs tabular-nums opacity-60">{i + 1}</span>
                {MADAQESH_ORDINALS[i] ?? i + 1}
              </button>
            );
          })}
        </div>
      </div>
    </Sheet>
  );
}

/** دعوة لاعب بنص اللعبة: الرمز ونسخ الرابط والباركود (يدخل برصيد البداية، آخر الترتيب، ويلعب من الجولة الجاية) */
function InviteTile({ roomCode, full }: { roomCode: string; full: boolean }) {
  const [copied, setCopied] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const joinUrl = typeof window !== "undefined" ? `${window.location.origin}${MADAQESH_GAME.joinPath}?room=${roomCode}` : "";
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setShowQR(true);
    }
  };
  return (
    <div className={`p-3 rounded-2xl ${MQ_TILE}`}>
      <p className="font-black mb-1 flex items-center gap-2"><UserPlus size={18} /> دعوة لاعب</p>
      <p className={`text-xs font-bold ${MQ_MUTED} mb-2`}>
        {full
          ? `الغرفة ممتلئة (${MADAQESH_CONFIG.MAX_PLAYERS} لاعب).`
          : "يدخل برصيد البداية، ومكانه آخر الترتيب، ويلعب من الجولة الجاية."}
      </p>
      <p className={`text-3xl font-black tracking-[0.3em] text-center ${MQ_GOLD_GLOW} mb-2`} dir="ltr">{roomCode}</p>
      <div className="flex gap-2">
        <button type="button" onClick={copyLink} className={`flex-1 py-2.5 rounded-xl ${MQ_SMALL_BTN} font-black text-sm flex items-center justify-center gap-2`}>
          {copied ? <Check size={16} className="text-emerald-400" /> : <Copy size={16} />}
          {copied ? "تم النسخ" : "نسخ الرابط"}
        </button>
        <button type="button" onClick={() => setShowQR((v) => !v)} className={`flex-1 py-2.5 rounded-xl ${MQ_SMALL_BTN} font-black text-sm flex items-center justify-center gap-2`}>
          <QrCode size={16} /> باركود
        </button>
      </div>
      {showQR && (
        <div className="bg-white p-3 rounded-2xl mx-auto w-fit mt-3 animate-in zoom-in-95">
          <img
            src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(joinUrl)}`}
            alt={`باركود الانضمام لغرفة ${roomCode}`}
            className="w-52 h-52"
          />
        </div>
      )}
    </div>
  );
}

function HistoryButton({ ctx }: { ctx: MadaqeshGameCtx }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="سجل الجولات"
        className={MQ_ICON_BTN}
      >
        <History size={20} />
      </button>
      {open && (
        <Sheet title="📜 سجل الجولات" onClose={() => setOpen(false)}>
          {ctx.history.length === 0 ? (
            <p className={`text-center font-bold ${MQ_MUTED} py-6`}>ما فيه جولات انحسبت للحين</p>
          ) : (
            <ol className="flex flex-col gap-2">
              {ctx.history.map((h) => (
                <li key={h.id} className={`p-3 rounded-2xl ${MQ_TILE}`}>
                  <p className="font-black text-sm mb-1.5">
                    <span className={MQ_GOLD}>الجولة {h.round}:</span> {roundHeadline(h.data.round, ctx.nameOf)}
                  </p>
                  <ul className="flex flex-wrap gap-x-3 gap-y-1">
                    {Object.entries(h.data.round.result?.deltas ?? {}).map(([id, d]) => (
                      <li key={id} className="text-xs font-bold">
                        {ctx.nameOf(id)} <Delta value={d} />
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </Sheet>
      )}
    </>
  );
}

// ---------------------------------------------------------------------
// قائمة المنشئ
// ---------------------------------------------------------------------

function HostMenu({ ctx }: { ctx: MadaqeshGameCtx }) {
  const { room, players, host, busy, nameOf } = ctx;
  const [open, setOpen] = useState(false);
  const [armed, setArmed] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState(0);
  const [askClose, setAskClose] = useState(false);
  // نافذة ترتيب لاعب من قائمة المنشئ (بنص اللعبة)
  const [orderId, setOrderId] = useState<string | null>(null);
  if (!room) return null;
  const inGame = room.phase !== "lobby" && room.phase !== "ended";

  const confirm = (key: string, fn: () => unknown) => {
    if (armed !== key) return setArmed(key);
    setArmed(null);
    fn();
  };

  const goHome = () => {
    window.location.href = "/";
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="قائمة المنشئ"
        className="w-11 h-11 rounded-2xl bg-linear-to-b from-[#f0c75a] to-[#d6a531] text-[#1a1204] border-b-4 border-[#8a6414] shadow-[0_0_18px_-4px_rgba(214,165,49,0.85)] flex items-center justify-center"
      >
        <Crown size={20} />
      </button>

      {open && (
        <Sheet title="👑 قائمة المنشئ" onClose={() => { setOpen(false); setArmed(null); setEditId(null); setOrderId(null); }}>
          <div className="flex flex-col gap-2">
            {/* تخطي: لو أحد غايب ووقف اللعب */}
            {room.phase === "bidding" && room.round && currentBidderId(room.round) && (
              <MenuItem
                icon={<SkipForward size={20} />}
                label={`تخطي دور ${nameOf(currentBidderId(room.round))}`}
                hint="نعتبره انسحب من السوم"
                onClick={() => host.skipTurn().then(() => setOpen(false))}
                disabled={busy}
              />
            )}
            {room.phase === "responding" && (
              <MenuItem
                icon={<CheckCheck size={20} />}
                label="اعتمد الردود الحين"
                hint={room.round?.decision?.mode === "withdraw" ? "اللي ما رد = انسحب" : "اللي ما رد = راضي"}
                onClick={() => host.forceResponses().then(() => setOpen(false))}
                disabled={busy}
              />
            )}

            {/* التراجع متاح بعد نهاية اللعبة بعد: لو آخر جولة انسجّلت غلط، اللعبة ترجع تكمل منها */}
            {(inGame || room.phase === "ended") && (
              <MenuItem
                icon={<Undo2 size={20} />}
                label={armed === "undo" ? "متأكد؟ اضغط مرة ثانية" : "تراجع عن آخر جولة"}
                hint="الأرصدة ترجع مثل ما كانت، والجولة تنعاد من أولها"
                onClick={() => confirm("undo", () => host.undo().then(() => setOpen(false)))}
                armed={armed === "undo"}
                disabled={busy}
              />
            )}

            {inGame && (
              <div className={`p-3 rounded-2xl ${MQ_TILE}`}>
                <p className="font-black mb-1 flex items-center gap-2"><Pencil size={18} /> اللاعبين</p>
                <p className={`text-xs font-bold ${MQ_MUTED} mb-2`}>تعديل الرصيد · 👁️ متفرج (يظل بالغرفة) · طرد (يطلع جواله)</p>
                <ul className="flex flex-col gap-1.5">
                  {players.map((p) => (
                    <li key={p.id} className={`rounded-xl ${MQ_WELL} p-2`}>
                      <p className="font-black leading-tight break-words mb-1.5">{p.display_name}{p.is_out ? " ☠️" : ""}</p>
                      <div className="flex items-center gap-2">
                        <Money value={p.balance} className="flex-1 font-bold text-sm text-slate-300" />
                        <button
                          type="button"
                          onClick={() => { setEditId(editId === p.id ? null : p.id); setEditValue(p.balance); }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#1b2338] border border-white/10 text-xs font-black"
                        >
                          تعديل
                        </button>
                        {p.id !== room.host_player_id && !p.is_out && (
                          <button
                            type="button"
                            onClick={() => confirm(`out-${p.id}`, () => host.out(p.id))}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-black ${armed === `out-${p.id}` ? "bg-[#d6a531] text-[#1a1204] animate-pulse" : "bg-[#1b2338] border border-white/10 text-slate-300"}`}
                            aria-label={`${p.display_name} يصير متفرج`}
                          >
                            {armed === `out-${p.id}` ? "متفرج؟" : <Eye size={14} />}
                          </button>
                        )}
                        {p.id !== room.host_player_id && (
                          <button
                            type="button"
                            onClick={() => confirm(`kick-${p.id}`, () => host.kick(p.id))}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-black ${armed === `kick-${p.id}` ? "bg-[#b3202a] animate-pulse" : "bg-[#1b2338] border border-white/10 text-slate-300"}`}
                            aria-label={`طرد ${p.display_name}`}
                          >
                            {armed === `kick-${p.id}` ? "طرد؟" : <UserX size={14} />}
                          </button>
                        )}
                      </div>
                      {editId === p.id && (
                        <div className="mt-2 flex flex-col gap-2 animate-in fade-in">
                          <MoneyInput value={editValue} onChange={setEditValue} steps={[]} placeholder="الرصيد الجديد" />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              const res = await host.setBalance(p.id, editValue);
                              if (res?.success) setEditId(null);
                            }}
                            className={btn.primary}
                          >
                            حفظ {formatMoney(editValue)}
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* الترتيب بنص اللعبة: ترتيب الجولة الشغالة ثابت، والجديد يمشي من الجولة الجاية */}
            {inGame && players.length > 1 && (
              <div className={`p-3 rounded-2xl ${MQ_TILE}`}>
                <p className="font-black mb-1 flex items-center gap-2"><ListOrdered size={18} /> الترتيب</p>
                <p className={`text-xs font-bold ${MQ_MUTED} mb-2`}>اضغط على الاسم عشان تغيّر مكانه. الترتيب الجديد يمشي من الجولة الجاية.</p>
                <ol className="flex flex-col gap-1.5">
                  {players.map((p, i) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => setOrderId(p.id)}
                        aria-haspopup="dialog"
                        aria-label={`ترتيب ${p.display_name}: ${MADAQESH_ORDINALS[i] ?? i + 1}`}
                        className={`w-full flex items-center gap-2 rounded-xl ${MQ_WELL} p-2 text-start font-black`}
                      >
                        <OrderBadge index={i} />
                        <span className="flex-1 min-w-0 break-words leading-tight">{p.display_name}{p.is_out ? " ☠️" : ""}</span>
                        <ChevronDown size={18} className="shrink-0 text-slate-300" />
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {room.phase !== "lobby" && <InviteTile roomCode={room.room_code} full={players.length >= MADAQESH_CONFIG.MAX_PLAYERS} />}

            {inGame && (
              <MenuItem
                icon={<Square size={20} />}
                label={armed === "end" ? "متأكد؟ اضغط مرة ثانية" : "إنهاء اللعبة الحين"}
                hint="يفوز صاحب أعلى رصيد"
                onClick={() => confirm("end", () => host.endGame().then(() => setOpen(false)))}
                armed={armed === "end"}
                disabled={busy}
              />
            )}

            {room.phase !== "lobby" && (
              <MenuItem
                icon={<RotateCcw size={20} />}
                label={armed === "again" ? "متأكد؟ اضغط مرة ثانية" : "لعبة جديدة بنفس اللاعبين"}
                hint="الأرصدة ترجع لرصيد البداية"
                onClick={() => confirm("again", () => host.playAgain().then(() => setOpen(false)))}
                armed={armed === "again"}
                disabled={busy}
              />
            )}

            <MenuItem
              icon={<DoorOpen size={20} />}
              label={armed === "newRoom" ? "متأكد؟ اضغط مرة ثانية" : "غرفة جديدة (كود جديد)"}
              hint="الكل يطلع من هالغرفة ويدخلون من جديد بالكود الجديد"
              onClick={() => confirm("newRoom", () => host.newRoom())}
              armed={armed === "newRoom"}
              disabled={busy}
            />

            <MenuItem icon={<Home size={20} />} label="الصفحة الرئيسية" hint="تقدر تقفل الغرفة أو تخليها شغالة" onClick={() => setAskClose(true)} />
          </div>
          {orderId && (() => {
            const idx = players.findIndex((p) => p.id === orderId);
            if (idx < 0) return null;
            return (
              <OrderSheet
                name={players[idx].display_name}
                index={idx}
                count={players.length}
                note="الترتيب الجديد يمشي من الجولة الجاية."
                onClose={() => setOrderId(null)}
                onPick={(pos) => {
                  setOrderId(null);
                  if (pos !== idx) host.setPosition(orderId, pos);
                }}
              />
            );
          })()}
        </Sheet>
      )}

      {askClose &&
        createPortal(
          <div className={`fixed inset-0 z-[2600] ${MQ_BACKDROP} flex items-center justify-center p-4 animate-in fade-in`} dir="rtl" onClick={() => setAskClose(false)}>
            <div className={`w-full max-w-sm ${MQ_MODAL} rounded-3xl p-6 text-center text-white animate-in zoom-in-95`} onClick={(e) => e.stopPropagation()}>
              <p className="text-6xl mb-3">🚪</p>
              <h2 className="text-2xl font-black mb-2">هل تريد إغلاق الغرفة؟</h2>
              <p className={`text-sm font-bold ${MQ_MUTED} mb-5 leading-relaxed`}>
                إذا قفلتها تنتهي اللعبة عند الكل، ويقدر أي واحد منهم يسجّل دخول ويسوي غرفة جديدة.
              </p>
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const res = await host.closeRoom();
                    if (!res?.success) return;
                    writeMadaqeshSession(null);
                    goHome();
                  }}
                  className={btn.danger}
                >
                  {busy ? <Loader2 className="animate-spin" size={22} /> : <DoorClosed size={22} />} نعم، أغلق الغرفة
                </button>
                <button type="button" onClick={goHome} className={btn.ghost}>
                  <Home size={20} /> لا، خلها شغالة
                </button>
                <button type="button" onClick={() => setAskClose(false)} className={`py-2 font-bold ${MQ_MUTED}`}>
                  رجوع
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

function MenuItem({
  icon,
  label,
  hint,
  onClick,
  armed,
  disabled,
}: {
  icon: React.ReactNode;
  label: string;
  hint?: string;
  onClick: () => void;
  armed?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center gap-3 p-4 rounded-2xl border-b-4 font-black text-start disabled:opacity-40 ${
        armed ? "bg-[#b3202a] border-[#6e1218] shadow-[0_0_20px_-4px_rgba(179,32,42,0.9)] animate-pulse" : "bg-[#1b2338]/90 border-[#070a14]"
      }`}
    >
      {icon}
      <span className="flex-1">
        {label}
        {hint && <span className={`block text-xs font-bold ${MQ_MUTED}`}>{hint}</span>}
      </span>
    </button>
  );
}

/** نافذة من تحت (على الجوال) */
function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return createPortal(
    <div className={`fixed inset-0 z-[2500] flex items-end sm:items-center justify-center ${MQ_BACKDROP} p-3 animate-in fade-in`} dir="rtl" onClick={onClose}>
      <div
        className={`w-full max-w-lg max-h-[85dvh] overflow-y-auto ${MQ_MODAL} rounded-3xl text-white animate-in slide-in-from-bottom-8`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 p-4 bg-[#0f1526] border-b border-white/10">
          <h2 className="text-xl font-black">{title}</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="w-10 h-10 rounded-xl bg-[#1b2338] border border-white/10 flex items-center justify-center">
            <X size={20} />
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>,
    document.body
  );
}

// ---------------------------------------------------------------------
// النهاية
// ---------------------------------------------------------------------

function MadaqeshGameOver({ ctx }: { ctx: MadaqeshGameCtx }) {
  const { room, players, isHost, host, busy, nameOf } = ctx;
  if (!room) return null;
  const ranked = [...players].sort((a, b) => Number(a.is_out) - Number(b.is_out) || b.balance - a.balance);
  return (
    <div className="flex flex-col gap-4">
      <div className="relative overflow-hidden rounded-[2rem] p-8 text-center animate-in zoom-in-50 duration-500 bg-linear-to-br from-[#f3d27a] via-[#d6a531] to-[#8a6414] text-[#1a1204] border-2 border-[#f3d27a]/80 shadow-[0_0_50px_-8px_rgba(214,165,49,0.9),0_0_80px_-20px_rgba(179,32,42,0.8)]">
        <p className="text-8xl mb-3">🏆</p>
        <h2 className="text-4xl font-black mb-2">{room.winner_id ? `${nameOf(room.winner_id)} فاز!` : "انتهت اللعبة"}</h2>
        {room.winner_id && (
          <p className="font-black text-xl">
            <Money value={ctx.playerOf(room.winner_id)?.balance ?? 0} />
          </p>
        )}
      </div>

      <Panel>
        <h3 className="font-black text-xl mb-3">🏁 الترتيب النهائي</h3>
        <ol className="flex flex-col gap-2">
          {ranked.map((p, i) => (
            <li key={p.id} className={`flex items-center gap-3 p-3 rounded-2xl ${i === 0 ? "bg-[#d6a531]/20 border border-[#d6a531]/70 shadow-[0_0_20px_-6px_rgba(214,165,49,0.7)]" : MQ_TILE} ${p.is_out ? "opacity-60" : ""}`}>
              <span className="w-8 text-center text-xl">{i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : i + 1}</span>
              <span className="flex-1 min-w-0 font-black break-words">{p.display_name}{p.is_out ? " ☠️" : ""}</span>
              <Money value={p.balance} className="font-black" />
            </li>
          ))}
        </ol>
      </Panel>

      {isHost ? (
        <button type="button" onClick={() => host.playAgain()} disabled={busy} className={btn.primary}>
          {busy ? <Loader2 className="animate-spin" size={22} /> : <RotateCcw size={22} />} لعبة جديدة بنفس اللاعبين
        </button>
      ) : (
        <p className={`text-center font-bold ${MQ_MUTED}`}>بانتظار المنشئ يبدأ لعبة جديدة...</p>
      )}
    </div>
  );
}

function MadaqeshClosed({ newCode }: { newCode?: string }) {
  if (newCode) {
    return (
      <Panel className="text-center">
        <p className="text-6xl mb-3">🚪</p>
        <h2 className="text-2xl font-black mb-2">المنشئ سوّى غرفة جديدة</h2>
        <p className={`font-bold ${MQ_MUTED} mb-1`}>الكود الجديد</p>
        <p className={`text-4xl font-black tracking-[0.3em] ${MQ_GOLD_GLOW} mb-5`} dir="ltr">
          {newCode}
        </p>
        <a href={`${MADAQESH_GAME.joinPath}?room=${newCode}`} className={btn.primary}>
          ادخل الغرفة الجديدة
        </a>
      </Panel>
    );
  }
  return (
    <Panel className="text-center">
      <p className="text-6xl mb-3">🚪</p>
      <h2 className="text-2xl font-black mb-2">المنشئ قفل الغرفة</h2>
      <p className={`font-bold ${MQ_MUTED} mb-5 leading-relaxed`}>
        تبون تكملون؟ واحد منكم يسجّل دخول ويسوي غرفة جديدة، ويرسل الكود للباقين 🔥
      </p>
      <div className="flex flex-col gap-3">
        <a href={MADAQESH_GAME.path} className={btn.primary}>
          سوّ غرفة جديدة
        </a>
        <a href={MADAQESH_GAME.joinPath} className={btn.ghost}>
          ادخل غرفة بكود
        </a>
      </div>
    </Panel>
  );
}
