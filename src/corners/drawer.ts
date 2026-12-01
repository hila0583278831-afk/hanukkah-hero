// Drawer (פ): tap the drawer -> it slides open full of gold coins -> coins burst out ->
// one big coin with פ embossed flips toward the camera and glows.
import gsap from 'gsap';
import { ASSETS, reducedMotion } from '../assets';
import { audio } from '../audio';
import { Overlay, playVideo, tapTarget, wait } from '../overlay';

function coin(size: number, letter = '') {
  const c = document.createElement('div');
  c.className = 'coin';
  c.style.setProperty('--s', size + 'px');
  c.innerHTML = `<div class="coin-face coin-front">${letter ? `<span>${letter}</span>` : ''}</div><div class="coin-face coin-back"></div>`;
  return c;
}

export async function playDrawer(): Promise<boolean> {
  const ov = new Overlay('ov-drawer', 'המגירה · דמי חנוכה');
  let cancelled = false;
  const cancel = new Promise<void>((r) => (ov.onClose = () => { cancelled = true; r(); }));

  const vid = playVideo(ov.stage, ASSETS.video.drawerOpen, './media/video/drawer-open-first.webp');
  await ov.open();
  ov.step('לחצו על המגירה כדי לפתוח אותה');

  const tap = tapTarget('פתחו את המגירה', 'לחצו כדי לפתוח את המגירה');
  tap.el.style.cssText = 'left:46%;top:46%';
  ov.stage.appendChild(tap.el);
  gsap.fromTo(tap.el, { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.6, delay: 0.3, ease: 'back.out(2)' });
  await Promise.race([tap.done, cancel]);
  if (cancelled) { await ov.close(); return false; }

  gsap.to(tap.el, { autoAlpha: 0, scale: 0.8, duration: 0.3, onComplete: () => tap.el.remove() });
  ov.step('');
  ov.hideClose();
  audio.play(ASSETS.audio.drawer, 0.9);
  vid.start();
  // slow push toward the drawer while it opens
  if (!reducedMotion) gsap.fromTo(vid.video, { scale: 1 }, { scale: 1.08, duration: 5.5, ease: 'power1.inOut', transformOrigin: '50% 70%' });
  await vid.ended;

  // ---- coins burst out of the drawer ----
  const burst = document.createElement('div');
  burst.className = 'coin-burst';
  ov.stage.appendChild(burst);
  const glow = document.createElement('div');
  glow.className = 'drawer-glow';
  ov.stage.appendChild(glow);
  gsap.fromTo(glow, { opacity: 0, scale: 0.4 }, { opacity: 1, scale: 1, duration: 1.2, ease: 'power2.out' });

  const n = reducedMotion ? 0 : 22;
  for (let i = 0; i < n; i++) {
    const c = coin(26 + Math.random() * 26);
    burst.appendChild(c);
    const angle = (-90 + (Math.random() - 0.5) * 110) * (Math.PI / 180);
    const power = 260 + Math.random() * 320;
    const vx = Math.cos(angle) * power;
    const peak = Math.sin(angle) * power * 1.25;
    const tl = gsap.timeline({ delay: i * 0.035 });
    tl.fromTo(c, { x: 0, y: 0, rotateY: 0, rotateX: 60, opacity: 1 }, {
      x: vx, duration: 1.6, ease: 'none',
      rotateY: 720 + Math.random() * 720, rotateX: 60 + Math.random() * 120,
    })
      .to(c, { y: peak, duration: 0.6, ease: 'power2.out' }, 0)
      .to(c, { y: innerHeight * 0.8, duration: 1.0, ease: 'power2.in' }, 0.6)
      .to(c, { opacity: 0, duration: 0.3 }, 1.3);
  }
  await wait(reducedMotion ? 0.2 : 0.9);

  // ---- the one coin with פ ----
  const hero = coin(Math.min(260, innerWidth * 0.42), 'פ');
  hero.classList.add('coin-hero');
  ov.stage.appendChild(hero);
  const caption = document.createElement('p');
  caption.className = 'ov-caption';
  caption.textContent = 'פ · מוטבעת על מטבע הזהב';
  ov.stage.appendChild(caption);

  await gsap.timeline()
    .fromTo(hero, { y: innerHeight * 0.22, scale: 0.15, rotateY: -900, opacity: 0 },
      { y: 0, scale: 1, rotateY: 0, opacity: 1, duration: reducedMotion ? 0.3 : 2, ease: 'power3.out' })
    .to(ov.el.querySelector('.ov-video'), { filter: 'brightness(.35) blur(4px)', duration: 1.2 }, 0.2)
    .add(() => hero.classList.add('glowing'), '-=0.4')
    .fromTo(caption, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.6 }, '-=0.3')
    .to({}, { duration: 1.4 });

  await ov.close();
  return true;
}
