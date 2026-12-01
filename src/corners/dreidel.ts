// Table (ה): a real 3D dreidel. Flick/drag (or tap) to spin. It dances across the table,
// wobbles as it slows, then tips over and always lands with ה facing up.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import gsap from 'gsap';
import { ASSETS, isMobile, reducedMotion } from '../assets';
import { audio } from '../audio';
import { Overlay } from '../overlay';

/** Burnt-gold letter decal for one face. */
function letterTexture(ch: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 190px Atzofen, Heebo, sans-serif';
  // burnt edge
  g.shadowColor = 'rgba(40,16,2,.9)';
  g.shadowBlur = 10;
  g.fillStyle = '#3a1b06';
  g.fillText(ch, 128, 140);
  g.shadowBlur = 0;
  // gold inlay
  const grd = g.createLinearGradient(0, 40, 0, 220);
  grd.addColorStop(0, '#ffe7a6');
  grd.addColorStop(0.5, '#d9a24a');
  grd.addColorStop(1, '#8a5a1c');
  g.fillStyle = grd;
  g.font = '700 176px Atzofen, Heebo, sans-serif';
  g.fillText(ch, 128, 140);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Procedural dark-walnut table texture. */
function woodTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = "#1f120a";
  g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 260; i++) {
    const y = Math.random() * 1024;
    g.strokeStyle = `rgba(${90 + Math.random() * 60},${50 + Math.random() * 30},${20 + Math.random() * 15},${0.08 + Math.random() * 0.12})`;
    g.lineWidth = 1 + Math.random() * 3;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 1024; x += 64) g.lineTo(x, y + Math.sin(x / 140 + i) * 6);
    g.stroke();
  }
  // plank seams
  g.fillStyle = 'rgba(0,0,0,.45)';
  for (const y of [256, 640]) g.fillRect(0, y, 1024, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return t;
}

export async function playDreidel(): Promise<boolean> {
  const ov = new Overlay('ov-dreidel', 'השולחן · סביבון');
  if (location.search.includes("flat")) return flatDreidel(ov);
  let cancelled = false;
  ov.onClose = () => { cancelled = true; finishCancel?.(); };
  let finishCancel: (() => void) | null = null;

  // ---------- scene ----------
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return flatDreidel(ov);
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  ov.stage.appendChild(renderer.domElement);
  renderer.domElement.className = 'dreidel-canvas';

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0b0603, 0.9, 2.2);
  const camera = new THREE.PerspectiveCamera(isMobile ? 50 : 30, 1, 0.01, 10);
  camera.position.set(0, 0.36, 0.95);
  const lookAt = new THREE.Vector3(0, 0.07, 0);
  camera.lookAt(lookAt);

  const table = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.62, metalness: 0.05 }),
  );
  table.rotation.x = -Math.PI / 2;
  table.receiveShadow = true;
  scene.add(table);

  scene.add(new THREE.HemisphereLight(0xffd9a0, 0x1a0c04, 0.45));
  const key = new THREE.SpotLight(0xffc98a, 2.6, 3, Math.PI / 5, 0.6, 1.4);
  key.position.set(0.35, 0.9, 0.45);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.0004;
  key.shadow.radius = 6;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xffa04a, 1.6);
  rim.position.set(-0.6, 0.4, -0.8);
  scene.add(rim);
  const candle = new THREE.PointLight(0xff9a3c, 0.6, 1.5, 2);
  candle.position.set(-0.25, 0.25, 0.25);
  scene.add(candle);

  // tip pivot -> spin -> model
  const tip = new THREE.Group();
  const spin = new THREE.Group();
  tip.add(spin);
  scene.add(tip);

  const gltf = await new GLTFLoader().loadAsync(ASSETS.model.dreidel);
  const model = gltf.scene;
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
  });
  // normalise: 0.2 units tall, tip at origin
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const k = 0.2 / size.y;
  model.scale.multiplyScalar(k);
  box.setFromObject(model);
  model.position.y -= box.min.y;
  model.position.x -= (box.min.x + box.max.x) / 2;
  model.position.z -= (box.min.z + box.max.z) / 2;
  spin.add(model);
  model.updateMatrixWorld(true);

  // Find the square body: vertical band where the mesh reaches its max width.
  const mesh = model.getObjectByProperty('isMesh', true) as THREE.Mesh;
  const pos = mesh.geometry.getAttribute('position');
  const v = new THREE.Vector3();
  
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i += 2) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    pts.push(v.clone());


  }
  // body = the widest horizontal band of the mesh
  const radial = (p: THREE.Vector3) => Math.hypot(p.x, p.z);
  const rMax = Math.max(...pts.map(radial));
  const band = pts.filter((p) => radial(p) > rMax * 0.8);
  const yMin = Math.min(...band.map((p) => p.y));
  const yMax = Math.max(...band.map((p) => p.y));
  const yMid = (yMin + yMax) / 2;
  // Face orientation: the angle whose 4 normals give the smallest max projection (the apothem).
  let faceAngle = 0, apothem = Infinity;
  for (let deg = 0; deg < 90; deg += 1) {
    const a = THREE.MathUtils.degToRad(deg);
    let m = 0;
    for (const p of band) {
      for (let k = 0; k < 4; k++) {
        const ang = a + (k * Math.PI) / 2;
        m = Math.max(m, p.x * Math.sin(ang) + p.z * Math.cos(ang));
      }
    }
    if (m < apothem) { apothem = m; faceAngle = a; }
  }
  const faceH = apothem * 1.6;

  // Faces in order around the dreidel: נ, ג, ה, פ. A plane rotated by θ about Y faces (sinθ, 0, cosθ).
  const letters: [string, number][] = [['נ', 0], ['ג', 1], ['ה', 2], ['פ', 3]];
  let heAngle = 0;
  let heMat: THREE.MeshStandardMaterial | null = null;
  for (const [ch, k] of letters) {
    const ry = faceAngle + (k * Math.PI) / 2;
    const p = new THREE.Vector3(Math.sin(ry) * apothem * 1.01, yMid, Math.cos(ry) * apothem * 1.01);
    if (ch === 'ה') heAngle = ry;
    const mat = new THREE.MeshStandardMaterial({
      map: letterTexture(ch), transparent: true, roughness: 0.4, metalness: 0.55,
      polygonOffset: true, polygonOffsetFactor: -4, emissive: new THREE.Color(0xffa040), emissiveIntensity: 0,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(faceH, faceH), mat);
    plane.position.copy(p);
    plane.rotation.y = ry;
    spin.add(plane);
    if (ch === 'ה') { heMat = mat; mat.emissiveMap = mat.map; }
  }

  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  };
  resize();
  addEventListener('resize', resize);

  // ---------- simulation ----------
  let hintTween: gsap.core.Tween | null = null;
  let mode: 'idle' | 'spinning' | 'falling' | 'done' = 'idle';
  let omega = 0; // rad/s
  let omega0 = 1;
  let psi = 0.6; // spin angle
  let precess = 0;
  let tilt = 0;
  let t = 0;
  let fall = 0; // 0..1 tipping progress
  const center = new THREE.Vector2();

  // idle: it stands with a tiny breath
  const clock = { last: performance.now() };
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - clock.last) / 1000);
    clock.last = now;
    t += dt;
    if (mode === 'spinning') {
      psi += omega * dt;
      omega = Math.max(0, omega * Math.exp(-0.22 * dt) - 0.9 * dt);
      const slow = 1 - omega / omega0;
      tilt = 0.02 + 0.28 * slow * slow + 0.02 * Math.sin(t * 9);
      precess += (2.5 + omega * 0.25) * dt;
      // "dance": wander on a small loop across the table
      center.set(Math.sin(t * 1.3) * 0.05 * (0.4 + slow), Math.sin(t * 0.9) * 0.035 * (0.4 + slow));
      if (omega < 4.5) startFall();
    } else if (mode === 'idle') {
      psi += dt * 0.25;
      tilt = 0;
    }
    tip.position.set(center.x, 0, center.y);
    if (mode !== 'falling' && mode !== 'done') {
      tip.rotation.set(Math.cos(precess) * tilt, 0, Math.sin(precess) * tilt);
    }
    spin.rotation.y = psi;
    if (heMat && mode === 'done') heMat.emissiveIntensity = 0.55 + Math.sin(t * 3) * 0.15;
    candle.intensity = 0.55 + Math.sin(t * 13) * 0.05 + Math.sin(t * 7.3) * 0.05;
    renderer.render(scene, camera);
  });

  let resolveFall!: () => void;
  const fallen = new Promise<void>((r) => (resolveFall = r));
  const startFall = () => {
    if (mode !== 'spinning') return;
    mode = 'falling';
    // land with ה toward the camera (+z): heAngle + psi ≡ 0 (mod 2π), at least one more turn
    const base = -heAngle;
    let target = base + Math.ceil((psi - base) / (Math.PI * 2)) * Math.PI * 2;
    if (target - psi < Math.PI * 1.5) target += Math.PI * 2;
    const st = { psi, tilt, fall: 0 };
    const rx0 = tip.rotation.x, rz0 = tip.rotation.z;
    gsap.timeline({ onComplete: () => { mode = 'done'; resolveFall(); } })
      .to(st, {
        psi: target, duration: reducedMotion ? 0.4 : 1.6, ease: 'power2.out',
        onUpdate: () => { psi = st.psi; },
      })
      .to(st, {
        fall: 1, duration: reducedMotion ? 0.3 : 0.75, ease: 'bounce.out',
        onUpdate: () => {
          fall = st.fall;
          // fall away from camera so the camera-facing face (ה) turns upward
          tip.rotation.x = THREE.MathUtils.lerp(rx0, -1.2, fall);
          tip.rotation.z = THREE.MathUtils.lerp(rz0, 0, fall);
          tip.position.y = -0.012 * fall;
        },
      }, '-=0.35')
      .to(camera.position, {
        x: 0, y: 0.46, z: 0.6, duration: 1.6, ease: 'power2.inOut',
        onUpdate: () => camera.lookAt(lookAt.set(center.x, 0.03, center.y - 0.06)),
      }, '-=0.2');
  };

  const kick = (power: number) => {
    if (mode !== 'idle') return;
    omega0 = omega = THREE.MathUtils.clamp(power, 16, 42);
    mode = 'spinning';
    ov.step('');
    ov.hideClose();
    audio.play(ASSETS.audio.dreidelSpin, 0.9);
    hintTween?.kill();
    gsap.to(hint, { autoAlpha: 0, duration: 0.4 });
  };

  // ---------- input: flick or tap ----------
  const hint = document.createElement('div');
  hint.className = 'dreidel-hint';
  hint.innerHTML = '<svg aria-hidden="true" width="64" height="24" viewBox="0 0 64 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h52"/><path d="M48 5l8 7-8 7"/></svg>';
  ov.stage.appendChild(hint);
  const spinBtn = document.createElement('button');
  spinBtn.type = 'button';
  spinBtn.className = 'pill-btn spin-btn';
  spinBtn.textContent = 'סובבו';
  spinBtn.setAttribute('aria-label', 'סובבו את הסביבון');
  ov.stage.appendChild(spinBtn);
  spinBtn.addEventListener('click', () => { kick(30); gsap.to(spinBtn, { autoAlpha: 0, duration: 0.3 }); });

  let sx = 0, st0 = 0, dragging = false;
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => { dragging = true; sx = e.clientX; st0 = performance.now(); });
  addEventListener('pointerup', onUp);
  function onUp(e: PointerEvent) {
    if (!dragging) return;
    dragging = false;
    const dx = Math.abs(e.clientX - sx);
    const dt = Math.max(30, performance.now() - st0);
    const v = dx / dt; // px per ms
    kick(dx < 8 ? 26 : 12 + v * 22);
    gsap.to(spinBtn, { autoAlpha: 0, duration: 0.3 });
  }

  await ov.open();
  ov.step('גררו את הסביבון הצידה, או לחצו על "סובבו"');
  hintTween = gsap.fromTo(hint, { x: -30, autoAlpha: 0 }, { x: 30, autoAlpha: 1, duration: 1.2, repeat: -1, yoyo: true, ease: 'sine.inOut' });

  await Promise.race([fallen, new Promise<void>((r) => (finishCancel = r))]);

  if (!cancelled) {
    const caption = document.createElement('p');
    caption.className = 'ov-caption';
    caption.textContent = 'ה · הסביבון נפל על ה';
    ov.stage.appendChild(caption);
    gsap.fromTo(caption, { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.6, delay: 0.6 });
    await new Promise((r) => setTimeout(r, 2600));
  }

  await ov.close();
  renderer.setAnimationLoop(null);
  removeEventListener('resize', resize);
  removeEventListener('pointerup', onUp);
  renderer.dispose();
  return !cancelled;
}

/** No-WebGL version: the dreidel photo spins with CSS, wobbles and settles, then ה glows. */
async function flatDreidel(ov: Overlay): Promise<boolean> {
  let cancelled = false;
  const cancel = new Promise<void>((r) => (ov.onClose = () => { cancelled = true; r(); }));
  const wrap = document.createElement('div');
  wrap.className = 'flat-dreidel';
  wrap.innerHTML = `<img src="./media/images/dreidel-ref.webp" alt="סביבון עץ זית" draggable="false"><span class="flat-he">ה</span>`;
  ov.stage.appendChild(wrap);
  const img = wrap.querySelector('img')!;
  const he = wrap.querySelector<HTMLElement>('.flat-he')!;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'pill-btn spin-btn';
  btn.textContent = 'סובבו';
  ov.stage.appendChild(btn);
  await ov.open();
  ov.step('לחצו על "סובבו" כדי לסובב את הסביבון');
  await Promise.race([new Promise<void>((r) => btn.addEventListener('click', () => r(), { once: true })), cancel]);
  if (!cancelled) {
    ov.step('');
    ov.hideClose();
    gsap.to(btn, { autoAlpha: 0, duration: 0.3 });
    audio.play(ASSETS.audio.dreidelSpin, 0.9);
    await gsap.timeline()
      .to(img, { rotateY: 360 * 9, duration: reducedMotion ? 0.5 : 3.6, ease: 'power2.out' })
      .to(img, { rotate: 8, duration: 0.25, yoyo: true, repeat: 5, ease: 'sine.inOut' }, 2.2)
      .to(img, { rotate: 0, filter: 'brightness(.6)', duration: 0.4 })
      .fromTo(he, { autoAlpha: 0, scale: 0.6 }, { autoAlpha: 1, scale: 1, duration: 0.7, ease: 'back.out(2)' });
    const caption = document.createElement('p');
    caption.className = 'ov-caption';
    caption.textContent = 'ה · הסביבון נפל על ה';
    ov.stage.appendChild(caption);
    await gsap.fromTo(caption, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.6 });
    await new Promise((r) => setTimeout(r, 1800));
  }
  await ov.close();
  return !cancelled;
}
