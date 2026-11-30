import { useEffect, useRef, useState } from "react";
import { MAP_H, MAP_W, VISOR, project, renderSentinel } from "../art/sentinelScene";

/**
 * Hero artwork: an original, code-generated sentinel (see art/sentinelScene.ts), shown as halftone
 * dots with digital fragmentation. Motion is cheap: the dots are drawn once to an off-screen canvas;
 * a glitch flicker copies a few horizontal slices sideways for ~100 ms every few seconds.
 * Pass `src` to replace the artwork with a commissioned image.
 */

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getLuminance(): Promise<Float32Array> {
  return new Promise((resolve) => {
    try {
      const w = new Worker(new URL("../art/sentinel.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<Float32Array>) => {
        resolve(e.data);
        w.terminate();
      };
      w.onerror = () => {
        w.terminate();
        resolve(renderSentinel());
      };
      w.postMessage(null);
    } catch {
      resolve(renderSentinel());
    }
  });
}

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// visor overlay position, derived from the same projection as the render
const vTop = project(VISOR.x, VISOR.yTop, VISOR.z);
const vBot = project(VISOR.x, VISOR.yBottom, VISOR.z);
const visorStyle = {
  left: `${(vTop.px / MAP_W) * 100}%`,
  top: `${(vTop.py / MAP_H) * 100}%`,
  height: `${((vBot.py - vTop.py) / MAP_H) * 100}%`,
};

export function HeroArt({ src }: { src?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const glitchRef = useRef<() => void>(() => {});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (src) return;
    const canvas = ref.current;
    const box = wrap.current;
    if (!canvas || !box) return;
    let alive = true;
    let lum: Float32Array | null = null;
    const base = document.createElement("canvas");
    let cw = 0;
    let ch = 0;
    let dpr = 1;

    const sample = (mx: number, my: number) => {
      const x = Math.min(Math.max(mx, 0), MAP_W - 1.001);
      const y = Math.min(Math.max(my, 0), MAP_H - 1.001);
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
      const i = y0 * MAP_W + x0;
      const a = lum![i] + (lum![i + 1] - lum![i]) * fx;
      const b = lum![i + MAP_W] + (lum![i + MAP_W + 1] - lum![i + MAP_W]) * fx;
      return a + (b - a) * fy;
    };

    const buildBase = () => {
      if (!lum) return;
      cw = Math.max(1, Math.round(box.getBoundingClientRect().width));
      ch = Math.round((cw * MAP_H) / MAP_W);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (const c of [base, canvas]) {
        c.width = cw * dpr;
        c.height = ch * dpr;
      }
      canvas.style.height = `${ch}px`;
      const g = base.getContext("2d")!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, cw, ch);

      const rnd = mulberry32(9800);
      // three permanent fragmentation bands (map units)
      const bands = Array.from({ length: 4 }, () => ({
        y: 90 + rnd() * 200,
        h: 2 + rnd() * 7,
        dx: (rnd() - 0.5) * 26,
      }));
      const k = cw / MAP_W;
      const pitch = Math.max(3.1, cw / 170);
      const rowH = pitch * 0.866;
      g.fillStyle = "#ededed";
      for (let row = 0, y = pitch / 2; y < ch; row++, y += rowH) {
        const off = row % 2 ? pitch / 2 : 0;
        const my = y / k;
        let shift = 0;
        for (const b of bands) if (my >= b.y && my < b.y + b.h) shift = b.dx;
        for (let x = off; x < cw; x += pitch) {
          let l = sample(x / k + shift, my);
          l += (rnd() - 0.5) * 0.07; // film grain / dither
          if (l < 0.035) continue;
          const r = pitch * 0.58 * Math.sqrt(Math.min(l, 1));
          if (r < 0.3) continue;
          g.beginPath();
          g.arc(x, y, r, 0, Math.PI * 2);
          g.fill();
        }
      }
      // thin data streaks along the fragmentation bands
      g.fillStyle = "rgba(237,237,237,0.7)";
      for (const b of bands) g.fillRect((MAP_W * 0.52 + b.dx * 3) * k, b.y * k, (40 + rnd() * 70) * k, 1);
      draw();
    };

    const draw = () => {
      const c = canvas.getContext("2d")!;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.drawImage(base, 0, 0);
    };

    // brief glitch: shift 2–4 slices of the figure sideways, then restore
    let busy = false;
    const glitch = () => {
      if (!lum || busy || !alive) return;
      busy = true;
      const c = canvas.getContext("2d")!;
      const n = 2 + Math.floor(Math.random() * 3);
      for (let s = 0; s < n; s++) {
        const y = Math.round(ch * (0.12 + Math.random() * 0.6) * dpr);
        const h = Math.round((2 + Math.random() * 14) * dpr);
        const dx = Math.round((Math.random() - 0.5) * 40 * dpr);
        c.clearRect(0, y, canvas.width, h);
        c.drawImage(base, 0, y, canvas.width, h, dx, y, canvas.width, h);
      }
      window.setTimeout(() => {
        draw();
        busy = false;
      }, 70 + Math.random() * 70);
    };
    glitchRef.current = glitch;

    let timer: number | undefined;
    let visible = true;
    const schedule = () => {
      timer = window.setTimeout(() => {
        if (visible && !document.hidden) glitch();
        schedule();
      }, 3200 + Math.random() * 4800);
    };
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(box);

    getLuminance().then((l) => {
      if (!alive) return;
      lum = l;
      buildBase();
      setReady(true);
      if (!reduced()) schedule();
    });

    let rt: number | undefined;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(rt);
      rt = window.setTimeout(buildBase, 150);
    });
    ro.observe(box);

    return () => {
      alive = false;
      ro.disconnect();
      io.disconnect();
      window.clearTimeout(timer);
      window.clearTimeout(rt);
    };
  }, [src]);

  // a light touch: hovering the artwork can trigger one flicker (throttled)
  const last = useRef(0);
  const onEnter = () => {
    const now = performance.now();
    if (now - last.current > 2500 && !reduced()) {
      last.current = now;
      glitchRef.current();
    }
  };

  return (
    <div ref={wrap} className={`heroart ${ready || src ? "is-ready" : ""}`} aria-hidden="true" onPointerEnter={onEnter}>
      {src ? <img src={src} alt="" /> : <canvas ref={ref} />}
      {src ? null : <span className="heroart__visor" style={visorStyle} />}
      <div className="heroart__scan" />
    </div>
  );
}
