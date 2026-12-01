"use client";
import { useEffect, useRef } from "react";

/** Subtle rotating wireframe globe for the hero. Static when reduced motion is requested. */
export function Globe() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const x = c.getContext("2d"); if (!x) return;
    const W = c.width, R = W * 0.42, cx = W / 2, cy = W / 2, tilt = -0.35;
    const col = getComputedStyle(document.documentElement).getPropertyValue("--cyan").trim() || "#3FD0E2";
    const pts = Array.from({ length: 420 }, () => { const u = Math.random() * 2 - 1, t = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u); return [r * Math.cos(t), u, r * Math.sin(t)]; });
    let rot = 0.6, raf = 0;
    const P = (lat: number, lon: number) => {
      const cl = Math.cos(lat), X = cl * Math.sin(lon + rot), Y = Math.sin(lat), Z = cl * Math.cos(lon + rot);
      return [cx + X * R, cy - (Y * Math.cos(tilt) - Z * Math.sin(tilt)) * R, Y * Math.sin(tilt) + Z * Math.cos(tilt)];
    };
    const line = (f: (i: number) => number[], n: number) => {
      x.beginPath(); let pen = false;
      for (let i = 0; i <= n; i++) { const [a, b, z] = f(i); if (z > 0) { pen ? x.lineTo(a, b) : x.moveTo(a, b); pen = true; } else pen = false; }
      x.strokeStyle = col + "26"; x.stroke();
    };
    const draw = () => {
      x.clearRect(0, 0, W, W); x.lineWidth = 1.4;
      x.strokeStyle = col + "55"; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.stroke();
      for (let lon = 0; lon < 360; lon += 20) line(i => P((-90 + i * 4) * Math.PI / 180, lon * Math.PI / 180), 45);
      for (let lat = -60; lat <= 60; lat += 30) line(i => P(lat * Math.PI / 180, i * 4 * Math.PI / 180), 90);
      for (const [X, Y, Z] of pts) {
        const X2 = X * Math.cos(rot) + Z * Math.sin(rot), Z2 = -X * Math.sin(rot) + Z * Math.cos(rot);
        const y2 = Y * Math.cos(tilt) - Z2 * Math.sin(tilt), z2 = Y * Math.sin(tilt) + Z2 * Math.cos(tilt);
        if (z2 > 0) { x.fillStyle = col + (z2 > 0.5 ? "aa" : "55"); x.fillRect(cx + X2 * R - 1.5, cy - y2 * R - 1.5, 3, 3); }
      }
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { draw(); return; }
    const loop = () => { rot += 0.0016; draw(); raf = requestAnimationFrame(loop); };
    loop();
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} width={1280} height={1280} aria-hidden="true" />;
}
