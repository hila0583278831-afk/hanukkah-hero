// Kitchen (נ): hold the dough -> it rises -> it fries in the pot (sizzle, bubbles, steam, glow)
// -> sufganiyot land on the table -> tap the sieve -> powdered sugar snows and settles into נ.
import gsap from 'gsap';
import { ASSETS, reducedMotion } from '../assets';
import { audio } from '../audio';
import { Overlay, coverBox, holdButton, tapTarget, wait } from '../overlay';

const IMG_W = 1920, IMG_H = 1072;
// points of interest in the kitchen still (fractions of the image)
const DOUGH = { x: 0.772, y: 0.535 };
const POT = { x: 0.2, y: 0.45 };
const SIEVE = { x: 0.735, y: 0.78 };
const DONUTS = [
  { x: 0.40, y: 0.84, s: 1.05 }, { x: 0.50, y: 0.88, s: 1.15 }, { x: 0.47, y: 0.78, s: 0.9 },
  { x: 0.87, y: 0.78, s: 0.95 }, { x: 0.92, y: 0.86, s: 1.1 }, { x: 0.58, y: 0.82, s: 1.0 },
];

/** Paint one sufganiya (jam doughnut, powdered) on a canvas. */
function drawSufganiya(size: number) {
  const c = document.createElement('canvas');
  const dpr = Math.min(2, devicePixelRatio);
  c.width = c.height = Math.round(size * dpr);
  const g = c.getContext('2d')!;
  g.scale(dpr, dpr);
  const cx = size / 2, cy = size * 0.55, rx = size * 0.44, ry = size * 0.33;
  // contact shadow
  const sh = g.createRadialGradient(cx, cy + ry * 0.75, 2, cx, cy + ry * 0.75, rx * 1.1);
  sh.addColorStop(0, 'rgba(0,0,0,.55)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sh;
  g.beginPath(); g.ellipse(cx, cy + ry * 0.75, rx * 1.1, ry * 0.45, 0, 0, Math.PI * 2); g.fill();
  // body
  const body = g.createRadialGradient(cx - rx * 0.25, cy - ry * 0.55, rx * 0.1, cx, cy, rx * 1.05);
  body.addColorStop(0, '#f2b45a'); body.addColorStop(0.4, '#c46e22'); body.addColorStop(0.8, '#7f3c0e'); body.addColorStop(1, '#4a2206');
  g.fillStyle = body;
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.fill();
  // pale fried band around the waist
  g.save();
  g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.clip();
  const band = g.createLinearGradient(0, cy + ry * 0.15, 0, cy + ry * 0.55);
  band.addColorStop(0, 'rgba(255,226,170,0)'); band.addColorStop(0.5, 'rgba(255,226,170,.55)'); band.addColorStop(1, 'rgba(255,226,170,0)');
  g.fillStyle = band;
  g.fillRect(0, cy + ry * 0.1, size, ry * 0.5);
  // powdered sugar specks on the dome
  for (let i = 0; i < 180; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.85;
    const px = cx + Math.cos(a) * rx * r, py = cy - ry * 0.35 + Math.sin(a) * ry * r * 0.6;
    if (py > cy) continue;
    g.fillStyle = `rgba(255,252,245,${0.25 + Math.random() * 0.5})`;
    g.fillRect(px, py, 1 + Math.random() * 1.4, 1 + Math.random() * 1.4);
  }
  g.restore();
  // jam dollop
  const jx = cx + rx * 0.05, jy = cy - ry * 0.48;
  const jam = g.createRadialGradient(jx - 3, jy - 3, 1, jx, jy, size * 0.1);
  jam.addColorStop(0, '#ff6a5a'); jam.addColorStop(0.35, '#b3121f'); jam.addColorStop(1, '#4a0308');
  g.fillStyle = jam;
  g.beginPath(); g.ellipse(jx, jy, size * 0.09, size * 0.06, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.75)';
  g.beginPath(); g.ellipse(jx - size * 0.03, jy - size * 0.02, size * 0.018, size * 0.01, -0.4, 0, Math.PI * 2); g.fill();
  c.style.width = c.style.height = size + 'px';
  return c;
}

/** Particle layer used for bubbles/steam over the pot and the powdered-sugar snow. */
class Particles {
  canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private raf = 0;
  items: { x: number; y: number; vx: number; vy: number; r: number; a: number; life: number; kind: 'steam' | 'sugar'; tx?: number; ty?: number; settle?: number }[] = [];
  emitSteam: { x: number; y: number; rate: number } | null = null;
  private dpr = Math.min(2, devicePixelRatio);
  constructor(host: HTMLElement) {
    this.canvas.className = 'particles';
    host.appendChild(this.canvas);
    this.resize();
    addEventListener('resize', this.resize);
    let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      this.step(dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  private resize = () => {
    this.canvas.width = innerWidth * this.dpr;
    this.canvas.height = innerHeight * this.dpr;
  };
  dispose() { cancelAnimationFrame(this.raf); removeEventListener('resize', this.resize); }
  private step(dt: number) {
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, innerWidth, innerHeight);
    if (this.emitSteam && !reducedMotion) {
      const n = this.emitSteam.rate * dt + Math.random();
      for (let i = 0; i < Math.floor(n); i++) {
        this.items.push({ kind: 'steam', x: this.emitSteam.x + (Math.random() - 0.5) * 120, y: this.emitSteam.y, vx: (Math.random() - 0.5) * 12, vy: -30 - Math.random() * 40, r: 10 + Math.random() * 18, a: 0, life: 0 });
      }
    }
    this.items = this.items.filter((p) => {
      p.life += dt;
      if (p.kind === 'steam') {
        p.x += p.vx * dt + Math.sin(p.life * 2 + p.r) * 0.4;
        p.y += p.vy * dt;
        p.r += dt * 14;
        p.a = Math.min(1, p.life * 2) * Math.max(0, 1 - p.life / 2.6) * 0.16;
        const grd = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        grd.addColorStop(0, `rgba(255,236,210,${p.a})`);
        grd.addColorStop(1, 'rgba(255,236,210,0)');
        g.fillStyle = grd;
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
        return p.life < 2.6;
      }
      // sugar: falls, and particles with a target ease into the letter
      if (p.tx != null && p.ty != null && p.settle != null && p.life > p.settle) {
        const k = 1 - Math.pow(0.02, dt);
        p.x += (p.tx - p.x) * k;
        p.y += (p.ty - p.y) * k;
      } else {
        p.vy += 30 * dt;
        p.x += (p.vx + Math.sin(p.life * 3 + p.r * 9) * 14) * dt;
        p.y += p.vy * dt;
      }
      g.fillStyle = `rgba(255,251,242,${p.a})`;
      g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
      return p.tx != null || p.y < innerHeight + 20;
    });
  }
}

/** Sample points inside a glyph rendered with Atzofen Bold. */
function glyphPoints(ch: string, cx: number, cy: number, height: number, count: number) {
  const c = document.createElement('canvas');
  const w = Math.ceil(height * 1.1), h = Math.ceil(height * 1.1);
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${height}px Atzofen, Heebo, sans-serif`;
  g.fillText(ch, w / 2, h / 2 + height * 0.04);
  const data = g.getImageData(0, 0, w, h).data;
  const pts: [number, number][] = [];
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) if (data[(y * w + x) * 4 + 3] > 128) pts.push([x, y]);
  const out: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    const p = pts[(Math.random() * pts.length) | 0];
    out.push([cx - w / 2 + p[0] + Math.random() * 2, cy - h / 2 + p[1] + Math.random() * 2]);
  }
  return out;
}

export async function playKitchen(): Promise<boolean> {
  const ov = new Overlay('ov-kitchen', 'המטבח · מכינים סופגנייה');
  let cancelled = false;
  const cancel = new Promise<void>((r) => (ov.onClose = () => { cancelled = true; r(); }));
  const { box, dispose } = coverBox(ov.stage, IMG_W, IMG_H);
  box.classList.add('kitchen-box');
  box.innerHTML = `
    <img class="k-img" src="${ASSETS.images.kitchen}" alt="מטבח ישן: קערת בצק, סיר שמן על התנור, צנצנת ריבה ומסננת" draggable="false">
    <img class="k-dough" src="${ASSETS.images.kitchen}" alt="" aria-hidden="true" draggable="false">
    <div class="k-glow" aria-hidden="true"></div>
    <div class="k-donuts" aria-hidden="true"></div>`;
  const dough = box.querySelector<HTMLElement>('.k-dough')!;
  const glow = box.querySelector<HTMLElement>('.k-glow')!;
  const donutsLayer = box.querySelector<HTMLElement>('.k-donuts')!;
  const fx = new Particles(ov.stage);
  const at = (p: { x: number; y: number }) => `left:${p.x * 100}%;top:${p.y * 100}%`;
  const place = (el: HTMLElement, p: { x: number; y: number }) => { el.style.left = `${p.x * 100}%`; el.style.top = `${p.y * 100}%`; };

  const kb = reducedMotion ? null : gsap.fromTo(box, { scale: 1.02 }, { scale: 1.1, duration: 22, ease: 'none', transformOrigin: '45% 55%' });
  await ov.open();

  // ---- 1. the dough rises ----
  ov.step('לחצו והחזיקו על הבצק כדי שיתפח');
  const hold = holdButton({
    label: 'לחצו<br>והחזיקו', aria: 'לחצו והחזיקו כדי שהבצק יתפח', duration: 1.8,
    onProgress: (p) => { gsap.set(dough, { scale: 1 + p * 0.2 }); },
  });
  place(hold.el, DOUGH);
  box.appendChild(hold.el);
  await Promise.race([hold.done, cancel]);
  if (cancelled) return cleanup(false);
  ov.hideClose();
  gsap.to(hold.el, { autoAlpha: 0, scale: 0.8, duration: 0.4 });
  gsap.to(dough, { scale: 1.24, duration: 0.5, ease: 'back.out(3)' });
  await wait(0.6);

  // ---- 2. frying ----
  ov.step('מטגנים בשמן…');
  audio.play(ASSETS.audio.oilFry, 0.9);
  gsap.to(dough, { scale: 0.6, opacity: 0, duration: 1.4, ease: 'power2.in' }); // dough goes into the pot
  gsap.to(glow, { opacity: 1, duration: 1.2 });
  const potRect = () => { const r = box.getBoundingClientRect(); return { x: r.left + r.width * POT.x, y: r.top + r.height * POT.y }; };
  fx.emitSteam = { ...potRect(), rate: 26 };
  if (!reducedMotion) gsap.to(box, { scale: 1.16, duration: 2.6, ease: 'power2.inOut', transformOrigin: `${POT.x * 100}% ${POT.y * 100}%` });
  kb?.kill();
  await wait(reducedMotion ? 0.8 : 2.8);

  // ---- 3. sufganiyot land on the table ----
  fx.emitSteam = null;
  gsap.to(glow, { opacity: 0.35, duration: 1.4 });
  if (!reducedMotion) await gsap.to(box, { scale: 1.02, duration: 1.4, ease: 'power2.inOut', transformOrigin: '55% 70%' });
  ov.step('');
  const bw = box.getBoundingClientRect().width;
  DONUTS.forEach((d, i) => {
    const size = bw * 0.085 * d.s;
    const c = drawSufganiya(size);
    c.className = 'sufganiya';
    c.style.cssText += `;${at(d)}`;
    donutsLayer.appendChild(c);
    gsap.fromTo(c, { y: -innerHeight * 0.7, opacity: 0, rotate: (Math.random() - 0.5) * 40 },
      { y: 0, opacity: 1, rotate: 0, duration: reducedMotion ? 0.3 : 0.9, delay: i * 0.12, ease: 'bounce.out' });
  });
  await wait(reducedMotion ? 0.4 : 1.6);

  // ---- 4. powdered sugar ----
  ov.step('עכשיו לחצו על המסננת כדי לפזר אבקת סוכר');
  const tap = tapTarget('אבקת סוכר', 'לחצו על המסננת כדי לפזר אבקת סוכר');
  place(tap.el, SIEVE);
  box.appendChild(tap.el);
  gsap.fromTo(tap.el, { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.5, ease: 'back.out(2)' });
  await tap.done;
  gsap.to(tap.el, { autoAlpha: 0, duration: 0.3 });
  ov.step('');
  gsap.to(box, { filter: 'brightness(.45) blur(2px)', duration: 2.4, delay: 0.8 });

  const h = Math.min(innerHeight * 0.55, innerWidth * 0.6);
  const targets = glyphPoints('נ', innerWidth / 2, innerHeight * 0.47, h, reducedMotion ? 600 : 1600);
  const tStart = 0.9;
  targets.forEach(([tx, ty]) => {
    fx.items.push({ kind: 'sugar', x: Math.random() * innerWidth, y: -Math.random() * innerHeight * 0.6, vx: (Math.random() - 0.5) * 20, vy: 60 + Math.random() * 80, r: 0.8 + Math.random() * 1.6, a: 0.65 + Math.random() * 0.35, life: 0, tx, ty, settle: tStart + Math.random() * 1.2 });
  });
  for (let i = 0; i < (reducedMotion ? 0 : 700); i++) {
    fx.items.push({ kind: 'sugar', x: Math.random() * innerWidth, y: -Math.random() * innerHeight, vx: (Math.random() - 0.5) * 30, vy: 80 + Math.random() * 120, r: 0.7 + Math.random() * 1.5, a: 0.4 + Math.random() * 0.5, life: 0 });
  }
  await wait(reducedMotion ? 1.2 : 3.4);

  // the sugar letter catches the light
  // drawn on a canvas with exactly the same geometry as the sampled glyph, so it sits on the sugar
  const lit = document.createElement('canvas');
  const side = Math.ceil(h * 1.1), pad = Math.ceil(h * 0.5), dprL = Math.min(2, devicePixelRatio);
  lit.width = lit.height = (side + pad * 2) * dprL;
  lit.className = 'sugar-letter';
  Object.assign(lit.style, { width: `${side + pad * 2}px`, height: `${side + pad * 2}px`, left: `${innerWidth / 2 - side / 2 - pad}px`, top: `${innerHeight * 0.47 - side / 2 - pad}px` });
  const lg = lit.getContext('2d')!;
  lg.scale(dprL, dprL);
  lg.textAlign = 'center';
  lg.textBaseline = 'middle';
  lg.font = `700 ${h}px Atzofen, Heebo, sans-serif`;
  const gx = pad + side / 2, gy = pad + side / 2 + h * 0.04;
  for (const [blur, col] of [[90, 'rgba(255,150,50,.6)'], [30, 'rgba(255,200,120,.85)'], [8, 'rgba(255,245,225,.95)']] as const) {
    lg.shadowBlur = blur; lg.shadowColor = col; lg.fillStyle = 'rgba(255,251,240,.92)';
    lg.fillText('נ', gx, gy);
  }
  ov.stage.appendChild(lit);
  const caption = document.createElement('p');
  caption.className = 'ov-caption';
  caption.textContent = 'נ · נמצאה באבקת הסוכר';
  ov.stage.appendChild(caption);
  await gsap.timeline()
    .fromTo(lit, { opacity: 0 }, { opacity: 1, duration: 1.2, ease: 'power2.out' })
    .to(fx.canvas, { opacity: 0.25, duration: 1.2 }, 0.3)
    .fromTo(caption, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.6 }, 0.6)
    .to({}, { duration: 1.4 });
  return cleanup(true);

  async function cleanup(ok: boolean) {
    await ov.close();
    fx.dispose();
    dispose();
    return ok;
  }
}
