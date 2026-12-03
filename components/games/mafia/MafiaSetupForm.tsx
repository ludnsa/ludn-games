"use client";

import React, { useState } from "react";
import { Loader2, Minus, Plus, AlertCircle, Users, MessagesSquare, Check, Play, Flame, Zap, Vote, Eye, EyeOff } from "lucide-react";
import { MAFIA_CONFIG, MAFIA_MODES, MAFIA_OPTIONAL_ROLES, MAFIA_ROLES, MAFIA_VOTE_MODES, mafiaCardSrc } from "@/constants/mafia";
import { mafiaCanAddRole, mafiaCitizenCount, mafiaMaxMafia, mafiaMinPlayersFor, validateMafiaSettings } from "@/lib/game/mafia-engine";
import type { MafiaMode, MafiaOptionalRole, MafiaRole, MafiaSettings, MafiaVoteMode } from "@/types";
import { DiscussionTimePicker, RoleIcon } from "./MafiaParts";
import { BTN_GOLD, CARD, CHIP, CTA_BAR, INSET, LABEL, NOTE } from "./mafiaUi";
import { GuideItemModal } from "@/components/guides/GuideModal";
import { MAFIA_GUIDE } from "@/lib/guides/mafia";

export const DEFAULT_MAFIA_SETTINGS: MafiaSettings = {
  maxPlayers: MAFIA_CONFIG.MIN_PLAYERS,
  mafiaCount: MAFIA_CONFIG.DEFAULT_MAFIA,
  optionalRoles: [],
};

function Stepper({
  label,
  icon,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  icon: React.ReactNode;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const btn =
    "w-[34px] h-[34px] shrink-0 rounded-[11px] bg-ludn-surface border border-ludn-line flex items-center justify-center disabled:opacity-30";
  return (
    <div className={`${INSET} p-2.5 grid gap-1.5`}>
      <span className={`${LABEL} flex items-center gap-1.5`}>
        {icon}
        {label}
      </span>
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label={`زيادة ${label}`}
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          className={btn}
        >
          <Plus size={18} />
        </button>
        <span className="font-display text-[32px] leading-none tabular-nums">{value}</span>
        <button
          type="button"
          aria-label={`إنقاص ${label}`}
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          className={btn}
        >
          <Minus size={18} />
        </button>
      </div>
    </div>
  );
}

const MODE_ICON: Record<MafiaMode, React.ReactNode> = {
  hype: <Flame size={18} className="shrink-0" />,
  fast: <Zap size={18} className="shrink-0" />,
};

/** حماسي (كل فئة بدورها) أو سريع (الكل مع بعض) — نفس شكل اختيار وقت النقاش، وتحت كل واحد سطر يشرحه */
function ModePicker({ value, onChange }: { value: MafiaMode; onChange: (mode: MafiaMode) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-ludn-surface-2" role="radiogroup" aria-label="نمط اللعب">
      {MAFIA_MODES.map((m) => {
        const on = m.key === value;
        return (
          <button
            key={m.key}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(m.key)}
            className={`min-h-[58px] px-2 py-1.5 rounded-xl grid justify-items-center content-center gap-0.5 transition-colors ${
              on ? "bg-ludn-gold text-ludn-gold-ink" : "text-ludn-muted hover:text-ludn-fg"
            }`}
          >
            <span className="flex items-center gap-1.5 text-[15px] font-black">
              {MODE_ICON[m.key]}
              {m.label}
            </span>
            <span className={`text-xs font-bold ${on ? "text-ludn-gold-ink/75" : ""}`}>{m.hint}</span>
          </button>
        );
      })}
    </div>
  );
}

const VOTE_MODE_ICON: Record<MafiaVoteMode, React.ReactNode> = {
  open: <Eye size={18} className="shrink-0" />,
  secret: <EyeOff size={18} className="shrink-0" />,
};

/** التصويت مكشوف أو سري — نفس شكل اختيار النمط بالضبط */
function VoteModePicker({ value, onChange }: { value: MafiaVoteMode; onChange: (voteMode: MafiaVoteMode) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-ludn-surface-2" role="radiogroup" aria-label="التصويت">
      {MAFIA_VOTE_MODES.map((m) => {
        const on = m.key === value;
        return (
          <button
            key={m.key}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(m.key)}
            className={`min-h-[58px] px-2 py-1.5 rounded-xl grid justify-items-center content-center gap-0.5 transition-colors ${
              on ? "bg-ludn-gold text-ludn-gold-ink" : "text-ludn-muted hover:text-ludn-fg"
            }`}
          >
            <span className="flex items-center gap-1.5 text-[15px] font-black">
              {VOTE_MODE_ICON[m.key]}
              {m.label}
            </span>
            <span className={`text-xs font-bold ${on ? "text-ludn-gold-ink/75" : ""}`}>{m.hint}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * نموذج إعداد الفئات — يُستخدم عند إنشاء الغرفة، وداخل غرفة الانتظار لتعديلها.
 * المحقق والطبيب والمافيا إجباريين، والباقي مواطنين تلقائياً.
 * sticky: زر الحفظ ثابت تحت الشاشة (شاشة إنشاء الغرفة)
 */
export default function MafiaSetupForm({
  initial,
  submitLabel,
  busy,
  minPlayers = MAFIA_CONFIG.MIN_PLAYERS,
  sticky = false,
  onSubmit,
  children,
}: {
  initial: MafiaSettings;
  submitLabel: string;
  busy: boolean;
  /** في غرفة الانتظار: ما ينفع العدد يكون أقل من اللي داخلين */
  minPlayers?: number;
  sticky?: boolean;
  onSubmit: (settings: MafiaSettings) => void;
  children?: React.ReactNode;
}) {
  const [settings, setSettings] = useState<MafiaSettings>(initial);
  // الضغط على صورة أي فئة يعرض شرحها (والإضافة/الشيل للفئات الإضافية من داخل الشرح)
  const [infoRole, setInfoRole] = useState<MafiaRole | null>(null);
  const infoItem = infoRole ? MAFIA_GUIDE.items?.find((i) => i.id === infoRole) ?? null : null;

  const maxMafia = mafiaMaxMafia(settings.maxPlayers, settings.optionalRoles);
  const citizens = mafiaCitizenCount(settings);
  const problem = validateMafiaSettings(settings);
  // كل فئة اختيارية تاخذ مكان مواطن — فما ننزل العدد لين تصير الفئات أكثر من المواطنين
  const minForRoles = mafiaMinPlayersFor(settings);

  const setPlayers = (maxPlayers: number) =>
    setSettings((s) => ({
      ...s,
      maxPlayers,
      mafiaCount: Math.min(s.mafiaCount, mafiaMaxMafia(maxPlayers, s.optionalRoles)),
    }));

  const toggleRole = (role: MafiaOptionalRole) =>
    setSettings((s) => {
      const optionalRoles = s.optionalRoles.includes(role)
        ? s.optionalRoles.filter((r) => r !== role)
        : [...s.optionalRoles, role];
      return { ...s, optionalRoles };
    });

  const fixedRows: { role: MafiaRole; label: string; count: number }[] = [
    { role: "mafia", label: MAFIA_ROLES.mafia.label, count: settings.mafiaCount },
    { role: "detective", label: MAFIA_ROLES.detective.label, count: 1 },
    { role: "doctor", label: MAFIA_ROLES.doctor.label, count: 1 },
    { role: "citizen", label: "مواطنين", count: citizens },
  ];

  const submit = (
    <button type="submit" disabled={busy || Boolean(problem)} className={BTN_GOLD}>
      {busy ? <Loader2 className="animate-spin" size={20} /> : <Play size={18} className="fill-current" />}
      {submitLabel}
    </button>
  );

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem) onSubmit(settings);
      }}
    >
      <div className={`${CARD} grid gap-4`}>
        {children}

        <div>
          <p className={`${LABEL} mb-2`}>نمط اللعب</p>
          <ModePicker
            value={settings.mode ?? "hype"}
            onChange={(mode) => setSettings((s) => ({ ...s, mode }))}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Stepper
            label="اللاعبين"
            icon={<Users size={16} />}
            value={settings.maxPlayers}
            min={Math.max(MAFIA_CONFIG.MIN_PLAYERS, minPlayers, minForRoles)}
            max={MAFIA_CONFIG.MAX_PLAYERS}
            onChange={setPlayers}
          />
          <Stepper
            label="المافيا"
            icon={<RoleIcon role="mafia" className="w-[22px] h-[22px]" />}
            value={settings.mafiaCount}
            min={MAFIA_CONFIG.MIN_MAFIA}
            max={maxMafia}
            onChange={(mafiaCount) => setSettings((s) => ({ ...s, mafiaCount }))}
          />
        </div>

        <div>
          <p className={`${LABEL} flex items-center justify-between mb-2`}>
            الفئات الإضافية
            <span className="text-ludn-gold-text">
              {settings.optionalRoles.length} من {MAFIA_OPTIONAL_ROLES.length}
            </span>
          </p>
          {/* بطاقات الفئات نفسها: المختارة بإطار ذهبي وعلامة ✓، والباقي باهت */}
          <div className="grid grid-cols-3 gap-2">
            {MAFIA_OPTIONAL_ROLES.map((role) => {
              const def = MAFIA_ROLES[role];
              const on = settings.optionalRoles.includes(role);
              // ما بقى مواطن عادي يتحول لها (أو ينقص الحد الأدنى للمدينة)
              const full = !mafiaCanAddRole(settings, role);
              return (
                <button
                  key={role}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${def.label}: الشرح`}
                  onClick={() => setInfoRole(role)}
                  className={`relative rounded-xl ${full ? "opacity-40" : ""}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={mafiaCardSrc(role)}
                    alt=""
                    draggable={false}
                    className={`block w-full aspect-[512/752] rounded-[11px] select-none transition-[filter,box-shadow] ${
                      on
                        ? "shadow-[0_0_0_2px_var(--ludn-gold),0_10px_24px_rgba(226,184,74,0.22)]"
                        : "grayscale-[55%] brightness-[0.55]"
                    }`}
                  />
                  {on && (
                    <span className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-full bg-ludn-gold text-ludn-gold-ink grid place-items-center shadow-md">
                      <Check size={14} strokeWidth={3.2} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className={`${NOTE} mt-2`}>
            {citizens <= 0 ? "ما بقى مواطن — زد اللاعبين عشان تضيف فئة" : "كل فئة تاخذ مكان مواطن"}
          </p>
        </div>

        <div>
          <p className={`${LABEL} flex items-center gap-1.5 mb-2`}>
            <MessagesSquare size={16} className="shrink-0" /> وقت النقاش
            <span className="font-semibold">(تقدر تغيّره بالصباح)</span>
          </p>
          <DiscussionTimePicker
            value={settings.discussionSeconds ?? MAFIA_CONFIG.DISCUSSION_SECONDS}
            onChange={(discussionSeconds) => setSettings((s) => ({ ...s, discussionSeconds }))}
          />
        </div>

        <div>
          <p className={`${LABEL} flex items-center gap-1.5 mb-2`}>
            <Vote size={16} className="shrink-0" /> التصويت
          </p>
          <VoteModePicker
            value={settings.voteMode ?? "open"}
            onChange={(voteMode) => setSettings((s) => ({ ...s, voteMode }))}
          />
        </div>

        <div>
          <p className={`${LABEL} mb-2`}>التوزيعة</p>
          <div className="flex flex-wrap gap-1.5">
            {fixedRows.map((r) => (
              <button type="button" key={r.label} onClick={() => setInfoRole(r.role)} className={CHIP} aria-label={`${r.label}: الشرح`}>
                <RoleIcon role={r.role} className="w-[22px] h-[22px]" /> {r.label}
                {(r.role === "mafia" || r.role === "citizen") && ` ×${r.count}`}
              </button>
            ))}
            {settings.optionalRoles.map((role) => (
              <button type="button" key={role} onClick={() => setInfoRole(role)} className={`${CHIP} border-ludn-gold/35 text-ludn-gold-text`} aria-label={`${MAFIA_ROLES[role].label}: الشرح`}>
                <RoleIcon role={role} className="w-[22px] h-[22px]" /> {MAFIA_ROLES[role].label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {problem && (
        <p className="flex items-center gap-2 text-[13px] font-bold text-ludn-gold-text bg-ludn-gold/8 border border-ludn-gold/25 rounded-2xl p-2.5">
          <AlertCircle size={18} className="shrink-0" /> {problem}
        </p>
      )}

      {sticky ? <div className={CTA_BAR}>{submit}</div> : submit}

      {infoItem && infoRole && (
        <GuideItemModal
          dark
          item={infoItem}
          onClose={() => setInfoRole(null)}
          footer={
            (MAFIA_OPTIONAL_ROLES as readonly MafiaRole[]).includes(infoRole) ? (
              (() => {
                const role = infoRole as MafiaOptionalRole;
                const on = settings.optionalRoles.includes(role);
                const full = !mafiaCanAddRole(settings, role);
                return (
                  <div className="grid gap-2">
                    <button
                      type="button"
                      disabled={full}
                      onClick={() => {
                        toggleRole(role);
                        setInfoRole(null);
                      }}
                      className={BTN_GOLD}
                    >
                      {on ? "شيل الفئة من اللعبة" : "أضف الفئة للعبة"}
                    </button>
                    {full && (
                      <p className={`${NOTE} text-center`}>
                        {citizens <= 0
                          ? "ما بقى مواطن — زد اللاعبين عشان تضيف فئة"
                          : `${MAFIA_ROLES[role].label} مو من المدينة: لازم يبقى بالمدينة ${MAFIA_CONFIG.MIN_CITIZENS} غير المحقق والطبيب — زد اللاعبين أو قلّل المافيا`}
                      </p>
                    )}
                  </div>
                );
              })()
            ) : undefined
          }
        />
      )}
    </form>
  );
}
