// Checks dist/ (or the folder given as argument) against YouTube Playables file rules.
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const DIST = process.argv[2] ?? 'dist';
const KiB = 1024;
const MiB = 1024 * KiB;
const NAME_OK = /^[A-Za-z0-9_.-]+$/;

let errors = 0;
let total = 0;
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p);
    else files.push({ path: relative(DIST, p), name, size: st.size });
  }
})(DIST);

for (const f of files) {
  total += f.size;
  const kib = (f.size / KiB).toFixed(1);
  if (!NAME_OK.test(f.name)) {
    console.error(`✗ bad file name: ${f.path}`);
    errors++;
  }
  if (f.size >= 30 * MiB) {
    console.error(`✗ ${f.path} is ${kib} KiB (MUST be < 30 MiB)`);
    errors++;
  } else if (f.size >= 512 * KiB) {
    console.warn(`! ${f.path} is ${kib} KiB (SHOULD be < 512 KiB)`);
  } else {
    console.log(`  ${f.path} ${kib} KiB`);
  }
}

const html = readFileSync(join(DIST, 'index.html'), 'utf8');
if (/(src|href)="\/(?!\/)/.test(html)) {
  console.error('✗ index.html uses absolute paths; asset paths must be relative');
  errors++;
}

console.log(`Total: ${(total / MiB).toFixed(2)} MiB in ${files.length} files (MUST be < 30 MiB initial, < 8000 files)`);
if (files.length > 8000) errors++;
process.exit(errors ? 1 : 0);
