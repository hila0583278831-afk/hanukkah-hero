import './style.css';
import './corners.css';
import gsap from 'gsap';
import { ASSETS, fetchWithProgress, isMobile, reducedMotion } from './assets';
import { audio } from './audio';
import { Panorama, webglAvailable, type View } from './panorama';
import { FlatPano } from './fallback';
import { House } from './house';
import { playKitchen } from './corners/kitchen';
import { playDrawer } from './corners/drawer';
import { breakSeal, descend } from './corners/cave';
import { playFinale } from './finale';

// ---------------------------------------------------------------------------
// State machine
// ---------------------------------------------------------------------------
export type State = 'preload' | 'intro' | 'house' | 'descent' | 'cave' | 'sealBreak' | 'ascent' | 'finale';
const app = document.getElementById('app')!;
let state: State = 'preload';
function setState(next: State) {
  state = next;
  app.dataset.state = next;
}

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

// ---------------------------------------------------------------------------
// Film grain: one small noise tile, tiled + jittered by CSS
// ---------------------------------------------------------------------------
function makeGrain() {
  const c = document.createElement('canvas');
  c.width = c.height = 160;
  const g = c.getContext('2d')!;
  const img = g.createImageData(160, 160);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = n;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  $('.grain').style.backgroundImage = `url(${c.toDataURL('image/png')})`;
}

// ---------------------------------------------------------------------------
// Preloader: 8 candles fill with byte progress, "לילה N מתוך 8"
// ---------------------------------------------------------------------------
const candles = [...document.querySelectorAll<HTMLElement>('.candle')];
const candleFill = candles.map((c) => c.querySelector('i')!);
const nightEl = $('#night');
const progressbar = $('.candles');
let shown = 0; // smoothed progress 0..1

function renderProgress(p: number) {
  candles.forEach((c, i) => {
    const local = Math.min(1, Math.max(0, p * 8 - i));
    candleFill[i].style.transform = `scaleY(${local})`;
    c.classList.toggle('lit', local >= 1);
  });
  const night = Math.min(8, Math.max(1, Math.floor(p * 8) + (p >= 1 ? 0 : 1)));
  nightEl.textContent = String(night);
  progressbar.setAttribute('aria-valuenow', String(night));
}

type Job = { url: string; weight: number; kind: 'pano' | 'audio' | 'video' | 'font' };
const jobs: Job[] = [
  { url: ASSETS.pano.house, weight: isMobile ? 320 : 850, kind: 'pano' },
  { url: ASSETS.pano.cave, weight: isMobile ? 210 : 580, kind: 'pano' },
  { url: ASSETS.audio.ambienceHouse, weight: 960, kind: 'audio' },
  { url: ASSETS.video.drawerOpen, weight: isMobile ? 940 : 2370, kind: 'video' },
];

const panoBlobs = new Map<string, Blob>();
const getPano = async (which: 'house' | 'cave'): Promise<Blob | string> =>
  panoBlobs.get(ASSETS.pano[which]) ?? ASSETS.pano[which];

async function preload(pano: View | null) {
  const loaded = new Map<string, number>();
  const totals = new Map<string, number>();
  const totalWeight = jobs.reduce((s, j) => s + j.weight * 1024, 0);
  let target = 0;
  const recompute = () => {
    let sum = 0;
    for (const j of jobs) {
      const t = totals.get(j.url) || j.weight * 1024;
      sum += Math.min(1, (loaded.get(j.url) || 0) / t) * j.weight * 1024;
    }
    target = sum / totalWeight;
  };

  // Smooth the bar and enforce a minimum, intentional ~2s ceremony.
  const minDuration = reducedMotion ? 0.6 : 2.2;
  const started = performance.now();
  let done = false;
  let lastT = performance.now();
  const ticker = () => {
    const now = performance.now();
    const dt = Math.min(0.25, (now - lastT) / 1000);
    lastT = now;
    const elapsed = (now - started) / 1000;
    const cap = Math.min(1, elapsed / minDuration);
    const goal = Math.min(target, cap);
    // time-based easing with a minimum speed so the last candle never crawls
    const step = Math.max((goal - shown) * (1 - Math.exp(-dt * 7)), dt * 0.35);
    shown = Math.min(goal, shown + step);
    renderProgress(shown);
  };
  gsap.ticker.add(ticker);

  const fonts = document.fonts.load('700 100px Atzofen').then(() => document.fonts.load('400 20px Atzofen'));

  const tasks = jobs.map(async (j) => {
    try {
      const blob = await fetchWithProgress(j.url, (l, t) => {
        loaded.set(j.url, l);
        if (t) totals.set(j.url, t);
        recompute();
      });
      loaded.set(j.url, totals.get(j.url) || j.weight * 1024);
      recompute();
      if (j.kind === 'audio') audio.provide(j.url, await blob.arrayBuffer());
      return { j, blob };
    } catch (e) {
      console.warn(e);
      loaded.set(j.url, j.weight * 1024);
      recompute();
      return { j, blob: null };
    }
  });

  const results = await Promise.all(tasks);
  await fonts;
  for (const r of results) if (r.j.kind === 'pano' && r.blob) panoBlobs.set(r.j.url, r.blob);
  const house = results.find((r) => r.j.url === ASSETS.pano.house)?.blob;
  if (pano && house) await pano.setTexture(house);
  else if (house) showFallback(house);

  await new Promise<void>((resolve) => {
    const check = () => {
      if (shown >= 1) {
        gsap.ticker.remove(check);
        resolve();
      }
    };
    gsap.ticker.add(check);
  });
  gsap.ticker.remove(ticker);
  done = true;
  return done;
}

function showFallback(blob: Blob) {
  const img = $<HTMLImageElement>('#stage-fallback');
  img.src = URL.createObjectURL(blob);
  img.hidden = false;
}

// ---------------------------------------------------------------------------
// Intro
// ---------------------------------------------------------------------------
function playIntro(pano: View | null) {
  setState('intro');
  const intro = $('#intro');
  intro.hidden = false;

  // Fade the preloader away (candles stay lit for a beat)
  gsap.to('#preloader', {
    autoAlpha: 0, duration: 1.2, ease: 'power2.inOut', delay: 0.25,
    onComplete: () => { $('#preloader').hidden = true; },
  });

  // Living 3D backdrop: slow drift + push-in (FOV narrowing), like a dolly.
  if (pano) {
    pano.lookAtUV(0.55, 0.53);
    pano.setFov(pano.baseFov + 8);
    if (!reducedMotion) {
      pano.drift = 0.006;
      const fov = { v: pano.baseFov + 8 };
      gsap.to(fov, { v: pano.baseFov - 4, duration: 18, ease: 'power2.out', onUpdate: () => pano.setFov(fov.v) });
    }
  }

  // Staggered "rise": lift + blur-in, exactly like the reference timings.
  const rise = (sel: string, delay: number, dur: number) =>
    reducedMotion
      ? gsap.to(sel, { opacity: 1, duration: 0.8, delay: delay * 0.5 })
      : gsap.fromTo(sel,
        { opacity: 0, y: 24, filter: 'blur(10px)' },
        { opacity: 1, y: 0, filter: 'blur(0px)', duration: dur, delay, ease: 'power3.out', clearProps: 'filter,transform' });

  const base = 0.6;
  rise('.kicker', base + 0.2, 1.4);
  rise('.glow-title', base + 0.4, 1.8).then(() => $('.glow-title').classList.add('flicker'));
  rise('.lead', base + 0.9, 1.6);
  rise('.enter', base + 1.2, 1.6);
  rise('.note', base + 1.4, 1.6);
  gsap.fromTo('.corners', { opacity: 0 }, { opacity: 1, duration: 2, delay: base + 0.6 });

  $('#enter').addEventListener('click', () => enterHouse(pano), { once: true });
}

let house: House | null = null;
let finaleStarted = false;

/** Window (after 4/4) or "דלגו לסוף" from anywhere. */
async function goFinale() {
  if (finaleStarted) return;
  finaleStarted = true;
  if (stagePano) stagePano.interactive = false;
  document.querySelectorAll('.overlay').forEach((o) => o.remove());
  await playFinale();
  // the panorama is fully covered now: stop rendering it
  stagePano?.stop();
  const h = document.getElementById('house');
  if (h) h.hidden = true;
}
let stagePano: View | null = null;

async function enterHouse(pano: View | null) {
  // Gyro permission (iOS) must be requested synchronously inside the tap.
  pano?.enableGyro();
  // Unlock audio inside the user gesture, then fade ambience in.
  // Never block the visuals on audio: resume() can stay pending without a trusted gesture.
  audio.unlock()
    .then(() => audio.playBed(ASSETS.audio.ambienceHouse, 0.7, 3))
    .catch((e) => console.warn('audio unlock failed', e));

  const tl = gsap.timeline();
  tl.to('#intro .intro-center > *', {
    opacity: 0, y: -16, filter: 'blur(8px)', duration: 0.9, ease: 'power2.in', stagger: 0.06,
  })
    .to('#intro .corners', { opacity: 0, duration: 0.6 }, '<')
    .add(() => {
      $('#intro').hidden = true;
      setState('house'); // drops the intro blur/darkening via CSS transition
    })
    .to('.vignette', { opacity: 0.55, duration: 2 }, '<');

  // Unblur the stage smoothly (CSS filter tween), then settle the camera.
  const stage = $('#stage');
  const f = { b: 0.42, blur: 1.5 };
  stage.style.transition = 'opacity 1.6s';
  tl.to(f, {
    b: 1, blur: 0, duration: 2.2, ease: 'power2.inOut',
    onUpdate: () => { stage.style.filter = `brightness(${f.b}) saturate(${0.9 + 0.1 * (f.b - 0.42) / 0.58}) blur(${f.blur}px)`; },
    onComplete: () => { stage.style.filter = ''; },
  }, 0.5);

  if (pano) {
    const fov = { v: pano.camera.fov };
    gsap.killTweensOf(fov);
    tl.to(fov, { v: pano.baseFov, duration: 2.4, ease: 'power2.inOut', onUpdate: () => pano.setFov(fov.v) }, 0.5);
    pano.drift = 0.01; // keeps breathing until the visitor takes control
    const deps = () => ({ pano, house: house!, getPano, setAppState: (s: State) => setState(s) });
    house = new House(pano, {
      playCorner: async (id) => {
        audio.duck(0.35);
        const r = id === 'kitchen' ? await playKitchen() : id === 'table' ? await (await import('./corners/dreidel')).playDreidel() : id === 'drawer' ? await playDrawer() : true;
        audio.duck(1, 1.5);
        return r;
      },
      onTrapdoor: () => descend(deps()),
      onJar: () => breakSeal(deps()),
      onWindow: async () => {
        house!.busy = true;
        pano.interactive = false;
        await house!.glideTo(0.913, 0.498, 1.2, 1);
        const fov = { v: pano.camera.fov };
        gsap.to(fov, { v: 40, duration: 1.6, ease: 'power2.in', onUpdate: () => pano.setFov(fov.v) });
        await gsap.to('#house', { autoAlpha: 0, duration: 0.8 });
        goFinale();
      },
      onSkip: () => goFinale(),
    });
    // warm the cache for the corners people usually open first
    setTimeout(() => {
      for (const u of [ASSETS.images.kitchen, ASSETS.model.dreidel, ASSETS.audio.oilFry, ASSETS.audio.drawer, ASSETS.audio.dreidelSpin, ASSETS.video.descent]) fetch(u).catch(() => undefined);
    }, 4000);
    tl.add(() => house!.show(), 1.4);
  }
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function boot() {
  makeGrain();
  renderProgress(0);
  let pano: View | null = null;
  const forceFlat = location.search.includes('flat'); // test aid for the no-WebGL path
  if (!forceFlat && webglAvailable()) {
    try {
      pano = new Panorama($('#stage'));
    } catch (e) {
      console.warn('WebGL init failed, using fallback', e);
    }
  }
  // Without WebGL the panorama becomes a draggable CSS strip; the experience still finishes.
  if (!pano) pano = new FlatPano($('#stage'));
  stagePano = pano;
  if (import.meta.env.DEV) (window as unknown as { __pano: View | null }).__pano = pano;
  await preload(pano);
  playIntro(pano);
}

boot();

// Expose for debugging during development only
if (import.meta.env.DEV) (window as unknown as { __state: () => State }).__state = () => state;
