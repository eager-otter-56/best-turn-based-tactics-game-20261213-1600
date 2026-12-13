// THUNDERHEAD hand-in program (Node 22, standard library only).
// Copies game/ and screenshots/ from the input repository to the output
// directory and writes dossier.json with the vendored make.fun library.
//   node main.ts [--input <repo>] [--output <dir>]
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.
// The output directory is never deleted; copies are sorted and chmod 0644
// so two runs write byte-identical trees.

import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

function argValue(flag: string): string | null {
  const index = process.argv.indexOf(flag);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : null;
}

const inputDir = resolve(argValue('--input') ?? here);
const outputDir = resolve(argValue('--output') ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

function copyTreeSorted(source: string, target: string): number {
  mkdirSync(target, { recursive: true });
  chmodSync(target, 0o755);
  let files = 0;
  const entries = readdirSync(source, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const from = join(source, entry.name);
    const to = join(target, entry.name);
    if (entry.isDirectory()) {
      files += copyTreeSorted(from, to);
    } else if (entry.isFile()) {
      copyFileSync(from, to);
      chmodSync(to, 0o644);
      files += 1;
    } else {
      throw new Error(`main.ts: refusing non-regular file ${from}`);
    }
  }
  return files;
}

const gameSource = join(inputDir, 'game');
const shotsSource = join(inputDir, 'screenshots');
if (!existsSync(join(gameSource, 'index.html'))) {
  console.error(`main.ts: no game/index.html under ${inputDir}`);
  process.exit(1);
}

mkdirSync(outputDir, { recursive: true });
const gameFiles = copyTreeSorted(gameSource, join(outputDir, 'game'));
const shotFiles = existsSync(shotsSource) && statSync(shotsSource).isDirectory()
  ? copyTreeSorted(shotsSource, join(outputDir, 'screenshots'))
  : 0;

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(outputDir, caps);
  const dossierPath = join(outputDir, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  chmodSync(dossierPath, 0o644);
  console.log(`THUNDERHEAD: ${gameFiles} game files, ${shotFiles} screenshots, dossier ${dossier.length} bytes -> ${outputDir}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: dossier refused (${err.limit}): ${err.message}`);
    process.exit(1);
  }
  throw err;
}
