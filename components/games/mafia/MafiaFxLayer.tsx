"use client";

/* eslint-disable @next/next/no-img-element */
import React, { useEffect, useState } from "react";
import { subscribeMafiaFx, type MafiaFxEvent, type MafiaFxKind } from "@/lib/game/mafia-fx";
import { MAFIA_BACKGROUNDS } from "@/constants/mafia";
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

/** المشاهد حسب نوع المؤثر */
const SCENES: Partial<Record<MafiaFxKind, (props: SceneProps) => React.ReactNode>> = {};

/**
 * غلاف المشهد: خلفية غامقة تظهر وتختفي، والمشهد بالنص. --len = طول المشهد، وكل الحركات داخله
 * بنسب منه (animation-duration: var(--len))، فنفس المشهد يركب بأي طول.
 */
function FxScene({ fx }: SceneProps) {
  const Scene = SCENES[fx.kind];
  if (!Scene) return null;
  return (
    <div
      className={`mfx-scene ${fx.reduced ? "mfx-rm" : ""}`}
      style={{ "--len": `${fx.length}s`, "--wait": `${fx.delay}s` } as React.CSSProperties}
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
