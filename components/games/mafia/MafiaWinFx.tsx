"use client";

/* eslint-disable @next/next/no-img-element */
import React from "react";
import { mafiaCardSrc, MAFIA_ROLES } from "@/constants/mafia";
import type { MafiaRole } from "@/types";
import { NameCard } from "./MafiaParts";

/*
 * شاشات النهاية (09 الجوكر، 10 المافيا، 11 المدينة): بطاقات الفريق الفايز بس (الأحياء أول، بحد أقصى 5)،
 * كل وحدة تنقلب من بطاقة اسم لبطاقة فئته بعد اللي قبلها. فوز المافيا ومعهم العميل. فوز الجوكر: بطاقته بس.
 * الفئات هنا كلها مكشوفة أصلاً بشاشة النهاية (كشف كل الأدوار) — ما فيها شي جديد.
 * introMs: تنتظر انفجار المنتقم أو الطلقة اللي حسمت اللعبة يخلص أول. live = false: الحالة النهائية بدون حركة.
 */

export type WinKind = "mafia" | "town" | "joker";

/** أول قلبة (ثواني بعد بداية الشاشة) — لازم تطابق WIN_KEY_AT بالهوك */
const FIRST_FLIP = 0.75;
const FLIP_GAP = 0.55;

const SUITS = [
  { s: "♠", red: false, dx: -150, dy: -150, r: -200 },
  { s: "♥", red: true, dx: 150, dy: -170, r: 220 },
  { s: "♦", red: true, dx: 170, dy: 90, r: 160 },
  { s: "♣", red: false, dx: -170, dy: 110, r: -150 },
  { s: "♥", red: true, dx: -40, dy: -230, r: 300 },
  { s: "♠", red: false, dx: 60, dy: 230, r: -260 },
];

const CONFETTI = [
  { x: 8, c: "#fde68a", d: 0, dx: 24, r: 520 },
  { x: 18, c: "#deb73f", d: 0.3, dx: -30, r: -480 },
  { x: 28, c: "#fffbeb", d: 0.15, dx: 20, r: 600 },
  { x: 38, c: "#f0d27a", d: 0.5, dx: -24, r: -560 },
  { x: 48, c: "#fde68a", d: 0.1, dx: 34, r: 640 },
  { x: 58, c: "#deb73f", d: 0.45, dx: -36, r: -520 },
  { x: 68, c: "#fffbeb", d: 0.25, dx: 28, r: 480 },
  { x: 78, c: "#f0d27a", d: 0.6, dx: -20, r: -600 },
  { x: 88, c: "#fde68a", d: 0.35, dx: 30, r: 560 },
  { x: 95, c: "#deb73f", d: 0.7, dx: -26, r: -640 },
];

export function WinHero({
  kind,
  title,
  sub,
  cards,
  live,
  introMs,
}: {
  kind: WinKind;
  title: string;
  sub: string;
  cards: { name: string; role: MafiaRole }[];
  live: boolean;
  introMs: number;
}) {
  const shown = cards.slice(0, 5);
  const textAt = kind === "joker" ? 1.5 : FIRST_FLIP + FLIP_GAP * Math.max(0, shown.length - 1) + 0.45;
  const style = {
    "--intro": `${live ? introMs : 0}ms`,
    "--text-at": `${textAt}s`,
  } as React.CSSProperties;
  return (
    <div className={`mfx-win mfx-win-${kind} ${live ? "" : "mfx-still"}`} style={style}>
      {kind === "mafia" && (
        <>
          <span aria-hidden className="mfx-win-spot" />
          <span aria-hidden className="mfx-win-vig" />
        </>
      )}
      {kind === "town" && (
        <>
          <span aria-hidden className="mfx-win-dawn" />
          <span aria-hidden className="mfx-win-sun" />
          {CONFETTI.map((c, i) => (
            <i
              key={i}
              aria-hidden
              className="mfx-win-conf"
              style={{ left: `${c.x}%`, background: c.c, animationDelay: `calc(var(--intro) + ${2.2 + c.d}s)`, "--dx": `${c.dx}px`, "--r": `${c.r}deg` } as React.CSSProperties}
            />
          ))}
        </>
      )}
      {kind === "joker" && (
        <>
          <span aria-hidden className="mfx-win-ring" />
          {SUITS.map((c, i) => (
            <i
              key={i}
              aria-hidden
              className={`mfx-win-pc ${c.red ? "mfx-win-pc-red" : ""}`}
              style={{ "--dx": `${c.dx}px`, "--dy": `${c.dy}px`, "--r": `${c.r}deg`, animationDelay: `calc(var(--intro) + ${0.85 + (i % 3) * 0.1}s)` } as React.CSSProperties}
            >
              {c.s}
            </i>
          ))}
        </>
      )}

      <div className="mfx-win-cards">
        {kind === "joker" ? (
          <div className="mfx-win-jcard">
            <img src={mafiaCardSrc("joker")} alt={MAFIA_ROLES.joker.label} draggable={false} />
          </div>
        ) : (
          shown.map((c, i) => (
            <div key={`${c.name}-${i}`} className="mfx-win-card" style={{ "--flip-at": `calc(var(--intro) + ${FIRST_FLIP + i * FLIP_GAP}s)` } as React.CSSProperties}>
              <div className="mfx-flip mfx-flip-go">
                <div className="mfx-flip-inner">
                  <div className="mfx-flip-face mfx-flip-front">
                    <NameCard name={c.name} width="var(--wc)" />
                  </div>
                  <div className="mfx-flip-face mfx-flip-back">
                    <img src={mafiaCardSrc(c.role)} alt={MAFIA_ROLES[c.role].label} draggable={false} />
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {kind === "joker" && (
        <p aria-hidden className="mfx-win-ha">
          <span>ها</span>
          <span>ها</span>
          <span>ها</span>
        </p>
      )}
      <h2 className="mfx-win-title">
        {title}
        {kind === "joker" && (
          <>
            <span aria-hidden className="mfx-win-gl mfx-win-gl-a">
              {title}
            </span>
            <span aria-hidden className="mfx-win-gl mfx-win-gl-b">
              {title}
            </span>
          </>
        )}
      </h2>
      <p className="mfx-win-sub">{sub}</p>
    </div>
  );
}
