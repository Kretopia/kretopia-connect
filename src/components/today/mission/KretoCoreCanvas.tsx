import { useEffect, useRef } from "react";

/**
 * The Kreto core: a holographic orb drawn as a point-sphere in perspective, three orbit rings with a satellite each, and two streams of
 * binary digits. One small 2D canvas, no WebGL and no new dependency. It idles by itself, leans toward the pointer and sends a pulse
 * ring out on a press or a tap.
 *
 * Performance rules, all enforced here: it is only ever imported lazily (see KretoCore.tsx); it draws only while it is on screen and the
 * tab is visible (IntersectionObserver + visibilitychange); the pixel ratio is capped at 1.5; the point count is capped (140 on narrow
 * screens, 220 otherwise) and the digit streams at 16 glyphs; the frame rate is capped near 40 fps.
 */
const FALLBACK = ["#4012F8", "#B01BEA", "#F0307A", "#FF8A3D"];
const MAX_DPR = 1.5;
const FRAME_MS = 25;

interface Pulse { born: number }

export default function KretoCoreCanvas({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const css = getComputedStyle(document.documentElement);
    const palette = [1, 2, 3, 4].map((n, i) => css.getPropertyValue(`--k-g-${n}`).trim() || FALLBACK[i]);
    const narrow = window.matchMedia("(max-width: 639px)").matches;
    const count = narrow ? 140 : 220;

    // Fibonacci sphere: evenly spread points, fixed for the life of the component.
    const points = Array.from({ length: count }, (_, i) => {
      const y = 1 - (i / (count - 1)) * 2;
      const r = Math.sqrt(1 - y * y);
      const t = i * 2.399963229728653;
      return { x: Math.cos(t) * r, y, z: Math.sin(t) * r, c: i % 4 };
    });
    const rings = [
      { tilt: 1.15, spin: 0.8, size: 1.32, phase: 0 },
      { tilt: -0.55, spin: -1.1, size: 1.5, phase: 2 },
      { tilt: 0.1, spin: 0.55, size: 1.68, phase: 4 },
    ];
    const glyphs = Array.from({ length: 16 }, (_, i) => ({ col: i % 2 === 0 ? 0.04 : 0.96, y: Math.random(), speed: 0.05 + Math.random() * 0.07, bit: Math.random() > 0.5 ? "1" : "0", flip: Math.random() * 2 }));

    let w = 0, h = 0, dpr = 1;
    const resize = () => {
      const box = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      w = Math.max(1, Math.round(box.width)); h = Math.max(1, Math.round(box.height));
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Pointer: the orb leans toward it and speeds up a little; a press sends a pulse.
    const lean = { x: 0, y: 0 };
    let leanTo = { x: 0, y: 0 };
    const pulses: Pulse[] = [];
    const move = (e: PointerEvent) => {
      const b = canvas.getBoundingClientRect();
      leanTo = { x: ((e.clientX - b.left) / b.width - 0.5) * 2, y: ((e.clientY - b.top) / b.height - 0.5) * 2 };
    };
    const leave = () => { leanTo = { x: 0, y: 0 }; };
    const down = () => { pulses.push({ born: performance.now() }); if (pulses.length > 3) pulses.shift(); };
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    canvas.addEventListener("pointerdown", down);

    let raf = 0, last = 0, visible = true, onScreen = true, angle = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (now - last < FRAME_MS) return;
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      lean.x += (leanTo.x - lean.x) * 0.08; lean.y += (leanTo.y - lean.y) * 0.08;
      angle += dt * (0.35 + Math.abs(lean.x) * 0.5);
      const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.3;
      ctx.clearRect(0, 0, w, h);

      // soft bloom behind the orb
      const bloom = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 2.2);
      bloom.addColorStop(0, `${palette[1]}55`); bloom.addColorStop(0.5, `${palette[0]}22`); bloom.addColorStop(1, "transparent");
      ctx.fillStyle = bloom; ctx.fillRect(0, 0, w, h);

      // binary streams down both sides
      ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      for (const g of glyphs) {
        g.y += g.speed * dt; g.flip -= dt;
        if (g.flip <= 0) { g.bit = g.bit === "1" ? "0" : "1"; g.flip = 0.4 + Math.random() * 1.6; }
        if (g.y > 1.05) g.y = -0.05;
        const a = Math.max(0, Math.sin(Math.min(Math.max(g.y, 0), 1) * Math.PI)) * 0.85;
        ctx.fillStyle = `${palette[0]}`; ctx.globalAlpha = a;
        ctx.fillText(g.bit, g.col * w, g.y * h);
      }
      ctx.globalAlpha = 1;

      // the point sphere
      const cosY = Math.cos(angle), sinY = Math.sin(angle);
      const tiltX = -0.35 + lean.y * 0.35, cosX = Math.cos(tiltX), sinX = Math.sin(tiltX);
      const proj = points.map((p) => {
        const x1 = p.x * cosY + p.z * sinY, z1 = -p.x * sinY + p.z * cosY;
        const y2 = p.y * cosX - z1 * sinX, z2 = p.y * sinX + z1 * cosX;
        const k = 2.6 / (2.6 + z2);
        return { sx: cx + x1 * R * k, sy: cy + y2 * R * k, z: z2, c: p.c };
      }).sort((a, b) => b.z - a.z);
      for (const p of proj) {
        const depth = (1 - p.z) / 2;
        ctx.globalAlpha = 0.25 + depth * 0.75;
        ctx.fillStyle = palette[p.c];
        ctx.beginPath(); ctx.arc(p.sx, p.sy, 0.9 + depth * 1.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // orbit rings with one satellite each
      rings.forEach((rg, i) => {
        ctx.save();
        ctx.translate(cx, cy); ctx.rotate(rg.tilt + lean.x * 0.12);
        const rx = R * rg.size, ry = rx * (0.28 + i * 0.05);
        ctx.strokeStyle = palette[i + 1]; ctx.globalAlpha = 0.45; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
        const t = now / 1000 * rg.spin + rg.phase;
        ctx.globalAlpha = 1; ctx.fillStyle = palette[i + 1];
        ctx.shadowColor = palette[i + 1]; ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.arc(Math.cos(t) * rx, Math.sin(t) * ry, 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      });

      // pulse rings from a press
      for (let i = pulses.length - 1; i >= 0; i--) {
        const age = (now - pulses[i].born) / 900;
        if (age >= 1) { pulses.splice(i, 1); continue; }
        ctx.strokeStyle = palette[2]; ctx.globalAlpha = (1 - age) * 0.8; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(cx, cy, R * (1 + age * 1.1), 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    };

    const sync = () => {
      const run = visible && onScreen;
      if (run && !raf) { last = 0; raf = requestAnimationFrame(draw); }
      if (!run && raf) { cancelAnimationFrame(raf); raf = 0; }
    };
    const io = new IntersectionObserver(([e]) => { onScreen = !!e?.isIntersecting; sync(); }, { threshold: 0.01 });
    io.observe(canvas);
    const vis = () => { visible = document.visibilityState === "visible"; sync(); };
    document.addEventListener("visibilitychange", vis);
    sync();

    return () => {
      cancelAnimationFrame(raf); raf = 0;
      io.disconnect(); ro.disconnect();
      document.removeEventListener("visibilitychange", vis);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("pointerdown", down);
    };
  }, []);

  return <canvas ref={ref} role="img" aria-label="Kreto, a holographic core with orbiting rings" className={className} style={{ touchAction: "pan-y" }} />;
}
