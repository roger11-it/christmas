import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

export interface FxHandle {
  burst: (x: number, y: number, count?: number) => void;
  heart: () => void;
  release: () => void;
  show: (count: number) => void;
}

interface Particle {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  g?: number;
  t?: number;
  life: number;
  s: number;
  c: string;
}

interface Flake {
  x: number;
  y: number;
  r: number;
  p: number;
  gold: boolean;
}

const COLORS = ['#ff5c85', '#ff9db2', '#ffd27a', '#fff', '#e8324f'];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = () => COLORS[(Math.random() * COLORS.length) | 0];

export const AtmosphereCanvases = forwardRef<FxHandle, { reduced: boolean; locked: boolean }>(
  function AtmosphereCanvases({ reduced, locked }, ref) {
    const snowRef = useRef<HTMLCanvasElement | null>(null);
    const fxRef = useRef<HTMLCanvasElement | null>(null);
    const lockedRef = useRef(locked);
    const particlesRef = useRef<Particle[]>([]);
    const sizeRef = useRef({ w: 0, h: 0 });
    const timersRef = useRef<number[]>([]);

    useEffect(() => {
      lockedRef.current = locked;
    }, [locked]);

    useImperativeHandle(
      ref,
      () => ({
        burst(x: number, y: number, n = 30) {
          if (reduced) return;
          const c = pick();
          for (let i = 0; i < n; i++) {
            const a = rnd(0, 6.3);
            const v = rnd(1, 6);
            particlesRef.current.push({
              x,
              y,
              vx: Math.cos(a) * v,
              vy: Math.sin(a) * v,
              g: 0.06,
              life: rnd(50, 100),
              s: rnd(3, 9),
              c: i % 3 ? c : pick(),
            });
          }
        },
        heart() {
          if (reduced) return;
          if (particlesRef.current.some((p) => p.t !== undefined)) return;
          const { w, h } = sizeRef.current;
          for (let i = 0; i < 110; i++) {
            particlesRef.current.push({
              x: rnd(0, w || window.innerWidth),
              y: rnd(0, h || window.innerHeight),
              t: (i / 110) * 6.283,
              life: 1e9,
              s: rnd(5, 10),
              c: COLORS[i % 2 ? 0 : 1],
            });
          }
        },
        release() {
          if (reduced) return;
          const { w, h } = sizeRef.current;
          for (const p of particlesRef.current) {
            if (p.t !== undefined) {
              p.vx = (p.x - w / 2) / 28 + rnd(-1, 1);
              p.vy = (p.y - h / 2) / 28 + rnd(-2, 1);
              p.g = 0.07;
              p.life = rnd(50, 110);
              delete p.t;
            }
          }
        },
        show(n: number) {
          if (reduced) return;
          for (let i = 0; i < n; i++) {
            const id = window.setTimeout(() => {
              const { w, h } = sizeRef.current;
              const c = pick();
              const bx = rnd(0.12, 0.88) * w;
              const by = rnd(0.1, 0.55) * h;
              for (let j = 0; j < 55; j++) {
                const a = rnd(0, 6.3);
                const v = rnd(1, 6);
                particlesRef.current.push({
                  x: bx,
                  y: by,
                  vx: Math.cos(a) * v,
                  vy: Math.sin(a) * v,
                  g: 0.06,
                  life: rnd(50, 100),
                  s: rnd(3, 9),
                  c: j % 3 ? c : pick(),
                });
              }
            }, i * 380);
            timersRef.current.push(id);
          }
        },
      }),
      [reduced],
    );

    // Hearts & fireworks canvas
    useEffect(() => {
      if (reduced) return;
      const cv = fxRef.current;
      if (!cv) return;
      const g = cv.getContext('2d');
      if (!g) return;

      const resize = () => {
        const d = Math.min(window.devicePixelRatio || 1, 2);
        const w = window.innerWidth;
        const h = window.innerHeight;
        sizeRef.current = { w, h };
        cv.width = w * d;
        cv.height = h * d;
        g.setTransform(d, 0, 0, d, 0, 0);
      };
      resize();
      window.addEventListener('resize', resize);

      let last = performance.now();
      let rafId = 0;

      const draw = (now: number) => {
        const k = Math.min(3, Math.max(0.1, (now - last) / 16.7));
        last = now;
        const { w, h } = sizeRef.current;
        g.clearRect(0, 0, w, h);

        if (lockedRef.current && Math.random() < 0.09) {
          particlesRef.current.push({
            x: rnd(0, w),
            y: h + 15,
            vx: rnd(-0.4, 0.4),
            vy: rnd(-2.4, -1),
            g: 0,
            life: rnd(200, 360),
            s: rnd(6, 16),
            c: pick(),
          });
        }

        const beat = 1 + 0.05 * Math.max(0, Math.sin(now / 180));
        const z = (Math.min(w * 0.46, h * 0.36) / 16) * beat;

        particlesRef.current = particlesRef.current.filter((p) => {
          if (p.t !== undefined) {
            const q = Math.sin(p.t);
            p.x += (w / 2 + 16 * q * q * q * z - p.x) * 0.05 * k;
            p.y +=
              (h / 2 -
                (13 * Math.cos(p.t) -
                  5 * Math.cos(2 * p.t) -
                  2 * Math.cos(3 * p.t) -
                  Math.cos(4 * p.t)) *
                  z -
                p.y) *
              0.05 *
              k;
          } else {
            p.vy = (p.vy ?? 0) + (p.g ?? 0) * k;
            p.x += (p.vx ?? 0) * k;
            p.y += p.vy * k;
            p.life -= k;
          }
          if (p.life <= 0) return false;
          const r = p.s;
          g.globalAlpha = Math.min(1, p.life / 40);
          g.fillStyle = p.c;
          g.beginPath();
          g.moveTo(p.x, p.y + r);
          g.bezierCurveTo(p.x - r * 1.7, p.y - r * 0.2, p.x - r * 0.7, p.y - r * 1.3, p.x, p.y - r * 0.4);
          g.bezierCurveTo(p.x + r * 0.7, p.y - r * 1.3, p.x + r * 1.7, p.y - r * 0.2, p.x, p.y + r);
          g.fill();
          return true;
        });

        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);

      const onPointerDown = (e: PointerEvent) => {
        if (!lockedRef.current) return;
        const c = pick();
        for (let i = 0; i < 22; i++) {
          const a = rnd(0, 6.3);
          const v = rnd(1, 6);
          particlesRef.current.push({
            x: e.clientX,
            y: e.clientY,
            vx: Math.cos(a) * v,
            vy: Math.sin(a) * v,
            g: 0.06,
            life: rnd(50, 100),
            s: rnd(3, 9),
            c: i % 3 ? c : pick(),
          });
        }
      };
      window.addEventListener('pointerdown', onPointerDown);

      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resize);
        window.removeEventListener('pointerdown', onPointerDown);
        timersRef.current.forEach((id) => window.clearTimeout(id));
        timersRef.current = [];
      };
    }, [reduced]);

    // Snow & golden dust canvas
    useEffect(() => {
      if (reduced) return;
      const cv = snowRef.current;
      if (!cv) return;
      const g = cv.getContext('2d');
      if (!g) return;

      let w = 0;
      let h = 0;
      let flakes: Flake[] = [];

      const resize = () => {
        const d = Math.min(window.devicePixelRatio || 1, 2);
        const nw = window.innerWidth;
        const changed = nw !== w;
        w = nw;
        h = window.innerHeight;
        cv.width = w * d;
        cv.height = h * d;
        g.setTransform(d, 0, 0, d, 0, 0);
        if (changed) {
          flakes = Array.from({ length: Math.min(90, Math.round(w / 9)) }, (_, i) => ({
            x: Math.random() * w,
            y: Math.random() * h,
            r: Math.random() * 1.8 + 0.6,
            p: Math.random() * 6.3,
            gold: i % 3 === 0,
          }));
        }
      };
      resize();
      window.addEventListener('resize', resize);

      let prev = performance.now();
      let rafId = 0;

      const draw = (t: number) => {
        const k = Math.min(50, Math.max(0, t - prev)) / 16.7;
        prev = t;
        g.clearRect(0, 0, w, h);
        for (const f of flakes) {
          f.p += 0.012 * k;
          f.x += Math.sin(f.p) * 0.3 * k;
          f.y += (f.gold ? -0.18 : f.r * 0.3) * k;
          if (f.y > h + 5) f.y = -5;
          if (f.y < -5) f.y = h + 5;
          g.globalAlpha = f.gold ? 0.35 + 0.35 * Math.sin(f.p * 3) : 0.55;
          g.fillStyle = f.gold ? '#F6D69B' : '#FFF8EC';
          g.beginPath();
          g.arc(f.x, f.y, f.gold ? f.r * 0.8 : f.r, 0, 6.3);
          g.fill();
        }
        rafId = requestAnimationFrame(draw);
      };
      rafId = requestAnimationFrame(draw);

      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resize);
      };
    }, [reduced]);

    return (
      <>
        <canvas ref={snowRef} id="snow" aria-hidden="true" />
        <div id="vignette" aria-hidden="true" />
        <div id="grain" aria-hidden="true" />
        <canvas ref={fxRef} id="fx" aria-hidden="true" />
      </>
    );
  },
);
