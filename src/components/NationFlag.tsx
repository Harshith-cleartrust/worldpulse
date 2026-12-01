import type { CSSProperties } from "react";

const ISO: Record<string, string> = { US: "us", RU: "ru", IN: "in" };

/** Photorealistic waving flag (with pole) for stage hover backdrops. */
export function NationFlag({ code, className }: { code: string; className?: string }) {
  const iso = ISO[code.toUpperCase()] ?? code.toLowerCase();
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      src={`/flags/${iso}-wave.jpg`}
      alt=""
      draggable={false}
      decoding="async"
    />
  );
}

/** CSS background for small flag chips in labels/meta. */
export function flagChipStyle(code: string): CSSProperties {
  const iso = ISO[code.toUpperCase()];
  if (!iso) return { background: "var(--line2)" };
  return {
    backgroundImage: `url(/flags/${iso}.svg)`,
    backgroundSize: "cover",
    backgroundPosition: "center"
  };
}
