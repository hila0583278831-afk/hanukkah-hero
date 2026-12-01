// Prepares raw Magnific exports + repo assets into optimised files under public/.
// Usage: npm run prepare-assets   (add --force to rebuild everything)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import subsetFont from 'subset-font';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = path.join(ROOT, 'assets', '_magnific');
const REPO_IMG = path.join(ROOT, 'assets', 'images');
const FONTS = path.join(ROOT, 'assets', 'fonts');
const OUT = path.join(ROOT, 'public', 'media');
const OUT_FONTS = path.join(ROOT, 'public', 'fonts');
const FORCE = process.argv.includes('--force');

// ---------- ffmpeg lookup (PATH first, then the winget install folder) ----------
function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  const probe = spawnSync('ffmpeg', ['-version']);
  if (probe.status === 0) return 'ffmpeg';
  const base = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  if (fs.existsSync(base)) {
    for (const pkg of fs.readdirSync(base).filter((d) => d.startsWith('Gyan.FFmpeg'))) {
      for (const sub of fs.readdirSync(path.join(base, pkg))) {
        const exe = path.join(base, pkg, sub, 'bin', 'ffmpeg.exe');
        if (fs.existsSync(exe)) return exe;
      }
    }
  }
  throw new Error('ffmpeg not found. Install it (winget install Gyan.FFmpeg) or set FFMPEG=path');
}
const FFMPEG = findFfmpeg();

function ff(args) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('ffmpeg failed: ' + args.join(' '));
}

// ---------- helpers ----------
const rawFiles = fs.existsSync(RAW) ? fs.readdirSync(RAW) : [];
function findRaw(id) {
  const f = rawFiles.find((n) => path.parse(n).name.endsWith('_' + id) || path.parse(n).name.endsWith(id));
  return f ? path.join(RAW, f) : null;
}
function fresh(out, src) {
  if (FORCE || !fs.existsSync(out)) return false;
  return fs.statSync(out).mtimeMs >= fs.statSync(src).mtimeMs;
}
function ensureDir(p) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
}
const kb = (p) => (fs.statSync(p).size / 1024).toFixed(0) + ' KB';
function log(target, out) {
  console.log('  ✓', target.padEnd(26), path.relative(ROOT, out), kb(out));
}

// ---------- manifest ----------
const IMAGES = [
  { id: 'jUm4l8yLD0', target: 'images/house-360', pano: true, repo: 'house-360.jpg' },
  { id: '1l8OjoYr4r', target: 'images/cave-360', pano: true, repo: 'cave-360.jpg' },
  { id: 'jUm4O4VLD0', target: 'images/window-lit', repo: 'window-lit.jpg' },
  { id: '5jXw6PJKxe', target: 'images/window-dark' },
  { id: 'SyC3Wy5Ub8', target: 'images/kitchen' },
  { id: 'dtiEkahXSL', target: 'images/drawer' },
  { id: 'ovZFxHr829', target: 'images/jar' },
  { id: 'nVUBfapYQD', target: 'images/dreidel-ref' },
];
const VIDEOS = [
  { id: 'ovZFSXB829', target: 'video/drawer-open' },
  { id: '5jXwGkCKxe', target: 'video/descent' },
  { id: 'ksoJnjE16B', target: 'video/seal-break' },
  { id: 'Xm3ugm0Bfo', target: 'video/hanukkiah-light' },
];
const MODELS = [{ id: 'Do9aj8Apcl', target: 'models/dreidel.glb' }];
const AUDIO = [
  { id: 'cpJIKFY0eP', target: 'audio/oil-fry' },
  { id: 'vQYkPJZa47', target: 'audio/drawer' },
  { id: 'JNFABXBOq4', target: 'audio/descent' },
  { id: 'rgIyWc2xtc', target: 'audio/seal-crack' },
  { id: 'IfAq7yltvE', target: 'audio/dreidel-spin' },
  { id: '5jXwGc3Kxe', target: 'audio/candles' },
  { id: 'ksoJnMR16B', target: 'audio/ambience-house' },
  { id: 'rgIyWeCxtc', target: 'audio/ambience-cave' },
];

const missing = [];

// ---------- images ----------
async function doImages() {
  console.log('\nImages');
  for (const it of IMAGES) {
    const repo = it.repo && path.join(REPO_IMG, it.repo);
    const src = repo && fs.existsSync(repo) ? repo : findRaw(it.id);
    if (!src) { missing.push(it.target); continue; }
    const variants = it.pano
      ? [{ suffix: '', w: 4096, h: 2048 }, { suffix: '-mobile', w: 2048, h: 1024 }]
      : [{ suffix: '', w: 1920 }];
    for (const v of variants) {
      const out = path.join(OUT, it.target + v.suffix + '.webp');
      if (!fresh(out, src)) {
        ensureDir(out);
        let img = sharp(src, { limitInputPixels: false });
        img = v.h ? img.resize(v.w, v.h, { fit: 'fill' }) : img.resize({ width: v.w, withoutEnlargement: true });
        await img.webp({ quality: it.pano ? 80 : 82, effort: 5 }).toFile(out);
      }
      log(it.target + v.suffix, out);
    }
  }
}

// ---------- videos ----------
function doVideos() {
  console.log('\nVideos');
  for (const it of VIDEOS) {
    const src = findRaw(it.id);
    if (!src) { missing.push(it.target); continue; }
    for (const [suffix, h] of [['', 1080], ['-720', 720]]) {
      const out = path.join(OUT, it.target + suffix + '.mp4');
      if (!fresh(out, src)) {
        ensureDir(out);
        ff(['-i', src, '-an', '-vf', `scale=-2:'min(${h},ih)':flags=lanczos`, '-c:v', 'libx264',
          '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
      }
      log(it.target + suffix, out);
    }
    const first = path.join(OUT, it.target + '-first.webp');
    const last = path.join(OUT, it.target + '-last.webp');
    if (!fresh(first, src)) ff(['-i', src, '-frames:v', '1', '-vf', "scale='min(1920,iw)':-2", '-c:v', 'libwebp', '-quality', '82', first]);
    if (!fresh(last, src)) ff(['-sseof', '-0.25', '-i', src, '-update', '1', '-vf', "scale='min(1920,iw)':-2", '-c:v', 'libwebp', '-quality', '82', last]);
    log(it.target + '-first', first);
    log(it.target + '-last', last);
  }
}

// ---------- models ----------
function doModels() {
  console.log('\nModels');
  for (const it of MODELS) {
    const src = findRaw(it.id);
    if (!src) { missing.push(it.target); continue; }
    const out = path.join(OUT, it.target);
    if (!fresh(out, src)) { ensureDir(out); fs.copyFileSync(src, out); }
    log(it.target, out);
  }
}

// ---------- audio (EBU R128 loudness normalisation) ----------
function doAudio() {
  console.log('\nAudio');
  for (const it of AUDIO) {
    const src = findRaw(it.id);
    if (!src) { missing.push(it.target); continue; }
    const out = path.join(OUT, it.target + '.mp3');
    const ambience = it.target.includes('ambience');
    if (!fresh(out, src)) {
      ensureDir(out);
      ff(['-i', src, '-af', `loudnorm=I=${ambience ? -24 : -18}:TP=-1.5:LRA=11`, '-ar', '44100',
        '-c:a', 'libmp3lame', '-b:a', ambience ? '128k' : '160k', out]);
    }
    log(it.target, out);
  }
}

// ---------- fonts: OTF -> subset WOFF2 ----------
async function doFonts() {
  console.log('\nFonts');
  let chars = '';
  for (let c = 0x20; c <= 0x7e; c++) chars += String.fromCharCode(c); // Basic Latin, digits, punctuation
  for (let c = 0x0590; c <= 0x05ff; c++) chars += String.fromCharCode(c); // Hebrew
  chars += '°·–—‘’“”„…•←→״׳₪ ';
  for (const f of fs.readdirSync(FONTS).filter((n) => n.endsWith('.otf'))) {
    const src = path.join(FONTS, f);
    const out = path.join(OUT_FONTS, f.replace(/\.otf$/, '.woff2'));
    if (!fresh(out, src)) {
      ensureDir(out);
      const buf = await subsetFont(fs.readFileSync(src), chars, { targetFormat: 'woff2' });
      fs.writeFileSync(out, buf);
    }
    log(f, out);
  }
}

console.log('ffmpeg:', FFMPEG);
await doFonts();
await doImages();
doModels();
doAudio();
doVideos();
if (missing.length) {
  console.warn('\n⚠ Missing sources for:', missing.join(', '));
  process.exitCode = 1;
} else {
  console.log('\nAll assets ready.');
}
