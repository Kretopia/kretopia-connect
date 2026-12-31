/** The New Year sky: twinkling stars and shells of sparks, painted on one canvas. Decorative only: the clock never depends on it. */
export interface Fireworks {
  /** Paint one frame now (after a theme change, for instance). */
  draw(): void;
  pause(value: boolean): void;
  /** More shells, and a clear space for the greeting instead of the timer. */
  celebrate(value: boolean): void;
  destroy(): void;
}

const TAU = 2 * Math.PI;
const NOOP: Fireworks = { draw() {}, pause() {}, celebrate() {}, destroy() {} };

export function createFireworks(canvas: HTMLCanvasElement, startPaused: boolean): Fireworks {
  const ctx = canvas.getContext("2d");
  const root = document.documentElement;
  const tokens = getComputedStyle(root);
  const palette = [1, 2, 3, 4].map((i) => tokens.getPropertyValue("--k-g-" + i).trim());
  // No canvas (a test browser) or no gradient tokens: the page works without the sky.
  if (!ctx || palette.some((c) => !c)) return NOOP;
  const brush = ctx;

  let paused = startPaused;
  let seed = 2027;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let width = 0;
  let height = 0;
  let frame = 0;
  let previous = 0;
  let elapsed = 0;
  let celebrating = false;

  const stars = Array.from({ length: 460 }, () => ({
    x: random(),
    y: random() * 0.75,
    size: 0.35 + random() ** 3 * 1.15,
    phase: random() * TAU,
  }));
  // A spherical shell of sparks, projected flat. The changing radius models air resistance.
  const sparks = Array.from({ length: 200 }, () => {
    const angle = random() * TAU;
    const radius = Math.sqrt(1 - (random() * 2 - 1) ** 2) * (0.7 + random() * 0.35);
    return {
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius,
      size: random() * 0.95 + 0.55,
      life: 0.65 + random() * 0.55,
      phase: random() * TAU,
      trail: 0.1 + random() * 0.35,
    };
  });

  /** A soft light texture, painted once and reused for every particle. */
  function glow(colour: string, whiteCore: boolean) {
    const image = document.createElement("canvas");
    image.width = image.height = 96;
    const pen = image.getContext("2d")!;
    const falloff = pen.createRadialGradient(48, 48, 0, 48, 48, 48);
    falloff.addColorStop(0, whiteCore ? "white" : colour);
    falloff.addColorStop(0.11, colour);
    falloff.addColorStop(0.36, colour + "55");
    falloff.addColorStop(1, colour + "00");
    pen.fillStyle = falloff;
    pen.fillRect(0, 0, 96, 96);
    return image;
  }
  const lights = palette.map((c) => glow(c, true));
  const halos = palette.map((c) => glow(c, false));

  function light(image: HTMLCanvasElement, x: number, y: number, size: number, opacity: number) {
    brush.globalAlpha = Math.max(0, Math.min(1, opacity));
    brush.drawImage(image, x - size, y - size, size * 2, size * 2);
  }

  function burst(x: number, y: number, radius: number, age: number, colour: number, dark: boolean, count: number) {
    if (age < -0.7 || age > 3.2) return;
    if (age < 0) {
      const rise = y + Math.pow(-age / 0.7, 1.6) * (0.72 * height - y);
      for (let i = 0; i < 14; i++) light(lights[colour], x - i * 0.15, rise + i * 2.6, 7 - i * 0.35, 0.85 - i * 0.06);
      return;
    }
    const strength = Math.max(0, 1 - age / 3.2);
    light(halos[colour], x, y, radius * (0.75 + age * 0.42), strength * (dark ? 0.21 : 0.12));
    light(lights[colour], x, y, radius * 0.4, Math.exp(-age * 6));
    const size = Math.min(1.3, Math.max(0.78, radius / 152));
    const reach = (t: number) => radius * (1 - Math.exp(-2.25 * t));
    const drop = (t: number) => radius * 0.105 * t * t;

    for (let i = 0; i < count; i++) {
      const spark = sparks[i];
      const remaining = 1 - age / (2.7 * spark.life);
      if (remaining <= 0) continue;
      const tint = i % 5 === 0 ? (colour + 1) % palette.length : colour;
      const alpha = Math.min(1, remaining * 1.75) * (0.8 + 0.2 * Math.sin(spark.phase + age * 11));
      const endX = x + reach(age) * spark.x;
      const endY = y + reach(age) * spark.y + drop(age);
      const start = Math.max(0, age - spark.trail);
      const mid = start + (age - start) * 0.5;
      brush.strokeStyle = palette[tint];
      brush.globalAlpha = alpha * 0.62;
      brush.lineWidth = spark.size * size * 0.8;
      brush.beginPath();
      brush.moveTo(x + reach(start) * spark.x, y + reach(start) * spark.y + drop(start));
      brush.quadraticCurveTo(x + reach(mid) * spark.x, y + reach(mid) * spark.y + drop(mid), endX, endY);
      brush.stroke();
      light(lights[tint], endX, endY, spark.size * size * 4.2, alpha);
      brush.globalAlpha = alpha;
      brush.fillStyle = dark ? "white" : palette[tint];
      brush.fillRect(endX - 0.5, endY - 0.5, spark.size * size, spark.size * size);
      if (i % 3 === 0) light(lights[tint], x + reach(start) * spark.x, y + reach(start) * spark.y + drop(start), 2.5, alpha * 0.65);
    }
  }

  function draw() {
    const dark = root.classList.contains("dark");
    const tall = width < height * 0.96;
    brush.clearRect(0, 0, width, height);
    brush.fillStyle = dark ? "white" : palette[0];
    for (const star of stars) {
      const opacity = 0.39 + 0.2 * Math.sin(star.phase + elapsed * 0.78);
      brush.globalAlpha = opacity * (dark ? 1 : 0.5);
      brush.fillRect(width * star.x, height * star.y, star.size, star.size);
    }
    brush.globalCompositeOperation = dark ? "lighter" : "source-over";
    const radius = Math.min(width * (tall ? 0.21 : 0.135), height * (tall ? 0.12 : 0.172));
    function fire(x: number, y: number, scale: number, delay: number, colour: number, period: number) {
      const time = elapsed + delay + period;
      const age = ((time + 0.7) % period) - 0.7;
      const change = Math.floor((time + 0.7) / period) - 1;
      const tint = (colour + change * 3 + 4) % 4;
      const drift = Math.sin(change * 2.2) * 0.025;
      burst((x + drift) * width, y * height, radius * scale, age, tint, dark, scale < 0.72 ? 85 : 180);
    }
    fire(tall ? 0.19 : 0.115, tall ? 0.2 : 0.237, 1, 0.83, 1, 5.5);
    fire(tall ? 0.84 : 0.891, tall ? 0.22 : 0.235, 0.84, 0.58, 3, 6.2);
    fire(tall ? 0.78 : 0.94, tall ? 0.63 : 0.6, 0.56, -1.74, 2, 5.5);
    fire(tall ? 0.16 : 0.06, tall ? 0.6 : 0.618, 0.66, -2.86, 3, 6.2);
    if (celebrating) {
      fire(0.36, 0.15, 0.62, 0.38, 3, 3.9);
      fire(tall ? 0.87 : 0.77, 0.57, 0.94, 0.22, 1, 4.1);
      fire(tall ? 0.11 : 0.21, 0.53, 0.72, 1.12, 2, 4.2);
      fire(0.65, 0.13, 0.74, -0.32, 0, 4.7);
    }
    brush.globalCompositeOperation = "source-over";
    brush.globalAlpha = 1;
  }

  function resize() {
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    brush.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw();
  }

  function animate(now: number) {
    // 30 frames a second is plenty for a backdrop.
    if (now - previous >= 1000 / 30 - 1) {
      elapsed += Math.min(0.1, (now - previous) / 1000);
      previous = now;
      draw();
    }
    frame = requestAnimationFrame(animate);
  }

  function schedule() {
    cancelAnimationFrame(frame);
    if (paused || document.hidden) return;
    previous = performance.now();
    frame = requestAnimationFrame(animate);
  }

  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", schedule);
  resize();
  schedule();

  return {
    draw,
    pause(value) {
      paused = value;
      schedule();
    },
    celebrate(value) {
      if (celebrating === value) return;
      celebrating = value;
      elapsed = 0;
      draw();
    },
    destroy() {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", schedule);
    },
  };
}
