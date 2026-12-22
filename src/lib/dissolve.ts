/**
 * "Made of light" dissolve effect on a full-screen 2D canvas overlay.
 * A burning edge eats an element from the bottom up while aurora-colored particles rise away.
 */

interface DissolveOptions {
  count?: number;
  duration?: number;
  colors?: string[];
  rise?: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ay: number;
  drag: number;
  turb: number;
  seed: number;
  life: number;
  age: number;
  size: number;
  color: string;
}

const DEFAULT_COLORS = ['#5ef2c0', '#7fd2ff', '#b79bff', '#ff5c8a'];
const sprites = new Map<string, HTMLCanvasElement>();
let cancelActive: (() => void) | null = null;

const hex = (color: string) => (/^#[0-9a-f]{6}$/i.test(color) ? color : '#ffffff');
const pick = (colors: string[]) => colors[Math.floor(Math.random() * colors.length)];

function sprite(color: string): HTMLCanvasElement {
  const cached = sprites.get(color);
  if (cached) return cached;
  const el = document.createElement('canvas');
  el.width = el.height = 32;
  const g = el.getContext('2d');
  if (g) {
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, '#ffffff');
    gr.addColorStop(0.18, color);
    gr.addColorStop(0.5, `${color}55`);
    gr.addColorStop(1, `${color}00`);
    g.fillStyle = gr;
    g.fillRect(0, 0, 32, 32);
  }
  sprites.set(color, el);
  return el;
}

function setMask(el: HTMLElement, css: string) {
  el.style.maskImage = css;
  el.style.webkitMaskImage = css;
}

/** Stops a dissolve that is still running and removes its overlay. */
export function cancelDissolve(): void {
  cancelActive?.();
}

/**
 * Dissolves `el`: a glowing scan line burns the element from the bottom up and emits
 * rising particles. Resolves when the element is fully gone; leftover particles finish on their own.
 */
export function dissolve(el: HTMLElement, options: DissolveOptions = {}): Promise<void> {
  const count = options.count ?? 1800;
  const duration = options.duration ?? 1.5;
  const rise = options.rise ?? 520;
  const colors = (options.colors ?? DEFAULT_COLORS).map(hex);
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  cancelDissolve();
  if (reduce) {
    setMask(el, 'linear-gradient(transparent 0 0)');
    return Promise.resolve();
  }

  const rect = el.getBoundingClientRect();
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:80';
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.remove();
    return Promise.resolve();
  }

  let dpr = 1;
  const size = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.round(window.innerWidth * dpr));
    canvas.height = Math.max(1, Math.round(window.innerHeight * dpr));
  };
  size();
  window.addEventListener('resize', size);

  const parts: Particle[] = [];
  let raf = 0;
  let last = performance.now();
  let edgeOn = true;
  let edgeP = 1;
  let cancelled = false;

  return new Promise<void>((resolve) => {
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const finish = () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', size);
      canvas.remove();
      if (cancelActive === cancel) cancelActive = null;
      settle();
    };

    const cancel = () => {
      if (cancelled) return;
      cancelled = true;
      setMask(el, '');
      finish();
    };
    cancelActive = cancel;

    const spawn = (y: number, want: number, emitted: { n: number }) => {
      for (; emitted.n < want; emitted.n += 1) {
        parts.push({
          x: rect.left + Math.random() * rect.width,
          y: y + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 120,
          vy: -rise * (0.3 + Math.random() * 0.9),
          ay: -rise * 0.55,
          drag: 0.6,
          turb: 90,
          seed: Math.random() * 9,
          life: 1.3 + Math.random() * 1.6,
          age: 0,
          size: 1 + Math.random() * 2.2,
          color: pick(colors),
        });
      }
    };

    const emitted = { n: 0 };
    const t0 = performance.now();

    const drawEdge = (y: number, T: number) => {
      const w = rect.width + 40;
      const left = rect.left - 20;
      const gr = ctx.createLinearGradient(left, 0, left + w, 0);
      gr.addColorStop(0, `${colors[0]}00`);
      gr.addColorStop(0.2, colors[0]);
      gr.addColorStop(0.5, '#ffffff');
      gr.addColorStop(0.8, colors[colors.length - 1]);
      gr.addColorStop(1, `${colors[colors.length - 1]}00`);
      ctx.fillStyle = gr;
      ctx.globalAlpha = 0.9;
      ctx.fillRect(left, y - 1, w, 2);
      ctx.globalAlpha = 0.28;
      ctx.fillRect(left, y - 7, w, 14);
      ctx.globalAlpha = 0.1;
      ctx.fillRect(left, y - 22, w, 44);
      ctx.globalAlpha = 1;
      for (let i = 0; i < 6; i += 1) {
        const x = rect.left + ((((i * 0.173 + T * 0.37 * (i % 2 ? 1 : -1)) % 1) + 1) % 1) * rect.width;
        ctx.drawImage(sprite(colors[i % colors.length]), x - 14, y - 14, 28, 28);
      }
    };

    const frame = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const T = now / 1000;

      if (edgeOn) {
        const k = Math.min(1, (now - t0) / (duration * 1000));
        const q = k * k * (3 - 2 * k);
        edgeP = 1 - q;
        const e = q * 112;
        setMask(el, `linear-gradient(to top, transparent ${e - 12}%, rgba(0,0,0,.4) ${e - 5}%, #000 ${e}%)`);
        spawn(rect.top + rect.height * edgeP, Math.floor(count * q), emitted);
        if (k >= 1) {
          edgeOn = false;
          settle();
        }
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'lighter';

      if (edgeOn) drawEdge(rect.top + rect.height * edgeP, T);

      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const p = parts[i];
        p.age += dt;
        if (p.age >= p.life) {
          parts.splice(i, 1);
          continue;
        }
        p.vx += (Math.sin(p.y * 0.018 + T * 2.6 + p.seed) * p.turb - p.vx * p.drag) * dt;
        p.vy += (p.ay - p.vy * p.drag) * dt;
        const ox = p.x;
        const oy = p.y;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const a = 1 - p.age / p.life;
        const s = p.size * (0.4 + a * 0.8);
        ctx.globalAlpha = Math.min(1, a * 1.4);
        ctx.strokeStyle = `${p.color}88`;
        ctx.lineWidth = s * 0.7;
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02);
        ctx.stroke();
        ctx.drawImage(sprite(p.color), p.x - s * 2, p.y - s * 2, s * 4, s * 4);
        ctx.globalAlpha = 1;
      }

      ctx.globalCompositeOperation = 'source-over';

      if (edgeOn || parts.length > 0) raf = requestAnimationFrame(frame);
      else finish();
    };

    raf = requestAnimationFrame(frame);
  });
}
