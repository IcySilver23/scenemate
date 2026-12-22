import { useEffect, useRef } from 'react';

interface AuroraBackdropProps {
  /** Increment to send one pulse up the sky. */
  pulse?: number;
  /** Increment to start a red storm. */
  errorTick?: number;
  /** Increment to start a bright flood. */
  successTick?: number;
  className?: string;
}

interface Beam {
  x: number;
  born: number;
}

const STORM_MS = 1900;
const FLOOD_MS = 1700;
const BEAM_MS = 1050;

function seededStars() {
  const stars: { x: number; y: number; r: number; tw: number; phase: number }[] = [];
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 90; i += 1) {
    stars.push({ x: rand(), y: rand() * 0.68, r: 0.4 + rand() * 1.1, tw: 0.5 + rand() * 1.5, phase: rand() * Math.PI * 2 });
  }
  return stars;
}

const STARS = seededStars();

const RIBBONS = [
  { base: 0.2, amp: 0.055, len: 0.36, color: [80, 255, 175], speed: 0.24, freq: 1.5, phase: 0.4 },
  { base: 0.3, amp: 0.05, len: 0.3, color: [95, 210, 255], speed: 0.18, freq: 2.1, phase: 1.9 },
  { base: 0.15, amp: 0.045, len: 0.25, color: [165, 125, 255], speed: 0.21, freq: 1.2, phase: 3.2 },
] as const;

function ridgeY(u: number, seed: number) {
  return (
    Math.sin(u * 9.3 + seed) * 0.5 +
    Math.sin(u * 21.7 + seed * 1.7) * 0.28 +
    Math.sin(u * 43.1 + seed * 2.3) * 0.12
  );
}

/**
 * Canvas backdrop for the sign-in card: an aurora sky over snowy mountains.
 * Each key press sends a light beam up, a failed attempt turns the sky red, and a
 * successful attempt floods it with light. Static when reduced motion is on.
 */
export function AuroraBackdrop({ pulse = 0, errorTick = 0, successTick = 0, className = '' }: AuroraBackdropProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const beamsRef = useRef<Beam[]>([]);
  const stormRef = useRef(0);
  const floodRef = useRef(0);
  const lastPulseRef = useRef(0);

  useEffect(() => {
    if (pulse === lastPulseRef.current) return;
    lastPulseRef.current = pulse;
    if (pulse <= 0) return;
    const pseudo = Math.abs(Math.sin(pulse * 12.9898) * 43758.5453) % 1;
    beamsRef.current.push({ x: 0.5 + (pseudo - 0.5) * 0.46, born: performance.now() });
    if (beamsRef.current.length > 16) beamsRef.current.splice(0, beamsRef.current.length - 16);
  }, [pulse]);

  useEffect(() => {
    if (errorTick > 0) stormRef.current = performance.now();
  }, [errorTick]);

  useEffect(() => {
    if (successTick > 0) floodRef.current = performance.now();
  }, [successTick]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const start = performance.now();
    let raf = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      if (w !== width || h !== height || nextDpr !== dpr) {
        width = w;
        height = h;
        dpr = nextDpr;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
    };

    const draw = (now: number) => {
      resize();
      if (!width || !height) return;

      const t = reduced ? 0 : (now - start) / 1000;
      const stormAge = stormRef.current ? now - stormRef.current : Infinity;
      const floodAge = floodRef.current ? now - floodRef.current : Infinity;
      const storm = stormAge < STORM_MS ? 1 - stormAge / STORM_MS : 0;
      const flood = floodAge < FLOOD_MS ? 1 - floodAge / FLOOD_MS : 0;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';

      // Night sky.
      const sky = ctx.createLinearGradient(0, 0, 0, height);
      sky.addColorStop(0, '#050814');
      sky.addColorStop(0.45, '#0a1228');
      sky.addColorStop(1, '#0a1020');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, width, height);

      // Stars.
      for (const s of STARS) {
        const a = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.tw + s.phase));
        ctx.fillStyle = `rgba(210,228,255,${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x * width, s.y * height, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Aurora curtains.
      ctx.globalCompositeOperation = 'lighter';
      const boost = 1 + flood * 0.9;
      const step = 7;
      for (const ribbon of RIBBONS) {
        const [cr, cg, cb] = ribbon.color;
        const r = Math.round(cr + (255 - cr) * (storm * 0.85));
        const g = Math.round(cg + (70 - cg) * (storm * 0.85));
        const b = Math.round(cb + (80 - cb) * (storm * 0.85));
        for (let x = 0; x < width; x += step) {
          const u = x / width;
          const y0 =
            height * ribbon.base +
            Math.sin(u * ribbon.freq * Math.PI * 2 + ribbon.phase + t * ribbon.speed) * height * ribbon.amp +
            Math.sin(u * 5.3 + ribbon.phase * 2 + t * 0.35) * height * 0.018;
          const colH = height * ribbon.len * (0.8 + 0.2 * Math.sin(u * 4.2 + t * 0.45 + ribbon.phase));
          const shimmer = 0.55 + 0.45 * Math.sin(u * 6.1 + t * 0.7 + ribbon.phase * 1.4);
          const alpha = Math.max(0, 0.42 * shimmer * boost * (1 - storm * 0.55));
          const grad = ctx.createLinearGradient(0, y0, 0, y0 + colH);
          grad.addColorStop(0, `rgba(${r},${g},${b},0)`);
          grad.addColorStop(0.16, `rgba(${r},${g},${b},${alpha.toFixed(3)})`);
          grad.addColorStop(0.55, `rgba(${r},${g},${b},${(alpha * 0.4).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
          ctx.fillStyle = grad;
          ctx.fillRect(x, y0, step + 1, colH);
        }
      }

      // Key press beams.
      if (!reduced) {
        const horizon = height * 0.8;
        beamsRef.current = beamsRef.current.filter((beam) => now - beam.born < BEAM_MS);
        for (const beam of beamsRef.current) {
          const p = Math.min(1, (now - beam.born) / BEAM_MS);
          const bx = beam.x * width;
          const top = horizon - height * (0.25 + 0.55 * p);
          const fade = Math.min(1, p * 8) * (1 - p);
          const bw = width * (0.075 + 0.02 * (1 - p));
          const beamGrad = ctx.createLinearGradient(0, top, 0, horizon);
          beamGrad.addColorStop(0, 'rgba(150,255,235,0)');
          beamGrad.addColorStop(0.5, `rgba(120,245,225,${(0.32 * fade).toFixed(3)})`);
          beamGrad.addColorStop(1, 'rgba(180,255,240,0)');
          ctx.fillStyle = beamGrad;
          ctx.beginPath();
          ctx.ellipse(bx, (top + horizon) / 2, bw, (horizon - top) / 2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = `rgba(210,255,248,${(0.55 * fade).toFixed(3)})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(bx, horizon);
          ctx.lineTo(bx, top);
          ctx.stroke();
          const glow = ctx.createRadialGradient(bx, horizon, 0, bx, horizon, width * 0.07);
          glow.addColorStop(0, `rgba(180,255,245,${(0.5 * fade).toFixed(3)})`);
          glow.addColorStop(1, 'rgba(180,255,245,0)');
          ctx.fillStyle = glow;
          ctx.fillRect(bx - width * 0.08, horizon - width * 0.08, width * 0.16, width * 0.16);
        }
      }

      // Snowy mountains.
      ctx.globalCompositeOperation = 'source-over';
      const drawRidge = (base: number, amp: number, seed: number, fill: string, snow: string) => {
        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let x = 0; x <= width; x += 6) {
          const u = x / width;
          ctx.lineTo(x, height * base + ridgeY(u, seed) * height * amp);
        }
        ctx.lineTo(width, height);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.beginPath();
        for (let x = 0; x <= width; x += 6) {
          const u = x / width;
          const y = height * base + ridgeY(u, seed) * height * amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = snow;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      };
      drawRidge(0.7, 0.085, 1.3, '#111c33', 'rgba(190,220,255,0.38)');
      drawRidge(0.8, 0.075, 4.7, '#0a1222', 'rgba(205,230,255,0.5)');
      drawRidge(0.92, 0.055, 8.1, '#060a14', 'rgba(205,230,255,0.28)');

      // Red storm on a failed attempt.
      if (storm > 0 && !reduced) {
        const flicker = 0.6 + 0.4 * Math.sin(t * 42);
        const red = ctx.createRadialGradient(width * 0.5, height * 0.72, 0, width * 0.5, height * 0.72, width * 0.85);
        red.addColorStop(0, `rgba(255,60,72,${(0.6 * storm * flicker).toFixed(3)})`);
        red.addColorStop(0.55, `rgba(190,25,45,${(0.3 * storm * flicker).toFixed(3)})`);
        red.addColorStop(1, 'rgba(80,0,10,0)');
        ctx.fillStyle = red;
        ctx.fillRect(0, 0, width, height);
      }

      // Bright flood on success.
      if (flood > 0 && !reduced) {
        const white = flood > 0.82 ? (flood - 0.82) / 0.18 : 0;
        const bright = ctx.createRadialGradient(width / 2, height * 0.55, 0, width / 2, height * 0.55, width * 0.9);
        bright.addColorStop(0, `rgba(190,255,240,${(0.55 * flood).toFixed(3)})`);
        bright.addColorStop(0.5, `rgba(95,255,200,${(0.3 * flood).toFixed(3)})`);
        bright.addColorStop(1, 'rgba(40,180,150,0)');
        ctx.fillStyle = bright;
        ctx.fillRect(0, 0, width, height);
        if (white > 0) {
          ctx.fillStyle = `rgba(255,255,255,${(white * 0.55).toFixed(3)})`;
          ctx.fillRect(0, 0, width, height);
        }
      }
    };

    const frame = (now: number) => {
      draw(now);
      if (!reduced) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const onResize = () => {
      resize();
      if (reduced) draw(performance.now());
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className={`pointer-events-none absolute inset-0 h-full w-full ${className}`} />;
}
