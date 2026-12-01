/** True when text has enough non-Latin letters to need an English translation. */
export function needsTranslation(text: string): boolean {
  const letters = text.replace(/[^\p{L}]/gu, "");
  if (letters.length < 4) return false;
  const nonLatin = (letters.match(/[^\u0000-\u024F]/gu) ?? []).length;
  return nonLatin / letters.length >= 0.35;
}
