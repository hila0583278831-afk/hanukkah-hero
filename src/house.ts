// House + cave scenes: hotspots projected onto the panorama, the letters HUD, onboarding,
// an edge arrow toward the next hotspot, and the letter reveal.
import gsap from 'gsap';
import { audio } from './audio';
import { reducedMotion } from './assets';
import { holdButton } from './overlay';
import type { View as Panorama } from './panorama';

export type LetterId = 'kitchen' | 'table' | 'drawer' | 'cave';
export type SceneId = 'house' | 'cave';
type SpotKind = 'letter' | 'link' | 'locked' | 'hold';
interface Spot {
  id: string;
  scene: SceneId;
  kind: SpotKind;
  u: number;
  v: number;
  label: string;
  short: string;
  ch?: string;
  text?: string;
  el?: HTMLElement;
}

export const SPOTS: Spot[] = [
  { id: 'kitchen', scene: 'house', kind: 'letter', u: 0.127, v: 0.645, ch: 'נ', label: 'המטבח · מכינים סופגנייה', short: 'המטבח', text: 'נ · נמצאה באבקת הסוכר' },
  { id: 'table', scene: 'house', kind: 'letter', u: 0.371, v: 0.615, ch: 'ה', label: 'השולחן · סובבו את הסביבון', short: 'הסביבון', text: 'ה · הסביבון נפל על ה' },
  { id: 'drawer', scene: 'house', kind: 'letter', u: 0.625, v: 0.586, ch: 'פ', label: 'המגירה · דמי חנוכה', short: 'המגירה', text: 'פ · מוטבעת על מטבע הזהב' },
  { id: 'trap', scene: 'house', kind: 'link', u: 0.771, v: 0.781, label: 'הדלת ברצפה · רדו למטה', short: 'הדלת ברצפה' },
  { id: 'window', scene: 'house', kind: 'locked', u: 0.913, v: 0.498, label: 'החלון · נפתח בסוף', short: 'החלון' },
  { id: 'jar', scene: 'cave', kind: 'hold', u: 0.273, v: 0.459, label: 'פך אחד. חותם שלם.', short: 'פך השמן' },
];

// HUD order, right-to-left: נ ג ה פ
const SLOTS: [string, LetterId][] = [['נ', 'kitchen'], ['ג', 'cave'], ['ה', 'table'], ['פ', 'drawer']];

const ICON_DOWN = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFE2A8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M6 13l6 6 6-6"/></svg>';
const ICON_LOCK = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#E8D2A6" stroke-width="1.6" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
const ICON_SOUND = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFE2A8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
const ICON_MUTED = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFE2A8" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H3v6h3l5 4z"/><path d="M16 9l5 6"/><path d="M21 9l-5 6"/></svg>';
const ICON_DRAG = '<svg aria-hidden="true" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10"/><path d="M12 10V4.5a1.5 1.5 0 0 1 3 0V10"/><path d="M15 10V6.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L3.5 13a1.5 1.5 0 0 1 2.4-1.8L9 14"/></svg>';
const ICON_TAP = '<svg aria-hidden="true" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7" opacity=".55"/><circle cx="12" cy="12" r="10.5" opacity=".25"/></svg>';

export interface HouseHooks {
  playCorner?: (id: LetterId) => Promise<boolean>;
  onTrapdoor?: () => unknown;
  onJar?: () => unknown;
  onWindow?: () => void;
  onSkip?: () => void;
}

export class House {
  found = new Set<LetterId>();
  scene: SceneId = 'house';
  busy = false;
  private root: HTMLElement;
  private spotsLayer: HTMLElement;
  private slotEls = new Map<LetterId, HTMLElement>();
  private countEl!: HTMLElement;
  private hintEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private chapterEl!: HTMLElement;
  private arrowEl!: HTMLElement;
  private lastSeen = performance.now();

  constructor(private pano: Panorama, private hooks: HouseHooks = {}) {
    this.root = document.createElement('section');
    this.root.id = 'house';
    this.root.className = 'screen house';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="spots" dir="ltr"></div>
      <div class="edge-arrow" aria-hidden="true"><span class="ea-chev"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></span><span class="ea-label"></span></div>
      <div class="hud-top">
        <span class="hud-chapter">02 · הבית</span>
        <div class="hud-slots" role="status" aria-live="polite">
          <div class="slots">${SLOTS.map(([ch, id]) => `<span class="slot" data-id="${id}" aria-label="האות ${ch}">${ch}</span>`).join('')}</div>
          <span class="hud-count">נמצאו <b>0</b> מתוך 4</span>
        </div>
        <span class="coords" dir="ltr">31.7767°N 35.2345°E</span>
      </div>
      <div class="hud-bottom">
        <button class="hud-btn sound" type="button" data-ui aria-label="השתקת סאונד">${ICON_SOUND}</button>
        <span class="hud-hint">גררו כדי להסתכל מסביב · לחצו על הנקודות המאירות</span>
        <button class="skip" type="button" data-ui>דלגו לסוף ←</button>
      </div>
      <div class="toast" role="status" aria-live="polite"></div>
    `;
    document.getElementById('app')!.insertBefore(this.root, document.querySelector('.bar-top'));
    this.spotsLayer = this.root.querySelector('.spots')!;
    this.countEl = this.root.querySelector('.hud-count b')!;
    this.hintEl = this.root.querySelector('.hud-hint')!;
    this.toastEl = this.root.querySelector('.toast')!;
    this.chapterEl = this.root.querySelector('.hud-chapter')!;
    this.arrowEl = this.root.querySelector('.edge-arrow')!;
    this.root.querySelectorAll<HTMLElement>('.slot').forEach((s) => this.slotEls.set(s.dataset.id as LetterId, s));

    this.buildSpots();
    this.bindHud();
    pano.onTick(() => this.place());
  }

  private buildSpots() {
    for (const s of SPOTS) {
      if (s.kind === 'hold') {
        const wrap = document.createElement('div');
        wrap.className = 'spot spot-hold';
        wrap.dataset.id = s.id;
        wrap.dataset.scene = s.scene;
        const hb = holdButton({ label: 'לחצו<br>והחזיקו', aria: 'לחצו והחזיקו כדי לשבור את החותם', duration: 1.2 });
        hb.done.then(() => this.hooks.onJar?.()).catch((e) => this.recover(e));
        wrap.append(hb.el);
        const label = document.createElement('span');
        label.className = 'label';
        label.textContent = s.label;
        wrap.append(label);
        s.el = wrap;
        this.spotsLayer.appendChild(wrap);
        continue;
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `spot spot-${s.kind}`;
      b.dataset.ui = '';
      b.dataset.id = s.id;
      b.dataset.scene = s.scene;
      b.setAttribute('aria-label', s.label);
      const dot =
        s.kind === 'link' ? `<span class="dot"><span class="ping"></span>${ICON_DOWN}</span>` :
        s.kind === 'locked' ? `<span class="dot dot-locked">${ICON_LOCK}</span>` :
        `<span class="dot"><span class="ping"></span><span class="core"></span><span class="ch">${s.ch}</span></span>`;
      b.innerHTML = `${dot}<span class="label">${s.label}</span>`;
      b.addEventListener('click', () => this.activate(s));
      b.addEventListener('focus', () => this.focusSpot(s));
      s.el = b;
      this.spotsLayer.appendChild(b);
    }
    this.applyScene();
  }

  private bindHud() {
    const sound = this.root.querySelector<HTMLButtonElement>('.sound')!;
    sound.addEventListener('click', () => {
      const m = !audio.muted;
      audio.setMuted(m);
      sound.innerHTML = m ? ICON_MUTED : ICON_SOUND;
      sound.setAttribute('aria-label', m ? 'הפעלת סאונד' : 'השתקת סאונד');
    });
    this.root.querySelector('.skip')!.addEventListener('click', () => this.hooks.onSkip?.());
  }

  setScene(scene: SceneId) {
    this.scene = scene;
    this.applyScene();
    this.chapterEl.textContent = scene === 'cave' ? '03 · מתחת לבית, לפני 2,190 שנה' : '02 · הבית';
    this.hintEl.textContent = scene === 'cave'
      ? 'חשוך כאן. הזיזו את הפנס ומצאו את פך השמן'
      : 'גררו כדי להסתכל מסביב · לחצו על הנקודות המאירות';
    this.lastSeen = performance.now();
  }

  private applyScene() {
    for (const s of SPOTS) {
      const on = s.scene === this.scene;
      s.el!.hidden = !on;
      if (s.kind !== 'hold') (s.el as HTMLButtonElement).disabled = !on;
    }
  }

  setVisible(v: boolean) {
    this.root.hidden = !v;
  }

  show() {
    this.root.hidden = false;
    this.pano.interactive = true;
    const tl = gsap.timeline();
    tl.fromTo(this.root.querySelectorAll('.hud-top, .hud-bottom'), { opacity: 0, y: (i) => (i ? 12 : -12) },
      { opacity: 1, y: 0, duration: 1.4, ease: 'power3.out', stagger: 0.15 });
    tl.fromTo(this.spotsLayer, { opacity: 0 }, { opacity: 1, duration: 1.6, ease: 'power2.out' }, 0.4);
    const f = this.pano.flash.uniforms.uStrength;
    tl.fromTo(f, { value: 0 }, { value: 1, duration: 2.4, ease: 'power2.inOut' }, 0);
    tl.add(() => this.showMission(), 1.2);
  }

  /** First-time onboarding card: what the goal is and how to play. */
  private showMission() {
    const card = document.createElement('div');
    card.className = 'mission';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'איך משחקים');
    card.innerHTML = `
      <p class="mission-kicker">המשימה</p>
      <h2 class="mission-title">בבית מסתתרות 4 אותיות</h2>
      <div class="mission-letters" aria-hidden="true"><span>נ</span><span>ג</span><span>ה</span><span>פ</span></div>
      <ol class="mission-steps">
        <li>${ICON_DRAG}<span><b>גררו</b> את המסך כדי להסתובב בחדר</span></li>
        <li>${ICON_TAP}<span><b>לחצו</b> על נקודה מאירה ותגלו מה מסתתר בה</span></li>
      </ol>
      <p class="mission-note">כשכל ארבע האותיות יימצאו, החנוכייה בחלון תידלק.</p>
      <button class="pill-btn mission-go" type="button" data-ui>מתחילים</button>`;
    this.root.appendChild(card);
    this.pano.interactive = false;
    const go = card.querySelector<HTMLButtonElement>('.mission-go')!;
    gsap.fromTo(card, { autoAlpha: 0, y: 20, scale: 0.97 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.9, ease: 'power3.out', onComplete: () => go.focus({ preventScroll: true }) });
    gsap.fromTo(card.querySelectorAll('.mission-letters span'), { opacity: 0, y: 10 }, { opacity: 1, y: 0, stagger: 0.12, delay: 0.4, duration: 0.6 });
    go.addEventListener('click', () => {
      this.pano.interactive = true;
      this.lastSeen = performance.now();
      gsap.to(card, { autoAlpha: 0, y: -10, duration: 0.5, onComplete: () => card.remove() });
      // nudge: a short glide so people see the room moves
      if (!reducedMotion && !this.pano.hasInteracted) {
        gsap.to(this.pano, { yaw: this.pano.yaw - 0.35, duration: 1.4, ease: 'sine.inOut', yoyo: true, repeat: 1 });
      }
    }, { once: true });
  }

  /** Project hotspots every frame + the edge arrow toward the next unfound spot. */
  private place() {
    if (this.root.hidden) return;
    const light = this.pano.lightPos;
    let anyVisible = false;
    let next: Spot | null = null;
    let nextDelta = Infinity;
    for (const s of SPOTS) {
      if (s.scene !== this.scene) continue;
      const el = s.el!;
      const p = this.pano.project(s.u, s.v);
      const pending = (s.kind === 'letter' && !this.found.has(s.id as LetterId)) || s.kind === 'hold' || s.kind === 'link' ||
        (s.kind === 'locked' && this.found.size === 4);
      if (!p || p.x < -40 || p.x > innerWidth + 40 || p.y < 0 || p.y > innerHeight) {
        if (pending) {
          const t = this.pano.turnTo(s.u, s.v);
          const d = t.yaw - this.pano.yaw;
          if (Math.abs(d) < Math.abs(nextDelta)) { nextDelta = d; next = s; }
        }
      } else if (pending) {
        anyVisible = true;
      }
      if (!p) {
        if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
        continue;
      }
      el.style.visibility = '';
      el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
      const d = Math.hypot(p.x - light.x, p.y - light.y);
      const near = 1 - Math.min(1, Math.max(0, (d - 120) / 380));
      el.style.setProperty('--near', near.toFixed(2));
      el.style.opacity = String(Math.min(1, (p.facing - 0.15) * 4));
    }
    // edge arrow after a few seconds with nothing to click on screen
    const now = performance.now();
    if (anyVisible || this.busy || !this.pano.interactive) this.lastSeen = now;
    const show = !!next && now - this.lastSeen > 3500;
    this.arrowEl.classList.toggle('on', show);
    if (show && next) {
      const right = nextDelta > 0;
      this.arrowEl.classList.toggle('right', right);
      this.arrowEl.querySelector('.ea-label')!.textContent = next.short;
    }
  }

  private focusSpot(s: Spot) {
    if (!s.el!.matches(':focus-visible')) return;
    const t = this.pano.turnTo(s.u, s.v);
    gsap.to(this.pano, { yaw: t.yaw, pitch: t.pitch, duration: reducedMotion ? 0 : 1, ease: 'power2.inOut' });
  }

  /** Glide the camera toward a hotspot. */
  glideTo(u: number, v: number, dur = 0.9, pitchK = 0.6) {
    const t = this.pano.turnTo(u, v);
    return gsap.to(this.pano, { yaw: t.yaw, pitch: t.pitch * pitchK, duration: reducedMotion ? 0 : dur, ease: 'power2.inOut' });
  }

  private async activate(s: Spot) {
    if (this.pano.dragDistance > 8 || this.busy) return;
    if (s.kind === 'locked') {
      if (this.found.size < 4) {
        gsap.fromTo(s.el!, { x: 0 }, { keyframes: { x: [-6, 6, -4, 4, 0] }, duration: 0.45 });
        this.toast(`החלון נפתח רק אחרי שכל ארבע האותיות נמצאו · ${this.found.size} מתוך 4`);
        return;
      }
      this.hooks.onWindow?.();
      return;
    }
    if (s.kind === 'link') {
      if (!this.hooks.onTrapdoor) return;
      if (this.found.has('cave')) {
        this.toast('את האות ג כבר מצאתם במערה');
        return;
      }
      this.busy = true;
      this.pano.interactive = false;
      Promise.resolve(this.hooks.onTrapdoor()).catch((e) => this.recover(e));
      return;
    }
    const id = s.id as LetterId;
    if (this.found.has(id)) {
      this.toast(`את האות ${s.ch} כבר מצאתם כאן`);
      return;
    }
    this.busy = true;
    this.pano.interactive = false;
    try {
      await this.glideTo(s.u, s.v);
      const ok = this.hooks.playCorner ? await this.hooks.playCorner(id) : true;
      if (ok) {
        await this.reveal(id, s.ch!, s.text!);
        s.el!.classList.add('found');
        s.el!.setAttribute('aria-label', `${s.label} · נמצאה האות ${s.ch}`);
      }
    } catch (e) {
      this.recover(e);
    } finally {
      this.pano.interactive = true;
      this.busy = false;
      this.lastSeen = performance.now();
    }
  }

  /** If a moment fails, never leave the visitor stuck: clear overlays and hand control back. */
  recover(e: unknown) {
    console.error(e);
    document.querySelectorAll('.overlay, .gold-wash, .trap-glow, .scene-step, .reveal').forEach((o) => o.remove());
    gsap.set('#stage', { opacity: 1 });
    this.setVisible(true);
    this.busy = false;
    this.pano.interactive = true;
    this.toast('משהו השתבש ברגע הזה. נסו ללחוץ שוב');
  }

  /** Giant glowing letter centre-screen (~1.8s), then it flies into its HUD slot. */
  async reveal(id: LetterId, ch: string, text: string) {
    const wrap = document.createElement('div');
    wrap.className = 'reveal';
    wrap.setAttribute('aria-live', 'polite');
    wrap.innerHTML = `<div class="reveal-bg"></div><span class="reveal-ch">${ch}</span><span class="reveal-text">${text}</span>`;
    this.root.appendChild(wrap);
    const chEl = wrap.querySelector<HTMLElement>('.reveal-ch')!;
    const txt = wrap.querySelector<HTMLElement>('.reveal-text')!;
    const bg = wrap.querySelector<HTMLElement>('.reveal-bg')!;
    const slot = this.slotEls.get(id)!;

    const tl = gsap.timeline();
    tl.to(this.spotsLayer, { opacity: 0, duration: 0.4 }, 0)
      .fromTo(bg, { opacity: 0 }, { opacity: 1, duration: 0.6 }, 0)
      .fromTo(chEl, { opacity: 0, scale: 0.7, filter: 'blur(16px)' }, { opacity: 1, scale: 1, filter: 'blur(0px)', duration: 0.7, ease: 'power3.out' }, 0)
      .fromTo(txt, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.6 }, 0.35)
      .to({}, { duration: 1.1 });
    await tl;

    const a = chEl.getBoundingClientRect();
    const b = slot.getBoundingClientRect();
    const scale = (b.height / a.height) * 1.05;
    const dx = b.left + b.width / 2 - (a.left + a.width / 2);
    const dy = b.top + b.height / 2 - (a.top + a.height / 2);
    const fly = gsap.timeline();
    fly.to(txt, { opacity: 0, duration: 0.3 })
      .to(bg, { opacity: 0, duration: 0.8 }, 0)
      .to(chEl, { x: dx, y: dy, scale, duration: reducedMotion ? 0.01 : 0.9, ease: 'power3.inOut' }, 0)
      .add(() => this.markFound(id), '-=0.12')
      .to(chEl, { opacity: 0, duration: 0.25 })
      .to(this.spotsLayer, { opacity: 1, duration: 0.6 }, '-=0.1');
    await fly;
    wrap.remove();
  }

  markFound(id: LetterId) {
    this.found.add(id);
    const slot = this.slotEls.get(id)!;
    slot.classList.add('on');
    gsap.fromTo(slot, { scale: 1.25 }, { scale: 1, duration: 0.6, ease: 'back.out(2)' });
    this.countEl.textContent = String(this.found.size);
    const remaining = 4 - this.found.size;
    if (this.found.size === 4) {
      const win = SPOTS.find((s) => s.id === 'window')!;
      win.el!.classList.add('unlocked');
      win.el!.querySelector('.label')!.textContent = 'החלון · הדליקו את החנוכייה';
      setTimeout(() => this.toast('מצאתם את כל ארבע האותיות! לכו לחלון והדליקו את החנוכייה'), 900);
    } else {
      setTimeout(() => this.toast(remaining === 1 ? 'נשארה עוד אות אחת' : `נשארו עוד ${remaining} אותיות`), 900);
    }
  }

  toast(msg: string) {
    this.toastEl.textContent = msg;
    gsap.killTweensOf(this.toastEl);
    gsap.timeline()
      .fromTo(this.toastEl, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.4 })
      .to(this.toastEl, { opacity: 0, duration: 0.6, delay: 2.8 });
  }
}
