// Gera tests/fixtures/midia/teste-20s.mp4: vídeo de prova de 20 s (testsrc 640x360 + tom senoidal).
// Requer ffmpeg no PATH. Saída: H.264 baseline, AAC, -movflags +faststart.
import { spawnSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const destino = resolve(raiz, 'tests/fixtures/midia/teste-20s.mp4');
mkdirSync(dirname(destino), { recursive: true });

const args = [
  '-y',
  '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30:duration=20',
  '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=20',
  '-map', '0:v', '-map', '1:a',
  '-c:v', 'libx264', '-profile:v', 'baseline', '-level', '3.0', '-pix_fmt', 'yuv420p',
  '-preset', 'medium', '-crf', '28',
  '-c:a', 'aac', '-b:a', '96k', '-ac', '1',
  '-t', '20',
  '-movflags', '+faststart',
  destino,
];

const r = spawnSync('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' });
if (r.error || r.status !== 0) {
  console.error('ffmpeg falhou:', r.error?.message ?? r.stderr.slice(-2000));
  process.exit(1);
}

const bytes = statSync(destino).size;
if (bytes >= 1024 * 1024) {
  console.error(`teste-20s.mp4 com ${bytes} bytes, acima de 1 MB`);
  process.exit(1);
}
console.log(`${destino} (${bytes} bytes)`);
