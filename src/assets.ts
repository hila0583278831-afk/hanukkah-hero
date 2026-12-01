// Central asset paths + device-aware variants.
export const isMobile =
  matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 760;

export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const M = './media/';
const v = (name: string) => `${M}video/${name}${isMobile ? '-720' : ''}.mp4`;

export const ASSETS = {
  pano: {
    house: `${M}images/house-360${isMobile ? '-mobile' : ''}.webp`,
    cave: `${M}images/cave-360${isMobile ? '-mobile' : ''}.webp`,
  },
  images: {
    windowLit: `${M}images/window-lit.webp`,
    windowDark: `${M}images/window-dark.webp`,
    kitchen: `${M}images/kitchen.webp`,
    drawer: `${M}images/drawer.webp`,
    jar: `${M}images/jar.webp`,
  },
  video: {
    drawerOpen: v('drawer-open'),
    descent: v('descent'),
    sealBreak: v('seal-break'),
    hanukkiah: v('hanukkiah-light'),
  },
  model: { dreidel: `${M}models/dreidel.glb` },
  audio: {
    oilFry: `${M}audio/oil-fry.mp3`,
    drawer: `${M}audio/drawer.mp3`,
    descent: `${M}audio/descent.mp3`,
    sealCrack: `${M}audio/seal-crack.mp3`,
    dreidelSpin: `${M}audio/dreidel-spin.mp3`,
    candles: `${M}audio/candles.mp3`,
    ambienceHouse: `${M}audio/ambience-house.mp3`,
    ambienceCave: `${M}audio/ambience-cave.mp3`,
  },
} as const;

/** Fetch with byte-level progress. Falls back to a fixed weight when Content-Length is missing. */
export async function fetchWithProgress(
  url: string,
  onBytes: (loaded: number, total: number) => void,
): Promise<Blob> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Failed to load ${url}`);
  const total = Number(res.headers.get('Content-Length')) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onBytes(loaded, total);
  }
  return new Blob(chunks as BlobPart[], { type: res.headers.get('Content-Type') || '' });
}
