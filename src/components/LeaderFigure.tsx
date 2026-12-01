"use client";
import { useEffect, useState } from "react";

/** Large character on the tracker page; plays an arrival animation when entered from the homepage stage. */
export function LeaderFigure({ slug, src, name, accent }: { slug: string; src: string; name: string; accent: string }) {
  const [entering, setEntering] = useState(false);
  useEffect(() => {
    try { if (sessionStorage.getItem("wp-enter") === slug) { setEntering(true); sessionStorage.removeItem("wp-enter"); } } catch {}
  }, [slug]);
  return (
    <div className={`lfig${entering ? " entering" : ""}`} style={{ ["--accent" as string]: accent }}>
      <span className="aura" />
      <span className="base">
        <img className="fig" src={src} alt={`3D-style illustration of ${name}`} draggable={false} />
        <span className="platform" />
      </span>
    </div>
  );
}
