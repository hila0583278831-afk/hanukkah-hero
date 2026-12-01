// Equirectangular panorama viewer (Three.js): drag/touch/gyro/keyboard look with inertia,
// wheel zoom, and a full-screen "flashlight" pass that darkens everything but a soft circle.
import * as THREE from 'three';
import { isMobile, reducedMotion } from './assets';

/** Equirect UV (u right, v down, 0..1) -> unit direction in the inverted sphere's space. */
export function uvToDir(u: number, v: number, out = new THREE.Vector3()) {
  const phi = u * Math.PI * 2;
  const theta = v * Math.PI;
  return out.set(Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
}

/** yaw/pitch (radians) that look straight at an equirect UV. */
export function uvToYawPitch(u: number, v: number) {
  return { yaw: u * Math.PI * 2, pitch: (0.5 - v) * Math.PI };
}

const PITCH_LIMIT = THREE.MathUtils.degToRad(35);
const isTouch = matchMedia('(hover: none)').matches;

const flashVert = /* glsl */ `
  void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const flashFrag = /* glsl */ `
  precision highp float;
  uniform vec2 uPointer;    // drawing-buffer pixels, origin bottom-left
  uniform float uClear;     // fully lit radius (px)
  uniform float uFar;       // radius where darkness reaches uMax (px)
  uniform float uMax;       // max darkness 0..1
  uniform float uStrength;  // 0 = no flashlight, 1 = full
  uniform float uTime;
  void main() {
    float d = distance(gl_FragCoord.xy, uPointer);
    // tiny breathing on the beam edge so it feels hand-held
    float wobble = 1.0 + 0.015 * sin(uTime * 2.3) + 0.01 * sin(uTime * 5.1);
    float t = smoothstep(uClear * wobble, uFar, d);
    t = pow(t, 0.8);
    float a = uMax * t * uStrength;
    // warm, slightly brown darkness instead of flat black
    gl_FragColor = vec4(0.020, 0.012, 0.008, a);
  }
`;

/** What the house/cave code needs from a viewer (WebGL Panorama or the flat fallback). */
export interface View {
  yaw: number;
  pitch: number;
  drift: number;
  interactive: boolean;
  hasInteracted: boolean;
  onFirstInteraction: (() => void) | null;
  baseFov: number;
  camera: { fov: number };
  flash: { uniforms: { uStrength: { value: number } } };
  flashClear: number;
  flashFar: number;
  flashMax: number;
  readonly dragDistance: number;
  readonly lightPos: { x: number; y: number };
  setTexture(source: Blob | string): Promise<void>;
  lookAtUV(u: number, v: number): void;
  turnTo(u: number, v: number): { yaw: number; pitch: number };
  project(u: number, v: number): { x: number; y: number; facing: number } | null;
  onTick(fn: (dt: number) => void): () => boolean;
  setFov(f: number): void;
  enableGyro(): Promise<void>;
  stop(): void;
}

export class Panorama implements View {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  yaw = 0;
  pitch = 0;
  /** Slow automatic drift in rad/s (intro). Stops on first interaction. */
  drift = 0;
  baseFov = isMobile ? 80 : 70;
  minFov = 45;
  /** When false, input is ignored (intro, overlays). */
  interactive = false;
  /** Set true once the visitor moved the view themselves. */
  hasInteracted = false;
  onFirstInteraction: (() => void) | null = null;

  // flashlight
  private flashScene = new THREE.Scene();
  private flashCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  flash: THREE.ShaderMaterial & { uniforms: { uStrength: { value: number } } };
  /** Flashlight radii in CSS px. */
  flashClear = 110;
  flashFar = 700;
  flashMax = 0.88;
  private pointer = new THREE.Vector2(innerWidth / 2, innerHeight / 2); // CSS px, target
  private light = new THREE.Vector2(innerWidth / 2, innerHeight / 2); // smoothed

  private last = performance.now();
  private target = new THREE.Vector3();
  private tickers = new Set<(dt: number) => void>();

  // input state
  private dragging = false;
  private dragId = -1;
  private lastX = 0;
  private lastY = 0;
  private lastT = 0;
  private velYaw = 0;
  private velPitch = 0;
  private moved = 0;
  private keys = new Set<string>();
  private gyro: { a0: number; b0: number; yaw0: number; pitch0: number } | null = null;
  private gyroYaw = 0;
  private gyroPitch = 0;
  /** Pixels moved during the current/last drag; lets hotspots ignore click-after-drag. */
  get dragDistance() { return this.moved; }

  constructor(host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.5 : 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.autoClear = false;
    host.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(this.baseFov, 1, 0.1, 100);
    const geo = new THREE.SphereGeometry(50, 96, 64);
    geo.scale(-1, 1, 1); // look from the inside, un-mirrored
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.scene.add(this.mesh);

    this.flash = new THREE.ShaderMaterial({
      vertexShader: flashVert,
      fragmentShader: flashFrag,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uPointer: { value: new THREE.Vector2() },
        uClear: { value: 110 },
        uFar: { value: 700 },
        uMax: { value: 0.88 },
        uStrength: { value: 0 },
        uTime: { value: 0 },
      },
    }) as Panorama['flash'];
    this.flashScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.flash));

    this.resize();
    addEventListener('resize', () => this.resize());
    this.bindInput();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /** Decode an image blob/URL into an equirect texture and show it. */
  async setTexture(source: Blob | string) {
    const url = typeof source === 'string' ? source : URL.createObjectURL(source);
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    const old = this.mesh.material.map;
    this.mesh.material.map = tex;
    this.mesh.material.needsUpdate = true;
    old?.dispose();
    this.renderer.initTexture(tex);
  }

  lookAtUV(u: number, v: number) {
    const { yaw, pitch } = uvToYawPitch(u, v);
    this.yaw = yaw;
    this.pitch = pitch;
  }

  onTick(fn: (dt: number) => void) {
    this.tickers.add(fn);
    return () => this.tickers.delete(fn);
  }

  setFov(fov: number) {
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  /** Screen position (CSS px) of an equirect UV, or null when it's behind the camera. */
  private tmp = new THREE.Vector3();
  project(u: number, v: number): { x: number; y: number; facing: number } | null {
    const p = uvToDir(u, v, this.tmp).multiplyScalar(40);
    const facing = p.clone().normalize().dot(this.target);
    if (facing < 0.15) return null;
    p.project(this.camera);
    if (p.z > 1) return null;
    return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight, facing };
  }

  /** Animate the camera to face a UV (shortest way around). */
  turnTo(u: number, v: number) {
    const { yaw, pitch } = uvToYawPitch(u, v);
    let d = yaw - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    return { yaw: this.yaw + d, pitch: THREE.MathUtils.clamp(pitch, -PITCH_LIMIT, PITCH_LIMIT) };
  }

  /** Ask for iOS motion permission (must run inside a user gesture). */
  async enableGyro() {
    if (!isTouch) return;
    const DOE = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    try {
      if (DOE && typeof DOE.requestPermission === 'function') {
        if ((await DOE.requestPermission()) !== 'granted') return;
      }
    } catch {
      return;
    }
    addEventListener('deviceorientation', (e) => {
      if (e.alpha == null || e.beta == null || !this.interactive) return;
      const a = THREE.MathUtils.degToRad(e.alpha);
      const b = THREE.MathUtils.degToRad(e.beta);
      if (!this.gyro) {
        this.gyro = { a0: a, b0: b, yaw0: this.gyroYaw, pitch0: this.gyroPitch };
        return;
      }
      let da = a - this.gyro.a0;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      const portrait = innerHeight >= innerWidth;
      this.gyroYaw = -da;
      this.gyroPitch = portrait ? (b - this.gyro.b0) : 0;
    });
  }

  private bindInput() {
    const canvas = this.renderer.domElement;
    const isUi = (t: EventTarget | null) => t instanceof Element && !!t.closest('button, a, [data-ui]');

    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') this.pointer.set(e.clientX, e.clientY);
      if (!this.dragging || e.pointerId !== this.dragId) return;
      const now = performance.now();
      const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY;
      this.moved += Math.abs(dx) + Math.abs(dy);
      const k = THREE.MathUtils.degToRad(this.camera.fov) / innerHeight;
      this.yaw -= dx * k;
      this.pitch += dy * k;
      const dt = Math.max(1, now - this.lastT) / 1000;
      this.velYaw = THREE.MathUtils.lerp(this.velYaw, (-dx * k) / dt, 0.4);
      this.velPitch = THREE.MathUtils.lerp(this.velPitch, (dy * k) / dt, 0.4);
      this.lastX = e.clientX; this.lastY = e.clientY; this.lastT = now;
      if (this.moved > 6) this.markInteracted();
    });
    addEventListener('pointerdown', (e) => {
      // every new press starts a fresh gesture, so a click after an earlier drag still counts
      this.moved = 0;
      if (!this.interactive || isUi(e.target) || e.button > 0) return;
      this.dragging = true;
      this.dragId = e.pointerId;
      this.moved = 0;
      this.lastX = e.clientX; this.lastY = e.clientY; this.lastT = performance.now();
      this.velYaw = this.velPitch = 0;
      document.body.classList.add('is-dragging');
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.dragId) return;
      this.dragging = false;
      this.dragId = -1;
      // no fling if the pointer rested before release
      if (performance.now() - this.lastT > 80) this.velYaw = this.velPitch = 0;
      document.body.classList.remove('is-dragging');
    };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);

    canvas.addEventListener('wheel', (e) => {
      if (!this.interactive) return;
      e.preventDefault();
      const f = THREE.MathUtils.clamp(this.camera.fov + e.deltaY * 0.03, this.minFov, this.baseFov + 6);
      this.setFov(f);
      this.markInteracted();
    }, { passive: false });
    // wheel events land on overlays too
    addEventListener('wheel', (e) => {
      if (!this.interactive || e.target === canvas) return;
      const f = THREE.MathUtils.clamp(this.camera.fov + e.deltaY * 0.03, this.minFov, this.baseFov + 6);
      this.setFov(f);
    }, { passive: true });

    addEventListener('keydown', (e) => {
      if (!this.interactive) return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        this.keys.add(e.key);
        this.markInteracted();
      }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key));
    addEventListener('blur', () => this.keys.clear());
  }

  private markInteracted() {
    this.drift = 0;
    if (!this.hasInteracted) {
      this.hasInteracted = true;
      this.onFirstInteraction?.();
    }
  }

  private resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // keep a comfortable horizontal view in portrait
    this.baseFov = w < h ? 90 : isMobile ? 80 : 70;
    this.camera.updateProjectionMatrix();
    if (isTouch) this.pointer.set(w / 2, h * 0.5);
  }

  private frame() {
    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;

    if (!reducedMotion) this.yaw += this.drift * dt;

    // inertia
    if (!this.dragging) {
      this.yaw += this.velYaw * dt;
      this.pitch += this.velPitch * dt;
      const decay = Math.pow(0.04, dt); // ~96% loss per second
      this.velYaw *= decay;
      this.velPitch *= decay;
    }
    // keyboard
    if (this.keys.size) {
      const s = 1.4 * dt;
      if (this.keys.has('ArrowLeft')) this.yaw -= s;
      if (this.keys.has('ArrowRight')) this.yaw += s;
      if (this.keys.has('ArrowUp')) this.pitch += s * 0.7;
      if (this.keys.has('ArrowDown')) this.pitch -= s * 0.7;
    }
    this.pitch = THREE.MathUtils.clamp(this.pitch, -PITCH_LIMIT, PITCH_LIMIT);

    const lon = this.yaw + this.gyroYaw;
    const lat = THREE.MathUtils.clamp(this.pitch + this.gyroPitch, -PITCH_LIMIT, PITCH_LIMIT);
    this.target.set(Math.cos(lon) * Math.cos(lat), Math.sin(lat), Math.sin(lon) * Math.cos(lat));
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();

    // flashlight follows the pointer with a little lag (feels hand-held)
    if (isTouch) this.pointer.set(innerWidth / 2, innerHeight * 0.5);
    this.light.lerp(this.pointer, 1 - Math.pow(0.0005, dt));
    const pr = this.renderer.getPixelRatio();
    const u = this.flash.uniforms;
    u.uPointer.value.set(this.light.x * pr, (innerHeight - this.light.y) * pr);
    u.uClear.value = this.flashClear * pr;
    u.uFar.value = this.flashFar * pr;
    u.uMax.value = this.flashMax;
    u.uTime.value = now / 1000;

    this.tickers.forEach((fn) => fn(dt));

    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (u.uStrength.value > 0.001) this.renderer.render(this.flashScene, this.flashCam);
  }

  stop() { this.renderer.setAnimationLoop(null); }

  /** Current flashlight centre in CSS px. */
  get lightPos() { return this.light; }
}

export function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}
