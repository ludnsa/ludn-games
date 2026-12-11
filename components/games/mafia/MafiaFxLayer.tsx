"use client";

/* eslint-disable @next/next/no-img-element */
import React, { useEffect, useState } from "react";
import { subscribeMafiaFx, type MafiaFxEvent, type MafiaFxKind } from "@/lib/game/mafia-fx";
import { MAFIA_BACKGROUNDS, mafiaCardSrc, mafiaIconSrc } from "@/constants/mafia";
import { AGENT_KILLED_TEXT, killAnnouncementText } from "@/lib/game/mafia-engine";
import { NameCard } from "./MafiaParts";
import { Brackets, HexShield, RuneCircle, SplitCard } from "./MafiaNightFx";
import "./mafia-fx.css";

/** غلاف شاشة اللعبة كاملة (MafiaApp) */
export const MAFIA_STAGE_ID = "mafia-stage";

/**
 * طبقة المؤثرات الكبيرة فوق الشاشة (الصباح والنهار): كل حدث مشهد لحاله بطوله، وينشال بعد ما يخلص.
 * المشاهد نفسها بـ SCENES — مؤثرات الليل الخاصة والهادية مو هنا، داخل بطاقاتها بشاشة الليل.
 */
export default function MafiaFxLayer() {
  const [active, setActive] = useState<MafiaFxEvent[]>([]);

  useEffect(
    () =>
      subscribeMafiaFx((e) => {
        setActive((list) => [...list, e]);
        const lifetime = (e.delay + e.length) * 1000 + 150;
        setTimeout(() => setActive((list) => list.filter((a) => a.id !== e.id)), lifetime);
      }),
    []
  );

  const shown = active.filter((fx) => SCENES[fx.kind]);
  if (shown.length === 0) return null;

  return (
    <div aria-hidden className="fixed inset-0 z-[2800] pointer-events-none overflow-hidden">
      {shown.map((fx) => (
        <FxScene key={fx.id} fx={fx} />
      ))}
    </div>
  );
}

type SceneProps = { fx: MafiaFxEvent };

/** عرض البطاقة بالمشاهد الكبيرة */
const CARD_W = "min(52vw, 210px, 27dvh)";

/** العنوان والسطر تحته: يطلعون عند --cap-at (جزء من طول المشهد) */
function Caption({ small, title, sub, tone = "gold" }: { small?: string; title?: string; sub?: string; tone?: string }) {
  return (
    <div className={`mfx-cap mfx-tone-${tone}`}>
      {small && <span className="mfx-cap-small">{small}</span>}
      {title && <p className="mfx-cap-title">{withDots(title)}</p>}
      {sub && <p className="mfx-cap-sub">{sub}</p>}
    </div>
  );
}

/**
 * "…" بالعنوان بخط ثاني (mfx-dots): رسمته بخط العناوين تطلع كأنها نقطة وحدة.
 * العرض بس — النص نفسه ما يتغيّر (نفس الحروف بالضبط)
 */
function withDots(text: string): React.ReactNode {
  if (!text.includes("…")) return text;
  return text.split("…").flatMap((part, i) =>
    i === 0
      ? [part]
      : [
          <span key={i} className="mfx-dots">
            …
          </span>,
          part,
        ]
  );
}

/** عنوان مؤثر اغتيال العميل (عند الكل غير العميل نفسه) */
const AGENT_KILLED_TITLE = `${AGENT_KILLED_TEXT}!`;

/** ستايل المشهد: عرض البطاقة ولحظة طلوع العنوان */
const sceneStyle = (capAt: number, extra: Record<string, string> = {}) =>
  ({ "--cw": CARD_W, "--cap-at": capAt, ...extra }) as React.CSSProperties;

/** 02 الاغتيال (والمنشئ ذبح الممنوع أو الغشاش): الشق على بطاقة الاسم — والضحية على بطاقة "أنت" (بدون فئته أبداً) */
function KillScene({ fx }: SceneProps) {
  const d = fx.data;
  const personal = fx.kind === "victim" || fx.kind === "victim_hushed" || fx.kind === "victim_cheat";
  const card = <NameCard name={d.name} me={personal} width={CARD_W} />;
  // الضحية العميل (نفس نص الإعلان بالضبط — agentKilled): العنوان الكبير "تم اغتيال العميل!"، وتحته نص الذبح
  // بدون الجملة، وبدون الكلمة الصغيرة (الجملة ما تتكرر). جوال العميل نفسه: مؤثر موته الخاص (personal) مثل ما هو.
  // سطر النتيجة بعد المؤثر يظل كامل (نص الإعلان نفسه)
  const agentKilled = fx.kind === "kill" && Boolean(d.agentKilled && d.name);
  const title = personal ? d.title : agentKilled ? AGENT_KILLED_TITLE : d.text;
  const sub = personal ? d.sub : agentKilled ? killAnnouncementText(d.name ?? "") : undefined;
  return (
    <div className="mfx-st" style={sceneStyle(0.42, { "--cut": "calc(var(--len) * 0.31)" })}>
      <span className="mfx-glow mfx-glow-red" />
      <div className="mfx-st-card">
        <div className="mfx-shake">
          <SplitCard>{card}</SplitCard>
          {d.icon && <img src={mafiaIconSrc(d.icon)} alt="" className="mfx-st-badge" />}
        </div>
      </div>
      <Caption small={fx.kind === "kill" && !agentKilled ? "تم الاغتيال" : undefined} title={title} sub={sub} tone="red" />
    </div>
  );
}

/** 04 الحماية: الضربة ترتد عن درع سداسي حول بطاقة اسمه — وعلى جواله "أنت" وشارة الطبيب */
function SavedScene({ fx }: SceneProps) {
  const d = fx.data;
  const me = fx.kind === "escaped";
  return (
    <div className="mfx-st" style={sceneStyle(0.42)}>
      <div className="mfx-st-card">
        <span className="mfx-strike mfx-strike-saved" />
        <NameCard name={d.name} me={me} width={CARD_W}>
          <span className="mfx-rim" />
        </NameCard>
        <HexShield className="mfx-st-hex" />
        <span className="mfx-wave mfx-wave-a" />
        <span className="mfx-wave mfx-wave-b" />
        <span className="mfx-bounce mfx-bounce-0" />
        <span className="mfx-bounce mfx-bounce-1" />
        {me && (
          <span className="mfx-st-medal">
            <img src={mafiaIconSrc("doctor")} alt="" />
          </span>
        )}
      </div>
      <Caption title={me ? d.title : d.text} sub={me ? d.sub : undefined} tone="green" />
    </div>
  );
}

/** درع الجندي (القطع الثلاث بنفس الرسمة، كل وحدة بقصها) */
function ShieldArt() {
  return (
    <svg viewBox="0 0 210 260" className="mfx-shield-art">
      <defs>
        <linearGradient id="mfx-shield-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7c8f4e" />
          <stop offset="1" stopColor="#2f3a1f" />
        </linearGradient>
      </defs>
      <path d="M105 8 L196 40 L190 150 Q178 214 105 252 Q32 214 20 150 L14 40 Z" fill="url(#mfx-shield-g)" stroke="#cfd6bf" strokeWidth="6" />
      <path d="M62 120 L105 92 L148 120 M62 150 L105 122 L148 150" fill="none" stroke="#cfd6bf" strokeWidth="8" strokeLinecap="round" />
    </svg>
  );
}

/**
 * 13 درع الجندي: الضربة تصطدم بالدرع، يتشقق وينكسر قطع، وبطاقة اسمه تنقلب لبطاقة الجندي (لأنه انكشف) —
 * وعلى جواله بطاقته هو والنص الخاص. نفس المشهد للذبح والطلقة والانفجار.
 */
function SoldierScene({ fx }: SceneProps) {
  const d = fx.data;
  const me = fx.kind === "soldier_me";
  return (
    <div className="mfx-st" style={sceneStyle(0.52, { "--flip-at": "calc(var(--wait) + var(--len) * 0.46)" })}>
      {!me && <span className="mfx-glow mfx-glow-olive" />}
      <div className="mfx-st-card">
        <span className="mfx-strike mfx-strike-sol" />
        {me ? (
          <img src={mafiaCardSrc("soldier")} alt="" draggable={false} className="mfx-st-role" />
        ) : (
          <div className="mfx-st-flipbox">
            <div className="mfx-flip mfx-flip-go">
              <div className="mfx-flip-inner">
                <div className="mfx-flip-face mfx-flip-front">
                  <NameCard name={d.name} width={CARD_W} />
                </div>
                <div className="mfx-flip-face mfx-flip-back mfx-flip-olive">
                  <img src={mafiaCardSrc("soldier")} alt="" draggable={false} />
                </div>
              </div>
            </div>
          </div>
        )}
        <div className="mfx-shield">
          {["a", "b", "c"].map((k) => (
            <div key={k} className={`mfx-shield-pc mfx-shield-${k}`}>
              <ShieldArt />
            </div>
          ))}
          <svg viewBox="0 0 210 260" className="mfx-shield-crack">
            <polyline points="105,60 96,96 112,118 98,150 108,176" />
            <polyline points="112,118 140,128" />
          </svg>
        </div>
        {[0, 1, 2].map((i) => (
          <span key={i} className={`mfx-ysp mfx-ysp-${i}`} />
        ))}
      </div>
      <Caption title={me ? d.title : d.text} sub={me ? d.sub : undefined} tone="olive" />
    </div>
  );
}

/** 05 المسكت: موجة الصوت تنقطع، والبطاقة تطفي، وشريط "ممنوع من الكلام" (بدون صوت) */
function SilenceScene({ fx }: SceneProps) {
  const d = fx.data;
  const me = fx.kind === "silence_me";
  return (
    <div className="mfx-st" style={sceneStyle(0.46)}>
      <div className="mfx-st-card">
        <NameCard name={d.name} me={me} width={CARD_W}>
          <span className="mfx-talk">
            {Array.from({ length: 9 }, (_, i) => (
              <i key={i} style={{ animationDelay: `${(i % 5) * 0.07}s` }} />
            ))}
          </span>
          <span className="mfx-flat" />
          <span className="mfx-dim" />
        </NameCard>
        <span className="mfx-implode" />
        {!d.died && (
          <div className="mfx-band">
            <img src={mafiaIconSrc("silencer")} alt="" />
            <span>ممنوع من الكلام</span>
          </div>
        )}
      </div>
      <Caption title={me ? d.title : d.text} sub={me ? d.sub : undefined} tone="sky" />
    </div>
  );
}

/** 03 الصباح: ختم صغير على أيقونة المحقق ("تحقيق صحيح" أحمر، "تحقيق فاشل" أزرق) */
function InvestigateScene({ fx }: SceneProps) {
  const hit = fx.kind === "investigate_hit";
  return (
    <div className={`mfx-st ${hit ? "mfx-inv-hit" : "mfx-inv-miss"}`} style={sceneStyle(0.5)}>
      <div className="mfx-st-card">
        <div className="mfx-inv-disc">
          <img src={mafiaIconSrc("detective")} alt="" />
          <span className="mfx-scan mfx-scan-inv" />
          <Brackets />
        </div>
        <span className="mfx-inv-stamp">{hit ? "تحقيق صحيح" : "تحقيق فاشل"}</span>
      </div>
      <Caption title={fx.data.text} tone={hit ? "red" : "blue"} />
    </div>
  );
}

/** 12 الصباح: دائرة سحر وبطاقة "؟" تلف (الفئة ما تنكشف) */
function MagicScene({ fx }: SceneProps) {
  return (
    <div className="mfx-st" style={sceneStyle(0.42)}>
      <div className="mfx-st-card">
        <div className="mfx-magic">
          <RuneCircle className="mfx-magic-runes" />
          {[0, 1, 2].map((i) => (
            <span key={i} className={`mfx-orbit mfx-orbit-${i}`}>
              <i />
            </span>
          ))}
          <div className="mfx-qcard">
            <span className="mfx-qface">؟</span>
            <span className="mfx-qface mfx-qback">؟</span>
          </div>
          <img src={mafiaIconSrc("magician")} alt="" className="mfx-magic-icon" />
        </div>
      </div>
      <Caption title={fx.data.text} tone="purple" />
    </div>
  );
}

/** الصحفي: فلاش، وبعده بطاقة اللي انكشف مثل صورة صحفية (نفس منطق الإعلان: الجوكر = بطاقة المواطن) */
function JournalistScene({ fx }: SceneProps) {
  const d = fx.data;
  return (
    <div className="mfx-st" style={sceneStyle(0.42)}>
      <span className="mfx-glow mfx-glow-white" />
      <div className="mfx-st-card">
        {d.role ? (
          <figure className="mfx-photo">
            <img src={mafiaCardSrc(d.role)} alt="" draggable={false} />
            {d.name && <figcaption>{d.name}</figcaption>}
          </figure>
        ) : (
          <img src={mafiaIconSrc("journalist")} alt="" className="mfx-photo-solo" />
        )}
        {d.role && <img src={mafiaIconSrc("journalist")} alt="" className="mfx-photo-cam" />}
      </div>
      <Caption title={d.text} tone="amber" />
    </div>
  );
}

/** 08 انفجار المنتقم: نبض، انفجار وموجات وشرار ودخان، والمنتقم ينكشف، والهدف يحترق لو مات */
function BombScene({ fx }: SceneProps) {
  const d = fx.data;
  return (
    <div className="mfx-st" style={sceneStyle(0.46)}>
      <div className="mfx-st-card">
        <div className="mfx-quake">
          <div className="mfx-boom">
            <img src={mafiaIconSrc("suicide")} alt="" className="mfx-boom-beat" />
            <span className="mfx-core" />
            {[0, 1, 2].map((i) => (
              <span key={i} className={`mfx-shock mfx-shock-${i}`} />
            ))}
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className={`mfx-ember2 mfx-ember2-${i}`} />
            ))}
            <span className="mfx-bsmoke" />
            <img src={mafiaIconSrc("suicide")} alt="" className="mfx-boom-reveal" />
          </div>
          {d.name && (
            <span className={`mfx-chip ${d.fate === "killed" ? "mfx-chip-burn" : ""}`}>
              <svg viewBox="0 0 120 140" aria-hidden>
                <circle cx="60" cy="44" r="26" />
                <path d="M14 134c4-34 22-50 46-50s42 16 46 50" />
              </svg>
              {d.name}
            </span>
          )}
        </div>
      </div>
      <Caption title={d.text} tone="orange" />
    </div>
  );
}

/** هدف المنتقم اللي مات: رسالة الضحية مثل قبل (الشاشة الحمرا والأيقونة) */
function VictimClassicScene({ fx }: SceneProps) {
  const d = fx.data;
  return (
    <div className="mfx-st mfx-st-full">
      <span className="mfx-glow mfx-glow-white mfx-glow-quick" />
      <div className="mfx-victim-bg" />
      <div className="mfx-victim">
        <img src={mafiaIconSrc(d.role ?? "suicide")} alt="" className="mfx-victim-icon" />
        <span className="mfx-victim-title">{d.title}</span>
        <span className="mfx-victim-sub">{d.sub}</span>
      </div>
    </div>
  );
}

/** طلع بالتصويت: بطاقة اسمه تطيح وتختفي في الظلام — وعلى جواله هو: نفس الطيحة على بطاقة "أنت" ونص الموت */
function DoomScene({ fx }: SceneProps) {
  const d = fx.data;
  const me = fx.kind === "victim_doom";
  return (
    <div className="mfx-st" style={sceneStyle(0.3)}>
      <span className="mfx-doom-dark" />
      <div className="mfx-st-card">
        <div className="mfx-doom-fall">
          <NameCard name={d.name} me={me} width={CARD_W} />
        </div>
      </div>
      <Caption title={me ? d.title : d.text} sub={me ? d.sub : undefined} tone="gold" />
    </div>
  );
}

/**
 * 07 طلقة القناص: منظار يقرّب على بطاقة اسم الهدف، طلقة (فلاش)، شق زجاج، والبطاقة تطيح وتطفي.
 * الطلقة على الجندي: نفس المنظار والطلقة بس البطاقة ما تطيح (بعدها درع الجندي). وعلى جوال الهدف: بطاقة "أنت" و"أنت مقتول!".
 */
function SnipeScene({ fx }: SceneProps) {
  const d = fx.data;
  const me = fx.kind === "victim_snipe";
  const shield = fx.kind === "snipe_shield";
  return (
    <div className={`mfx-st ${shield ? "mfx-snipe-shield" : ""}`} style={sceneStyle(0.46)}>
      <span className="mfx-glow mfx-glow-shot" />
      <div className="mfx-recoil">
        <div className="mfx-st-card">
          <div className={shield ? "" : "mfx-snipe-down"}>
            <NameCard name={d.name} me={me} width={CARD_W}>
              {!shield && <span className="mfx-dim mfx-dim-shot" />}
            </NameCard>
          </div>
          <svg viewBox="0 0 280 280" className="mfx-crack">
            <circle cx="140" cy="140" r="7" />
            <path d="M140 133 L136 60 M147 138 L222 104 M147 143 L236 170 M142 147 L170 236 M136 146 L92 226 M133 141 L46 160 M134 136 L58 84 M140 133 L190 48" />
            <path className="mfx-crack-ring" d="M140 104 L165 115 L176 140 L165 165 L140 176 L115 165 L104 140 L115 115 Z" />
          </svg>
          <span className="mfx-scope">
            <i />
            <i />
            <i />
            <i />
            <b />
          </span>
        </div>
      </div>
      {me ? <Caption title={d.title} sub={d.sub} tone="red" /> : <Caption title={d.text} tone="red" />}
    </div>
  );
}

/** نجمة ثمانية (خلف صورة الشيخ) */
function EightStar() {
  return (
    <svg viewBox="0 0 320 320" className="mfx-star8" aria-hidden>
      <rect x="42" y="42" width="236" height="236" />
      <rect x="42" y="42" width="236" height="236" transform="rotate(45 160 160)" />
      <circle cx="160" cy="160" r="96" />
    </svg>
  );
}

/** 14 الشيخ (منظم): باب المجلس ينفتح، والشيخ ينكشف بصورة دائرية بإطار ذهبي — بنص لوحته الحالي */
function SheikhLedScene({ fx }: SceneProps) {
  const name = fx.data.name ?? "";
  return (
    <div className="mfx-st mfx-st-full mfx-sheikh">
      <div className="mfx-sheikh-hall">
        <div className="mfx-st-card">
          <div className="mfx-medal">
            <EightStar />
            <img src={mafiaIconSrc("sheikh")} alt="" />
          </div>
        </div>
        <Caption small="نقاش منظم" title={`الشيخ ${name}`} sub="يدير النقاش: الكل ساكت، وهو يسأل ويعطي الإذن بالكلام" tone="gold" />
      </div>
      <span className="mfx-door mfx-door-r" />
      <span className="mfx-door mfx-door-l" />
    </div>
  );
}

/** 14 الشيخ (عشوائي): فقاعات كلام تطلع من الكل، والشيخ ما ينكشف */
function SheikhOpenScene({ fx }: SceneProps) {
  const names = (fx.data.names ?? []).slice(0, 9);
  return (
    <div className="mfx-st" style={sceneStyle(0.3)}>
      <div className="mfx-st-card">
        <div className="mfx-chat">
          {names.map((n, i) => (
            <span key={n} className="mfx-chat-chip">
              {n}
              <i className="mfx-chat-bubble" style={{ animationDelay: `calc(var(--wait) + ${(i * 0.37) % 1.6}s)` }}>
                •••
              </i>
            </span>
          ))}
        </div>
      </div>
      <Caption title={fx.data.text} tone="gold" />
    </div>
  );
}

/** المشاهد حسب نوع المؤثر */
const SCENES: Partial<Record<MafiaFxKind, (props: SceneProps) => React.ReactNode>> = {
  kill: KillScene,
  victim: KillScene,
  hushed: KillScene,
  victim_hushed: KillScene,
  victim_cheat: KillScene,
  saved: SavedScene,
  escaped: SavedScene,
  soldier: SoldierScene,
  soldier_me: SoldierScene,
  silence: SilenceScene,
  silence_me: SilenceScene,
  investigate_hit: InvestigateScene,
  investigate_miss: InvestigateScene,
  magic: MagicScene,
  journalist: JournalistScene,
  bomb: BombScene,
  victim_bomb: VictimClassicScene,
  doom: DoomScene,
  victim_doom: DoomScene,
  snipe: SnipeScene,
  snipe_shield: SnipeScene,
  victim_snipe: SnipeScene,
  sheikh_led: SheikhLedScene,
  sheikh_open: SheikhOpenScene,
};

/**
 * غلاف المشهد: خلفية غامقة تظهر وتختفي، والمشهد بالنص. --len = طول المشهد، وكل الحركات داخله
 * بنسب منه (animation-duration: var(--len))، فنفس المشهد يركب بأي طول.
 */
function FxScene({ fx }: SceneProps) {
  const Scene = SCENES[fx.kind];
  if (!Scene) return null;
  return (
    <div
      className={`mfx-sc ${fx.reduced ? "mfx-rm" : ""}`}
      // تقليل الحركة: الحركات أقصر (--len)، والمشهد يظل نفس المدة (--life) عشان الترتيب ما يتغير
      style={{ "--life": `${fx.length}s`, "--len": `${fx.reduced ? fx.length * 0.6 : fx.length}s`, "--wait": `${fx.delay}s` } as React.CSSProperties}
    >
      <Scene fx={fx} />
    </div>
  );
}

/**
 * خلفية اللعبة: صورة الليل أو النهار — تتبدل بينهم بتلاشي، والليل فوقه ضباب يتحرك.
 * الصورتين تنحمّلون من البداية، فالصباح ما يتأخر.
 */
export function MafiaBackdrop({ night }: { night: boolean }) {
  return (
    <div aria-hidden className="fixed inset-0 -z-10 bg-ludn-bg overflow-hidden">
      <div
        className="mfx-bg mfx-bg-day"
        style={{ backgroundImage: `url(${MAFIA_BACKGROUNDS.day})`, opacity: night ? 0 : 1 }}
      />
      <div
        className="mfx-bg mfx-bg-night"
        style={{ backgroundImage: `url(${MAFIA_BACKGROUNDS.night})`, opacity: night ? 1 : 0 }}
      />
      {night && (
        <div className="absolute inset-0 animate-in fade-in duration-1000">
          <div className="mfx-fog" />
          <div className="mfx-fog mfx-fog-2" />
        </div>
      )}
    </div>
  );
}
