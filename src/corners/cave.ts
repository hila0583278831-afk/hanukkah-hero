// Trapdoor -> descent -> cave -> seal break (ג) -> back up to the house.
import gsap from 'gsap';
import { ASSETS, reducedMotion } from '../assets';
import { audio } from '../audio';
import type { House } from '../house';
import { Overlay, playVideo, wait } from '../overlay';
import type { View as Panorama } from '../panorama';

export interface CaveDeps {
  pano: Panorama;
  house: House;
  getPano: (which: 'house' | 'cave') => Promise<Blob | string>;
  setAppState: (s: 'house' | 'descent' | 'cave' | 'sealBreak' | 'ascent') => void;
}

const TRAP = { u: 0.771, v: 0.781 };
const JAR = { u: 0.273, v: 0.459 };

/** Click on the trapdoor: it opens with a warm light from below, we lean in and go down. */
export async function descend({ pano, house, getPano, setAppState }: CaveDeps) {
  setAppState('descent');
  audio.play(ASSETS.audio.descent, 1);

  // 1. turn to the trapdoor and lean over it; light spills up from the hole
  await house.glideTo(TRAP.u, TRAP.v, 1, 1);
  const p = pano.project(TRAP.u, TRAP.v) ?? { x: innerWidth / 2, y: innerHeight * 0.7 };
  const glow = document.createElement('div');
  glow.className = 'trap-glow';
  glow.style.left = p.x + 'px';
  glow.style.top = p.y + 'px';
  document.getElementById('app')!.insertBefore(glow, document.querySelector('.vignette'));
  const fov = { v: pano.camera.fov };
  const step = document.createElement('p');
  step.className = 'scene-step';
  step.textContent = 'הדלת נפתחת…';
  document.getElementById('app')!.appendChild(step);
  await gsap.timeline()
    .to(pano.flash.uniforms.uStrength, { value: 0.35, duration: 1.2 }, 0)
    .fromTo(glow, { opacity: 0, scale: 0.3 }, { opacity: 1, scale: 1, duration: 1.6, ease: 'power2.out' }, 0)
    .fromTo(step, { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.5 }, 0.2)
    .to(fov, { v: 38, duration: reducedMotion ? 0.3 : 2.2, ease: 'power2.in', onUpdate: () => pano.setFov(fov.v) }, 0.2)
    .to(pano, { pitch: -0.6, duration: 2.2, ease: 'power2.in' }, 0.2)
    .to('#stage', { opacity: 0, duration: 0.6 }, '-=0.5')
    .to([step, glow], { autoAlpha: 0, duration: 0.4 }, '-=0.5');
  glow.remove();
  step.remove();
  house.setVisible(false);

  // 2. the descent video
  const ov = new Overlay('ov-descent', 'יורדים למטה');
  ov.hideClose();
  const vid = playVideo(ov.stage, ASSETS.video.descent, './media/video/descent-first.webp');
  gsap.set(ov.el, { autoAlpha: 1 });
  vid.start();
  setTimeout(() => {
    audio.stopBed(ASSETS.audio.ambienceHouse, 2.5);
    audio.playBed(ASSETS.audio.ambienceCave, 0.8, 2.5);
  }, 2500);
  // prepare the cave panorama meanwhile
  await pano.setTexture(await getPano('cave'));
  await vid.ended;

  // 3. into the cave panorama
  pano.lookAtUV(JAR.u - 0.06, 0.52);
  pano.setFov(pano.baseFov);
  pano.flashClear = 90;
  pano.flashFar = 560;
  pano.flashMax = 0.95;
  house.setScene('cave');
  house.setVisible(true);
  gsap.to(pano.flash.uniforms.uStrength, { value: 1, duration: 1.5 });
  gsap.set('#stage', { opacity: 1 });
  await ov.close();
  setAppState('cave');
  pano.interactive = true;
  house.busy = false;

}

/** Jar held: the seal cracks, golden light pours out, ג rises. Then back home. */
export async function breakSeal({ pano, house, getPano, setAppState }: CaveDeps) {
  setAppState('sealBreak');
  pano.interactive = false;
  house.busy = true;
  audio.play(ASSETS.audio.sealCrack, 1);

  const ov = new Overlay('ov-seal', 'פך השמן');
  ov.hideClose();
  const vid = playVideo(ov.stage, ASSETS.video.sealBreak, './media/video/seal-break-first.webp');
  vid.start();
  await ov.open();
  await vid.ended;

  // light flood + giant ג
  const flood = document.createElement('div');
  flood.className = 'flood';
  ov.stage.appendChild(flood);
  const wrap = document.createElement('div');
  wrap.className = 'seal-reveal';
  wrap.innerHTML = `
    <span class="reveal-ch">ג</span>
    <p class="seal-line">היה בו שמן ליום אחד.</p>
    <button class="pill-btn seal-up" type="button">עלו בחזרה הביתה
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="M6 11l6-6 6 6"/></svg>
    </button>`;
  ov.stage.appendChild(wrap);
  const [ch, line, btn] = [wrap.children[0], wrap.children[1], wrap.children[2]] as HTMLElement[];
  gsap.timeline()
    .fromTo(flood, { opacity: 0, scale: 0.2 }, { opacity: 1, scale: 1, duration: 1.4, ease: 'power3.out' })
    .to(flood, { opacity: 0.45, duration: 1.4 }, 1.4)
    .to(ov.el.querySelector('.ov-video'), { filter: 'brightness(.32) blur(3px)', duration: 1.6 }, 0.4)
    .fromTo(ch, { opacity: 0, y: 60, filter: 'blur(14px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 1.6, ease: 'power3.out' }, 0.6)
    .fromTo(line, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.8 }, 1.5)
    .fromTo(btn, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.8, onComplete: () => btn.focus({ preventScroll: true }) }, 2);
  await new Promise<void>((r) => btn.addEventListener('click', () => r(), { once: true }));

  // ascent: fast fade to warm gold, back in the house
  setAppState('ascent');
  const gold = document.createElement('div');
  gold.className = 'gold-wash';
  document.getElementById('app')!.insertBefore(gold, document.querySelector('.bar-top'));
  await gsap.fromTo(gold, { opacity: 0 }, { opacity: 1, duration: reducedMotion ? 0.3 : 1, ease: 'power2.in' });
  audio.stopBed(ASSETS.audio.ambienceCave, 1.5);
  audio.playBed(ASSETS.audio.ambienceHouse, 0.7, 2.5);
  ov.el.remove();
  await pano.setTexture(await getPano('house'));
  pano.flashClear = 110;
  pano.flashFar = 700;
  pano.flashMax = 0.88;
  pano.lookAtUV(TRAP.u - 0.04, 0.6);
  house.setScene('house');
  await wait(0.2);
  await gsap.to(gold, { opacity: 0, duration: reducedMotion ? 0.3 : 1.4, ease: 'power2.out' });
  gold.remove();
  setAppState('house');
  house.markFound('cave');
  pano.interactive = true;
  house.busy = false;
}
