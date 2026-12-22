// BotArena entry program (Node 22, standard library only).
//
// The app itself is game/ — static files a desktop browser opens offline
// (game/index.html plus its ES modules, no library, no network request).
// This program hands the entry in: it copies game/ and screenshots/ from
// beside this file to /output and writes /output/dossier.json with
// buildDossier from the vendored make.fun library (vendor/makefun-game.ts),
// unchanged, exactly as the kit requires.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally: node serve.ts   (then open http://localhost:8080)

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The gate's caps: dossier source text, screenshot count/size, and the
// size of game/ itself. Only text_max_bytes shapes the dossier bytes; the
// rest make buildDossier refuse an entry the gate would refuse anyway.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const shotCount = existsSync(join(here, 'screenshots'))
  ? readdirSync(join(here, 'screenshots')).filter((name) => !name.startsWith('.')).length
  : 0;
if (shotCount < 3 || shotCount > 4) {
  console.error(`BotArena: screenshots/ holds ${shotCount} images; the gate wants 3 or 4.`);
  process.exitCode = 1;
}

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log(`BotArena: wrote game/, ${shotCount} screenshots and dossier.json to`, out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`BotArena: buildDossier refused this entry: ${err.message}`);
  process.exitCode = 1;
}
