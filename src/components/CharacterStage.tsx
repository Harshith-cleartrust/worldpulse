"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Globe } from "./Globe";
import { NationFlag } from "./NationFlag";

export interface StageLeader {
  slug: string; name: string; countryName: string; countryCode: string; role: string; accent: string; fullBody: string | null; flag: string; latest: string | null;
}

const reduced = () => typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Three full-body characters as entry points. Click: character steps forward, scene dims, then the tracker opens. */
export function CharacterStage({ leaders }: { leaders: StageLeader[] }) {
  const router = useRouter();
  const rig = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<string | null>(null);

  useEffect(() => {
    const el = rig.current; if (!el || reduced()) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        el.style.setProperty("--ry", `${x * 6}deg`); el.style.setProperty("--rx", `${-y * 3}deg`);
      });
    };
    const leave = () => { el.style.setProperty("--ry", "0deg"); el.style.setProperty("--rx", "0deg"); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); cancelAnimationFrame(raf); };
  }, []);

  const open = (e: React.MouseEvent<HTMLAnchorElement>, slug: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // let new-tab clicks through
    e.preventDefault();
    const href = `/leaders/${slug}`;
    try { sessionStorage.setItem("wp-enter", slug); } catch {}
    if (reduced()) { router.push(href); return; }
    setChosen(slug);
    router.prefetch(href);
    setTimeout(() => router.push(href), 650);
  };

  return (
    <section className={`stage${chosen ? " zooming" : ""}`} aria-label="Choose a leader">
      <div className="stage-globe"><Globe /></div>
      <div className="floor" aria-hidden="true" />
      <div className="stage-copy wrap">
        <h1>Understand the decisions shaping our world.</h1>
        <p>Choose a leader to open their live news tracker.</p>
      </div>
      <div className="rig" ref={rig}>
        <div className="cast">
          <div className="dim" aria-hidden="true" />
          {leaders.map((l, i) => (
            <a key={l.slug} href={`/leaders/${l.slug}`} onClick={e => open(e, l.slug)} onMouseEnter={() => router.prefetch(`/leaders/${l.slug}`)}
               className={`char${chosen === l.slug ? " chosen" : ""}${chosen && chosen !== l.slug ? " away" : ""}`}
               style={{ ["--accent" as string]: l.accent, ["--d" as string]: `${i * -1.8}s` }}
               aria-label={`Open ${l.name} tracker`}>
              <span className="aura" />
              <span className="base">
                <span className="flag-back" aria-hidden="true">
                  <NationFlag code={l.countryCode} className="flag-svg" />
                </span>
                {l.fullBody && <img className="fig" src={l.fullBody} alt={`3D-style illustration of ${l.name}`} draggable={false} />}
                <span className="platform" />
              </span>
              <span className="label">
                <b>{l.name}</b>
                <span><i className="flag" style={{ background: l.flag }} />{l.countryName}</span>
                <small>{l.role}</small>
                <small className="latest-line">{l.latest ? `Latest story ${l.latest}` : "No stories ingested yet"}</small>
                <span className="open">Open tracker</span>
              </span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
