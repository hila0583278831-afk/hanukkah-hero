// Finale: the hanukkiah lights up night by night, then the giant glowing "נס גדול היה פה".
import gsap from 'gsap';
import { ASSETS, reducedMotion } from './assets';
import { audio } from './audio';
import { playVideo } from './overlay';

const ICON_AGAIN = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></svg>';

export async function playFinale(opts: { fromWhite?: boolean } = {}) {
  const app = document.getElementById('app')!;
  app.dataset.state = 'finale';

  // 1. cinematic wash to warm white-gold
  const wash = document.createElement('div');
  wash.className = 'gold-wash';
  app.insertBefore(wash, document.querySelector('.bar-top'));
  await gsap.fromTo(wash, { opacity: opts.fromWhite ? 1 : 0 }, { opacity: 1, duration: reducedMotion ? 0.3 : 1.1, ease: 'power2.in' });

  // 2. build the finale screen
  const el = document.createElement('section');
  el.className = 'finale';
  el.setAttribute('aria-label', 'הסוף · נס גדול היה פה');
  el.innerHTML = `
    <div class="fin-media">
      <img class="fin-still" src="${ASSETS.images.windowLit}" alt="חנוכייה דולקת שמונה נרות בחלון אבן קשתי, וחומות העיר העתיקה בלילה">
    </div>
    <div class="fin-bloom" aria-hidden="true"></div>
    <div class="fin-shade" aria-hidden="true"></div>
    <div class="fin-top">
      <span class="fin-chapter">04 · החלון</span>
      <div class="fin-nights" role="status" aria-live="polite">
        <div class="fin-candles">${'<span></span>'.repeat(8)}</div>
        <span class="fin-night">לילה <b>1</b> מתוך 8</span>
      </div>
      <span class="coords" dir="ltr">31.7767°N 35.2345°E</span>
    </div>
    <div class="fin-bottom">
      <p class="fin-line">שמן ליום אחד. אור לשמונה לילות.</p>
      <h1 class="glow-title fin-title">נס גדול היה פה</h1>
      <div class="fin-actions">
        <button class="pill-btn fin-again" type="button">${ICON_AGAIN}מתחילים מחדש</button>
        <span class="fin-wish">חג אורים שמח</span>
      </div>
    </div>`;
  app.insertBefore(el, wash);
  const media = el.querySelector<HTMLElement>('.fin-media')!;
  const still = el.querySelector<HTMLImageElement>('.fin-still')!;
  const candles = [...el.querySelectorAll<HTMLElement>('.fin-candles span')];
  const nightNum = el.querySelector<HTMLElement>('.fin-night b')!;
  gsap.set(still, { opacity: 0 });
  gsap.set(el.querySelectorAll('.fin-line, .fin-title, .fin-actions'), { autoAlpha: 0 });

  const setNight = (n: number) => {
    candles.forEach((c, i) => c.classList.toggle('lit', i < n));
    nightNum.textContent = String(Math.max(1, n));
  };
  setNight(0);

  // 3. hanukkiah video, candles HUD synced to it
  const vid = playVideo(media, ASSETS.video.hanukkiah, './media/video/hanukkiah-light-first.webp');
  media.insertBefore(vid.video, still);
  vid.video.addEventListener('timeupdate', () => {
    const d = vid.video.duration || 5;
    setNight(Math.min(8, 1 + Math.floor((vid.video.currentTime / (d * 0.85)) * 8)));
  });
  await new Promise<void>((r) => {
    if (vid.video.readyState >= 2) r();
    else vid.video.addEventListener('loadeddata', () => r(), { once: true });
    setTimeout(r, 2500);
  });
  vid.start();
  audio.play(ASSETS.audio.candles, 1);
  audio.stopBed(ASSETS.audio.ambienceHouse, 4);
  audio.stopBed(ASSETS.audio.ambienceCave, 2);
  await gsap.to(wash, { opacity: 0, duration: reducedMotion ? 0.3 : 1.4, ease: 'power2.out' });
  wash.remove();
  await vid.ended;
  setNight(8);

  // 4. hold the lit window: crossfade to the still, slow pull-out, breathing bloom, then the words
  const bloom = el.querySelector<HTMLElement>('.fin-bloom')!;
  const tl = gsap.timeline();
  tl.to(still, { opacity: 1, duration: 0.8 })
    .fromTo(media, { scale: 1.12 }, { scale: 1.02, duration: reducedMotion ? 0.01 : 9, ease: 'power2.out' }, 0)
    .fromTo(bloom, { opacity: 0 }, { opacity: 1, duration: 3 }, 0.4)
    .add(() => bloom.classList.add('breathing'), 3.4)
    .fromTo('.finale .fin-shade', { opacity: 0 }, { opacity: 1, duration: 2 }, 0.6);
  const rise = (sel: string, at: number, dur: number) =>
    tl.fromTo(sel, { autoAlpha: 0, y: 30, filter: 'blur(14px)' },
      { autoAlpha: 1, y: 0, filter: 'blur(0px)', duration: reducedMotion ? 0.4 : dur, ease: 'power3.out', clearProps: 'filter' }, at);
  rise('.finale .fin-line', 1.2, 1.6);
  rise('.finale .fin-title', 1.7, 2);
  rise('.finale .fin-actions', 2.6, 1.4);
  tl.add(() => el.querySelector('.fin-title')!.classList.add('flicker'), 3.8);
  // a gentle warm bed returns under the finale
  setTimeout(() => audio.playBed(ASSETS.audio.ambienceHouse, 0.35, 4), 1500);

  const again = el.querySelector<HTMLButtonElement>('.fin-again')!;
  tl.add(() => again.focus({ preventScroll: true }), 4.2);
  again.addEventListener('click', async () => {
    await gsap.to(app, { opacity: 0, duration: 0.8 });
    location.reload();
  }, { once: true });
}
