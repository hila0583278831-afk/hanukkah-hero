// No-WebGL fallback: the equirect image becomes a draggable CSS strip with the same API the
// house/cave code uses, so the whole experience can still be finished.
import type { View } from './panorama';

export class FlatPano implements View {
  yaw = 0;
  pitch = 0;
  drift = 0;
  interactive = false;
  hasInteracted = false;
  onFirstInteraction: (() => void) | null = null;
  baseFov = 70;
  camera = { fov: 70 };
  flash = { uniforms: { uStrength: { value: 0 } } };
  flashClear = 110;
  flashFar = 700;
  flashMax = 0.88;
  private strip: HTMLDivElement;
  private imgs: HTMLImageElement[] = [];
  private shade: HTMLDivElement;
  private pointer = { x: innerWidth / 2, y: innerHeight / 2 };
  private light = { x: innerWidth / 2, y: innerHeight / 2 };
  private moved = 0;
  private tickers = new Set<(dt: number) => void>();
  private running = true;
  get dragDistance() { return this.moved; }
  get lightPos() { return this.light; }

  constructor(host: HTMLElement) {
    this.strip = document.createElement('div');
    this.strip.className = 'flat-strip';
    for (let i = 0; i < 3; i++) {
      const im = document.createElement('img');
      im.alt = '';
      im.draggable = false;
      this.imgs.push(im);
      this.strip.appendChild(im);
    }
    this.shade = document.createElement('div');
    this.shade.className = 'flat-shade';
    host.append(this.strip, this.shade);

    let dragging = false, lx = 0, ly = 0;
    const isUi = (t: EventTarget | null) => t instanceof Element && !!t.closest('button, a, [data-ui]');
    addEventListener('pointerdown', (e) => {
      this.moved = 0;
      if (!this.interactive || isUi(e.target)) return;
      dragging = true; lx = e.clientX; ly = e.clientY; this.moved = 0;
    });
    addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') { this.pointer.x = e.clientX; this.pointer.y = e.clientY; }
      if (!dragging) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      this.moved += Math.abs(dx) + Math.abs(dy);
      const W = this.W();
      this.yaw -= (dx / W) * Math.PI * 2;
      this.pitch += (dy / this.H()) * Math.PI;
      if (this.moved > 6 && !this.hasInteracted) { this.hasInteracted = true; this.onFirstInteraction?.(); }
    });
    addEventListener('pointerup', () => { dragging = false; });
    let last = performance.now();
    const loop = (t: number) => {
      if (!this.running) return;
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      this.yaw += this.drift * dt;
      this.tickers.forEach((f) => f(dt));
      this.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  private H() { return innerHeight * 1.35; }
  private W() { return this.H() * 2; }
  private center() {
    const uc = (((this.yaw / (Math.PI * 2)) % 1) + 1) % 1;
    const maxV = (this.H() - innerHeight) / 2 / this.H();
    const vc = 0.5 - Math.max(-maxV, Math.min(maxV, this.pitch / Math.PI));
    return { uc, vc };
  }

  private render() {
    const W = this.W(), H = this.H();
    const { uc, vc } = this.center();
    const left = innerWidth / 2 - uc * W;
    const top = innerHeight / 2 - vc * H;
    this.imgs.forEach((im, i) => {
      im.style.cssText = `width:${W}px;height:${H}px;transform:translate(${left + (i - 1) * W}px,${top}px)`;
    });
    this.light.x += (this.pointer.x - this.light.x) * 0.2;
    this.light.y += (this.pointer.y - this.light.y) * 0.2;
    const s = this.flash.uniforms.uStrength.value;
    this.shade.style.opacity = String(s);
    this.shade.style.background = `radial-gradient(circle at ${this.light.x}px ${this.light.y}px, rgba(5,3,2,0) ${this.flashClear}px, rgba(5,3,2,${this.flashMax}) ${this.flashFar}px)`;
  }

  async setTexture(source: Blob | string) {
    const url = typeof source === 'string' ? source : URL.createObjectURL(source);
    await Promise.all(this.imgs.map((im) => { im.src = url; return im.decode().catch(() => undefined); }));
  }

  lookAtUV(u: number, v: number) { this.yaw = u * Math.PI * 2; this.pitch = (0.5 - v) * Math.PI; }
  turnTo(u: number, v: number) {
    let d = u * Math.PI * 2 - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    return { yaw: this.yaw + d, pitch: (0.5 - v) * Math.PI };
  }
  project(u: number, v: number) {
    const W = this.W(), H = this.H();
    const { uc, vc } = this.center();
    let du = u - uc;
    du -= Math.round(du);
    const x = innerWidth / 2 + du * W;
    const y = innerHeight / 2 + (v - vc) * H;
    if (x < -200 || x > innerWidth + 200) return null;
    return { x, y, facing: 1 };
  }
  onTick(fn: (dt: number) => void) { this.tickers.add(fn); return () => this.tickers.delete(fn); }
  setFov(f: number) { this.camera.fov = f; }
  async enableGyro() { /* not available without WebGL path */ }
  stop() { this.running = false; }
}
