// Tiny Web Audio mixer: one master gain (mute toggle), looping ambience beds, one-shot effects.
type Bed = { src: AudioBufferSourceNode; gain: GainNode; base?: number };

class AudioMixer {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  private raw = new Map<string, ArrayBuffer | Promise<ArrayBuffer>>();
  private decoded = new Map<string, AudioBuffer>();
  private beds = new Map<string, Bed>();
  muted = false;

  /** Register an already-downloaded file (from the preloader) so we don't fetch it twice. */
  provide(url: string, data: ArrayBuffer) {
    this.raw.set(url, data);
  }

  /** Must be called from a user gesture (autoplay policy). */
  async unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  private async buffer(url: string): Promise<AudioBuffer> {
    const hit = this.decoded.get(url);
    if (hit) return hit;
    let data = this.raw.get(url);
    if (!data) {
      data = fetch(url).then((r) => r.arrayBuffer());
      this.raw.set(url, data);
    }
    const buf = await this.ctx!.decodeAudioData((await data).slice(0));
    this.decoded.set(url, buf);
    return buf;
  }

  /** Fade in a looping bed. */
  async playBed(url: string, volume = 0.7, fade = 2.5) {
    if (!this.ctx || this.beds.has(url)) return;
    const buf = await this.buffer(url);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = this.ctx.createGain();
    const t = this.ctx.currentTime;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + fade);
    src.connect(gain).connect(this.master!);
    src.start();
    this.beds.set(url, { src, gain, base: volume });
  }

  stopBed(url: string, fade = 2) {
    const bed = this.beds.get(url);
    if (!bed || !this.ctx) return;
    const t = this.ctx.currentTime;
    bed.gain.gain.cancelScheduledValues(t);
    bed.gain.gain.setValueAtTime(bed.gain.gain.value, t);
    bed.gain.gain.linearRampToValueAtTime(0, t + fade);
    bed.src.stop(t + fade + 0.05);
    this.beds.delete(url);
  }

  /** Lower (or restore with 1) every running bed, so a corner's own sound sits on top. */
  duck(level: number, fade = 0.8) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const bed of this.beds.values()) {
      const g = bed.gain.gain;
      if (bed.base == null) bed.base = g.value;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(bed.base * level, t + fade);
    }
  }

  async play(url: string, volume = 1) {
    if (!this.ctx) return;
    const buf = await this.buffer(url);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain).connect(this.master!);
    src.start();
    return src;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(m ? 0 : 1, t, 0.12);
    }
  }
}

export const audio = new AudioMixer();
