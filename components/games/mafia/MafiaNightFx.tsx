"use client";

/* eslint-disable @next/next/no-img-element */
import React, { useEffect, useState } from "react";
import { MAFIA_ROLES, mafiaCardSrc } from "@/constants/mafia";
import { markMafiaFxSeen, mafiaFxSeen, mafiaSoundSync, STEP_DONE_KEY } from "@/lib/game/mafia-fx";
import { STEP_DONE_SOUND } from "@/hooks/games/mafia/useMafiaGame";
import type { MafiaNightStep, MafiaRole } from "@/types";
import { NameCard, RoleIcon } from "./MafiaParts";

/*
 * مؤثرات الليل. قاعدتين:
 * - العامة (بداية الليل، نهاية كل دور بالحماسي) نفسها عند الكل بنفس اللحظة، وما تكشف أي نتيجة.
 * - الخاصة (نتيجة المحقق، تسريب العميل، الساحر) هادية: داخل البطاقة بس، بدون اهتزاز ولا وميض يغطي
 *   الشاشة ولا صوت — بالسريع الكل ماسك جواله، وأي حركة كبيرة يلاحظها اللي جنبه. وتنعرض مرة وحدة بس.
 */

/** المؤثر الخاص ينعرض مرة وحدة (ولا ينعاد بعد تحديث الصفحة): true = يتحرك الحين */
function useFirstTime(key: string | null): boolean {
  const [fresh] = useState(() => key !== null && !mafiaFxSeen(key));
  useEffect(() => {
    if (key) markMafiaFxSeen(key);
  }, [key]);
  return fresh;
}

/** فئة من اسمها المعروض ("المحقق"، "مواطن"…) — للبطاقة اللي تطلع */
export function roleFromLabel(label: string): MafiaRole | null {
  const hit = (Object.keys(MAFIA_ROLES) as MafiaRole[]).find((r) => MAFIA_ROLES[r].label === label);
  return hit ?? null;
}

// ---------------------------------------------------------------------
// 01 بداية الليل
// ---------------------------------------------------------------------

const STARS = [
  { x: 12, y: 18, d: 0 },
  { x: 82, y: 12, d: 0.25 },
  { x: 68, y: 34, d: 0.5 },
  { x: 24, y: 40, d: 0.15 },
  { x: 90, y: 46, d: 0.4 },
  { x: 40, y: 8, d: 0.6, gold: true },
];

/** الحماسي: ثانيتين قبل أول دور، مكان شاشة الدور (نفسها عند الكل) */
export function NightIntro() {
  return (
    <div className="mfx-ni" role="status">
      <div aria-hidden className="mfx-ni-sky">
        {STARS.map((s, i) => (
          <span
            key={i}
            className={`mfx-ni-star ${s.gold ? "mfx-ni-star-gold" : ""}`}
            style={{ left: `${s.x}%`, top: `${s.y}%`, animationDelay: `${s.d}s` }}
          />
        ))}
        <span className="mfx-ni-halo" />
        <span className="mfx-ni-moon" />
      </div>
      <p className="mfx-ni-title">الليل بدأ</p>
      <p className="mfx-ni-sub">
        <span aria-hidden className="mfx-ni-eyes">
          <i />
          <i />
        </span>
        غمّضوا عيونكم
      </p>
    </div>
  );
}

/** السريع: شريط صغير فوق المهمة (ما يغطيها — المؤقت شغال) */
export function NightIntroStrip() {
  return (
    <p role="status" className="mfx-ni-strip">
      <span aria-hidden className="mfx-ni-strip-moon" />
      <span className="font-display text-[22px] leading-none">الليل بدأ</span>
      <span className="text-[13px] font-black text-indigo-200/80">غمّضوا عيونكم</span>
    </p>
  );
}

// ---------------------------------------------------------------------
// شاشات نهاية كل دور بالحماسي (نفسها عند الكل، حوالي ثانيتين)
// ---------------------------------------------------------------------

/** الشق الأحمر على بطاقة: البطاقة تنقسم نصين (قص ثابت) ويتحركون، ومعهم شرار */
export function SplitCard({ children, still = false }: { children: React.ReactNode; still?: boolean }) {
  return (
    <div className={`mfx-split ${still ? "mfx-still" : ""}`}>
      <div className="mfx-split-half mfx-split-a">{children}</div>
      <div className="mfx-split-half mfx-split-b">{children}</div>
      <span aria-hidden className="mfx-split-cut" />
      {[0, 1, 2, 3].map((i) => (
        <span key={i} aria-hidden className={`mfx-spark mfx-spark-${i}`} />
      ))}
    </div>
  );
}

/** الدرع السداسي (الطبيب) */
export function HexShield({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 330 400" className={`mfx-hex ${className}`}>
      <path className="mfx-hex-glow" d="M165 6l150 86v216l-150 86L15 308V92z" />
      <path className="mfx-hex-line" d="M165 6l150 86v216l-150 86L15 308V92z" />
      <path className="mfx-hex-grid" d="M165 70l95 55v110l-95 55-95-55V125zM165 70v220M70 125l190 110M260 125L70 235" />
    </svg>
  );
}

/** دائرة السحر البنفسجية */
export function RuneCircle({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 330 330" className={`mfx-runes ${className}`}>
      <circle cx="165" cy="165" r="150" strokeDasharray="6 10" />
      <circle cx="165" cy="165" r="128" />
      <path d="M165 45l104 180H61zM165 285L61 105h208z" />
    </svg>
  );
}

export function StepDoneScene({ step, animate }: { step: MafiaNightStep; animate: boolean }) {
  // الصوت يتشغّل مع بداية الشاشة: لو أقوى لحظة فيه بعد لحظة المؤثر، المؤثر يتأخر شوي
  const wait = animate ? mafiaSoundSync(STEP_DONE_SOUND[step], STEP_DONE_KEY[step]).fxDelay : 0;
  const style = { "--glow": MAFIA_ROLES[step].glow, "--wait": `${wait}s` } as React.CSSProperties;
  const still = !animate;

  if (step === "mafia" || step === "detective") {
    const card = <NameCard width="min(34vw, 128px)" />;
    return (
      <div className={`mfx-sd ${still ? "mfx-still" : ""}`} style={style}>
        {step === "mafia" ? (
          <SplitCard still={still}>{card}</SplitCard>
        ) : (
          <div className="mfx-scan-wrap">
            {card}
            <span aria-hidden className="mfx-scan mfx-scan-sd" />
            <Brackets />
          </div>
        )}
      </div>
    );
  }
  return (
    <div className={`mfx-sd ${still ? "mfx-still" : ""}`} style={style}>
      <div className="mfx-sd-icon">
        {step === "doctor" && <HexShield className="mfx-sd-hex" />}
        {step === "magician" && <RuneCircle className="mfx-sd-runes" />}
        <RoleIcon
          role={step}
          className={`w-28 h-28 mfx-step-icon ${step === "suicide" || step === "silencer" || step === "agent" ? "mfx-sd-breathe" : ""}`}
        />
      </div>
      {/* الصحفي: فلاش أبيض سريع (نفسه عند الكل) */}
      {step === "journalist" && animate && <span aria-hidden className="mfx-sd-flash" />}
    </div>
  );
}

/** زوايا المسح الذهبية حول البطاقة */
export function Brackets() {
  return (
    <span aria-hidden className="mfx-brackets">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

// ---------------------------------------------------------------------
// 03 نتيجة المحقق (له بس، هادية)
// ---------------------------------------------------------------------

export type DetectiveResultData = { targetName: string; isMafia: boolean; agent?: boolean };

/**
 * مسح ذهبي على بطاقة اسم اللي حقق معه، وبعده: مافيا = البطاقة تنقلب لبطاقة المافيا وختم أحمر "مافيا!"،
 * العميل = تنقلب لبطاقة العميل وختم أحمر غامق "عميل!"، مو مافيا = ختم أزرق والبطاقة ما تنقلب.
 * سطر النتيجة تحت (نفس النص الحالي). seenKey: تتحرك مرة وحدة بس.
 */
export function DetectiveResultCard({ result, seenKey }: { result: DetectiveResultData; seenKey: string | null }) {
  const animate = useFirstTime(seenKey);
  const kind = result.isMafia ? "mafia" : result.agent ? "agent" : "clear";
  const flipTo: MafiaRole | null = kind === "mafia" ? "mafia" : kind === "agent" ? "agent" : null;
  const stamp = kind === "mafia" ? "مافيا!" : kind === "agent" ? "عميل!" : "مو مافيا";
  const line = `${result.targetName} ${kind === "mafia" ? "مافيا!" : kind === "agent" ? "عميل!" : "مو مافيا"}`;
  return (
    <div className={`mfx-det mfx-det-${kind} ${animate ? "" : "mfx-still"}`} role="status">
      <div className="mfx-det-card">
        <div className={`mfx-flip ${flipTo ? "mfx-flip-go" : ""}`}>
          <div className="mfx-flip-inner">
            <div className="mfx-flip-face mfx-flip-front">
              <NameCard name={result.targetName} width="var(--det-w)" />
              <span aria-hidden className="mfx-scan mfx-scan-det" />
            </div>
            {flipTo && (
              <div className="mfx-flip-face mfx-flip-back">
                <img src={mafiaCardSrc(flipTo)} alt={MAFIA_ROLES[flipTo].label} draggable={false} />
              </div>
            )}
          </div>
        </div>
        <Brackets />
        <span className="mfx-det-stamp">{stamp}</span>
      </div>
      <p className="mfx-det-line">{line}</p>
      {result.agent && <p className="mfx-det-note">يشتغل مع المافيا — والصبح ينعلن «تحقيق فاشل»</p>}
    </div>
  );
}

// ---------------------------------------------------------------------
// 06 تسريب العميل (المافيا بس، هادي)
// ---------------------------------------------------------------------

const LEAK_PREFIX = "🕵️ العميل سرّب لكم: ";

/** "🕵️ العميل سرّب لكم: فلان = فئته" ← الاسم والفئة (القسمة عند آخر " = "). ما انقسم: null */
export function parseAgentLeak(text: string): { name: string; label: string } | null {
  if (!text.startsWith(LEAK_PREFIX)) return null;
  const rest = text.slice(LEAK_PREFIX.length);
  const at = rest.lastIndexOf(" = ");
  if (at <= 0) return null;
  const name = rest.slice(0, at).trim();
  const label = rest.slice(at + 3).trim();
  return name && label ? { name, label } : null;
}

/**
 * مستند مسرّب: ختم الشمع ينكسر، والخطوط السوداء تنشال وتكشف "فلان = فئته" — بدون اسم العميل.
 * ما انقسم النص: يرجّع null (والشاشة تعرض السطر الحالي مثل ما هو).
 */
export function AgentLeakDoc({ text, seenKey }: { text: string; seenKey: string | null }) {
  const animate = useFirstTime(seenKey);
  const leak = parseAgentLeak(text);
  if (!leak) return null;
  const role = roleFromLabel(leak.label);
  return (
    <div className={`mfx-doc ${animate ? "" : "mfx-still"}`} role="status" aria-label={text}>
      <div className="mfx-doc-head">
        <RoleIcon role="agent" className="w-7 h-7" />
        <span>ملف مسرّب</span>
        <span className="mfx-doc-secret">سرّي</span>
      </div>
      <div className="mfx-doc-body">
        <div className="mfx-doc-rows">
          <p>
            <span className="mfx-doc-key">اللاعب</span>
            <span className="mfx-doc-val">
              {leak.name}
              <i aria-hidden className="mfx-doc-bar mfx-doc-bar-1" />
            </span>
          </p>
          <p>
            <span className="mfx-doc-key">الفئة</span>
            <span className="mfx-doc-val mfx-doc-role">
              {leak.label}
              <i aria-hidden className="mfx-doc-bar mfx-doc-bar-2" />
            </span>
          </p>
        </div>
        <div className="mfx-doc-side">
          {role && <RoleIcon role={role} className="mfx-doc-pop w-12 h-12" />}
          <span aria-hidden className="mfx-doc-seal mfx-doc-seal-l">ع</span>
          <span aria-hidden className="mfx-doc-seal mfx-doc-seal-r">ع</span>
        </div>
        <span aria-hidden className="mfx-doc-glint" />
      </div>
      <p className="mfx-doc-foot">العميل سرّب لكم</p>
    </div>
  );
}

// ---------------------------------------------------------------------
// 12 الساحر (له بس، هادي)
// ---------------------------------------------------------------------

/**
 * بطاقات الفئات الفاضية تنفرد قدامه، ويضغط على وحدة (نفس الاختيار اللي قبل: ctx.act بنفس المعرّف).
 * selected/disabled مثل قائمة الأسماء.
 */
export function MagicianCards({
  cards,
  selectedId,
  disabled,
  onPick,
}: {
  cards: { id: string; role: MafiaRole; label: string }[];
  selectedId: string | null;
  disabled?: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <div className="mfx-mag-fan" role="radiogroup" aria-label="البطاقات المتاحة">
      {cards.map((c, i) => {
        const on = c.id === selectedId;
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onPick(c.id)}
            className={`mfx-mag-card ${on ? "mfx-mag-on" : ""}`}
            style={{ animationDelay: `${0.08 * i}s` }}
          >
            <img src={mafiaCardSrc(c.role)} alt="" draggable={false} />
            <span>{c.label}</span>
          </button>
        );
      })}
    </div>
  );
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

/** بعد الاختيار: بطاقة الساحر تذوب وتصير الفئة الجديدة (مرة وحدة) */
export function MagicianMelt({ role, seenKey }: { role: MafiaRole; seenKey: string | null }) {
  const animate = useFirstTime(seenKey);
  return (
    <div className={`mfx-melt ${animate ? "" : "mfx-still"}`} aria-hidden>
      <RuneCircle className="mfx-melt-runes" />
      <img className="mfx-melt-old" src={mafiaCardSrc("magician")} alt="" draggable={false} />
      <img className="mfx-melt-new" src={mafiaCardSrc(role)} alt="" draggable={false} />
      {[0, 1, 2].map((i) => (
        <span key={i} className={`mfx-mote mfx-mote-${i}`} />
      ))}
    </div>
  );
}
