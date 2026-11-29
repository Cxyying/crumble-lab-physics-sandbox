import { cpSync, lstatSync, mkdirSync, mkdtempSync, openSync, closeSync, readSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const submissionCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const source = fileURLToPath(new URL('.', import.meta.url));
const destination = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
if (resolve(source) === destination) throw new Error('Use a separate directory for MAKEFUN_OUTPUT_DIR.');
mkdirSync(destination, { recursive: true });
const stage = mkdtempSync(join(destination, '.crumble-'));

try {
  for (const name of ['game', 'screenshots']) {
    const input = join(source, name);
    if (metadata(input)) cpSync(input, join(stage, name), { recursive: true, verbatimSymlinks: true });
  }
  writeFileSync(join(stage, 'dossier.json'), buildDossier(stage, submissionCaps));
  for (const name of ['game', 'screenshots', 'dossier.json']) {
    const target = join(destination, name);
    rmSync(target, { recursive: true, force: true });
    renameSync(join(stage, name), target);
  }
  console.log('Crumble Lab dossier written to ' + join(destination, 'dossier.json'));
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  for (const reason of listRefusals(stage, submissionCaps)) console.error(reason);
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rmSync(stage, { recursive: true, force: true });
}

function metadata(path: string) {
  return lstatSync(path, { throwIfNoEntry: false });
}

function listRefusals(root: string, caps: DossierCaps): string[] {
  const problems: string[] = [];
  const game = join(root, 'game');
  const pathCap = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
  let count = 0;
  let bytes = 0;

  function walk(relative: string) {
    for (const entry of readdirSync(join(game, relative), { withFileTypes: true })) {
      const path = relative ? relative + '/' + entry.name : entry.name;
      const stat = lstatSync(join(game, path));
      count++;
      const length = Buffer.byteLength(path);
      if (length > pathCap) problems.push(`game/${path}: path is ${length} bytes, game_path_max_bytes is ${pathCap}`);
      if (stat.isDirectory()) walk(path);
      else if (stat.isFile()) bytes += stat.size;
      else problems.push(`game/${path}: expected a regular file or directory`);
    }
  }

  if (metadata(game)?.isDirectory()) {
    walk('');
    const countCap = caps.game_max_files ?? Infinity;
    const byteCap = caps.game_max_bytes ?? Infinity;
    if (count > countCap) problems.push(`game/: ${count} entries, game_max_files is ${countCap}`);
    if (bytes > byteCap) problems.push(`game/: ${bytes} bytes, game_max_bytes is ${byteCap}`);
    const index = metadata(join(game, 'index.html'));
    if (!index?.isFile()) problems.push('game/index.html: expected a regular file');
    else if (index.size > INDEX_HTML_MAX_BYTES) problems.push(`game/index.html: ${index.size} bytes, INDEX_HTML_MAX_BYTES is ${INDEX_HTML_MAX_BYTES}`);
  } else {
    problems.push('game/: expected a directory');
  }

  const shots = join(root, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!metadata(shots)?.isDirectory()) return [...problems, 'screenshots/: expected a directory'];
  const entries = readdirSync(shots, { withFileTypes: true })
    .filter(entry => entry.isFile() && !entry.name.startsWith('.'))
    .map(entry => entry.name).sort();
  if (!entries.length) problems.push('screenshots/: expected at least one JPEG or PNG');
  if (entries.length > maxShots) problems.push(`screenshots/: ${entries.length} images, screenshots.max is ${maxShots} (${entries.join(', ')})`);
  for (const name of entries) {
    const path = join(shots, name);
    const size = lstatSync(path).size;
    const display = 'screenshots/' + name;
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) problems.push(display + ': unsupported filename');
    if (size > maxBytes) problems.push(`${display}: ${size} bytes, screenshots.max_bytes is ${maxBytes}`);
    if (!validImageHeader(path)) problems.push(display + ': expected a JPEG or PNG signature');
  }
  return problems;
}

function validImageHeader(path: string): boolean {
  const head = Buffer.alloc(8);
  const file = openSync(path, 'r');
  try {
    readSync(file, head, 0, head.length, 0);
  } finally {
    closeSync(file);
  }
  return head.equals(Buffer.from('89504e470d0a1a0a', 'hex')) ||
    head.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'));
}
