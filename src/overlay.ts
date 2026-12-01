// Shared building blocks for the full-screen corner moments.
import gsap from 'gsap';
import { reducedMotion } from './assets';

const ICON_CLOSE = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>';

export class Overlay {
  el: HTMLElement;
  stage: HTMLElement;
  private stepEl: HTMLElement;
  private closeBtn: HTMLButtonElement;
  onClose: (() => void) | null = null;

  constructor(cls: string, chapter: string) {
    this.el = document.createElement('section');
    this.el.className = `overlay ${cls}`;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', chapter);
    this.el.innerHTML = `
      <div class="ov-stage"></div>
      <div class="ov-shade" aria-hidden="true"></div>
      <div class="ov-top">
        <span class="ov-chapter">${chapter}</span>
        <p class="ov-step" aria-live="polite"></p>
        <button class="ov-close" type="button" aria-label="חזרה לבית">${ICON_CLOSE}<span>חזרה לבית</span></button>
      </div>`;
    this.stage = this.el.querySelector('.ov-stage')!;
    this.stepEl = this.el.querySelector('.ov-step')!;
    this.closeBtn = this.el.querySelector('.ov-close')!;
    this.closeBtn.addEventListener('click', () => this.onClose?.());
    document.getElementById('app')!.insertBefore(this.el, document.querySelector('.bar-top'));
  }

  async open() {
    await gsap.fromTo(this.el, { autoAlpha: 0 }, { autoAlpha: 1, duration: reducedMotion ? 0.3 : 0.9, ease: 'power2.inOut' });
  }

  async close() {
    await gsap.to(this.el, { autoAlpha: 0, duration: reducedMotion ? 0.3 : 0.9, ease: 'power2.inOut' });
    this.el.remove();
  }

  /** Instruction pill. Pass '' to hide it. */
  step(text: string) {
    const el = this.stepEl;
    if (!text) {
      gsap.to(el, { autoAlpha: 0, duration: 0.4 });
      return;
    }
    gsap.timeline()
      .to(el, { autoAlpha: 0, y: -6, duration: el.textContent ? 0.25 : 0 })
      .add(() => { el.textContent = text; })
      .fromTo(el, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.5, ease: 'power3.out' });
  }

  hideClose() { gsap.to(this.closeBtn, { autoAlpha: 0, duration: 0.3 }); }
}

/** Full-screen video that resolves when it ends (or after a safety timeout). */
export function playVideo(host: HTMLElement, src: string, poster?: string) {
  const v = document.createElement('video');
  v.className = 'ov-video';
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  if (poster) v.poster = poster;
  v.src = src;
  host.appendChild(v);
  const ended = new Promise<void>((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    v.addEventListener('ended', finish, { once: true });
    v.addEventListener('error', finish, { once: true });
    v.addEventListener('loadedmetadata', () => setTimeout(finish, (v.duration + 2) * 1000), { once: true });
    setTimeout(finish, 15000);
  });
  return { video: v, start: () => v.play().catch(() => undefined), ended };
}

/**
 * Press-and-hold button with a conic progress ring. Resolves when filled.
 * Keyboard: hold Space/Enter.
 */
export function holdButton(opts: { label: string; aria: string; duration?: number; size?: number; onHold?: (holding: boolean) => void; onProgress?: (p: number) => void }) {
  const size = opts.size ?? 104;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'hold';
  b.style.setProperty('--size', size + 'px');
  b.setAttribute('aria-label', opts.aria);
  b.innerHTML = `<span class="hold-ping" aria-hidden="true"></span><span class="hold-ring" aria-hidden="true"></span><span class="hold-face">${opts.label}</span>`;
  const ring = b.querySelector<HTMLElement>('.hold-ring')!;
  const dur = opts.duration ?? 1.2;
  let p = 0;
  let holding = false;
  let raf = 0;
  let last = 0;
  let resolveFn!: () => void;
  const done = new Promise<void>((r) => (resolveFn = r));
  const render = () => ring.style.setProperty('--p', String(p));
  const loop = (t: number) => {
    const dt = last ? (t - last) / 1000 : 0;
    last = t;
    p = holding ? Math.min(1, p + dt / dur) : Math.max(0, p - dt / 0.35);
    render();
    opts.onProgress?.(p);
    if (p >= 1) {
      b.classList.add('complete');
      opts.onHold?.(false);
      resolveFn();
      return;
    }
    if (holding || p > 0) raf = requestAnimationFrame(loop);
    else last = 0;
  };
  // A quick tap also works: it keeps filling on its own (people often click instead of holding).
  let pressedAt = 0;
  let auto = false;
  const set = (h: boolean) => {
    if (b.classList.contains('complete') || holding === h || auto) return;
    if (h) pressedAt = performance.now();
    else if (performance.now() - pressedAt < 350) {
      auto = true;
      return; // stay "holding" until full
    }
    holding = h;
    b.classList.toggle('holding', h);
    opts.onHold?.(h);
    cancelAnimationFrame(raf);
    last = 0;
    raf = requestAnimationFrame(loop);
  };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); set(true); });
  b.addEventListener('pointerup', () => set(false));
  b.addEventListener('pointercancel', () => set(false));
  b.addEventListener('lostpointercapture', () => set(false));
  b.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); set(true); } });
  b.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') set(false); });
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  return { el: b, done };
}

/** A simple tap target that pulses; resolves on click. */
export function tapTarget(label: string, aria: string) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'tap';
  b.setAttribute('aria-label', aria);
  b.innerHTML = `<span class="tap-dot"><span class="hold-ping" aria-hidden="true"></span><span class="tap-core" aria-hidden="true"></span></span><span class="tap-label">${label}</span>`;
  const done = new Promise<void>((r) => b.addEventListener('click', () => r(), { once: true }));
  return { el: b, done };
}

/** "Cover" box: a container with the image's aspect ratio that fills the viewport like object-fit: cover,
 *  so children can be placed with percentages of the image. */
export function coverBox(host: HTMLElement, w: number, h: number) {
  const box = document.createElement('div');
  box.className = 'cover-box';
  host.appendChild(box);
  const fit = () => {
    const s = Math.max(innerWidth / w, innerHeight / h);
    box.style.width = `${w * s}px`;
    box.style.height = `${h * s}px`;
  };
  fit();
  addEventListener('resize', fit);
  return { box, dispose: () => removeEventListener('resize', fit) };
}

export const wait = (s: number) => new Promise<void>((r) => setTimeout(r, s * 1000));
