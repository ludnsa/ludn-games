/**
 * أسماء اللاعبين (المافيا ومداقش ولاعبي تحدي الفئات) — نفس العد بالجوال وبالسيرفر.
 * العد بالحروف اللي تبان: الإيموجي حرف واحد، والتشكيل ما ينحسب (يلزق بحرفه)، والمسافة تنحسب.
 * الحد على الأسماء الجديدة والتعديل بس — الأسماء القديمة الأطول تظل مثل ما هي.
 * (أسماء الفرق لها حدودها، وما تمر من هنا)
 */

export const PLAYER_NAME_MAX = 12;

/** علامات خفية ما تبان (اتجاه النص وغيرها) — ما تنحسب. الوصل (ZWJ) يظل لأنه جزء من الإيموجي */
const INVISIBLE = /(?!‍)\p{Cf}/gu;

/** الحروف اللي تبان، كل وحدة بنصها */
function visibleChars(name: string): string[] {
  const s = name.normalize("NFC").replace(INVISIBLE, "");
  if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
    return Array.from(new Intl.Segmenter("ar", { granularity: "grapheme" }).segment(s), (x) => x.segment);
  }
  // متصفح قديم بدون Segmenter: كل علامة (تشكيل، وتغيير شكل الإيموجي) تلزق بالحرف اللي قبلها
  const out: string[] = [];
  for (const ch of s) {
    if (out.length && /[\p{M}‍]/u.test(ch)) out[out.length - 1] += ch;
    else if (out.length && out[out.length - 1].endsWith("‍")) out[out.length - 1] += ch;
    else out.push(ch);
  }
  return out;
}

/** طول الاسم بالحروف اللي تبان */
export function playerNameLength(name: string): number {
  return visibleChars(name).length;
}

/**
 * خانة الدخول بالكود: حد الأسماء القديمة (قبل حد 12 كانت لين 16 بالمافيا ومداقش، و20 بتحدي الفئات)،
 * عشان اللي اسمه القديم أطول يقدر يكتبه كامل ويرجع لمكانه. الاسم الجديد يظل 12 (السيرفر يفحصه)
 */
export const JOIN_NAME_MAX = { mafia: 16, madaqesh: 16, quiz: 20 } as const;

/** خانة الاسم: يوقف عند الحد (مثل maxLength، بس بنفس العد — الإيموجي ما ينقص بالنص) */
export function clampPlayerName(input: string, max: number = PLAYER_NAME_MAX): string {
  const chars = visibleChars(input);
  if (chars.length <= max) return input;
  return chars.slice(0, max).join("");
}
