// Flatten a JSON array of nested objects into dotted-column CSV.
// Strategy: JSON.parse (native, fastest by a wide margin over a hand
// scanner), one walk that records cells in flat parallel arrays, and a
// trie of key paths so a dotted column name is built and hashed once per
// distinct path instead of once per row. Dotted keys that collide with a
// nested path ({"a.b":1} vs {"a":{"b":2}}) meet in colByName, a
// null-prototype map, so __proto__/constructor keys are ordinary data.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const names = readdirSync(inDir);
let inName = names[0];
for (let i = 0; i < names.length; i++) {
  if (names[i].endsWith('.in')) { inName = names[i]; break; }
}
const rows = JSON.parse(readFileSync(inDir + '/' + inName, 'utf8'));

// Quote exactly when the field holds a comma, quote, LF or CR; double
// inner quotes. Checking '"' first lets the common no-quote case wrap
// without a replace pass, and native indexOf beats a regex here.
function esc(s) {
  if (s.indexOf('"') >= 0) return '"' + s.replaceAll('"', '""') + '"';
  if (s.indexOf(',') >= 0 || s.indexOf('\n') >= 0 || s.indexOf('\r') >= 0) {
    return '"' + s + '"';
  }
  return s;
}

const colNames = [];
const colByName = Object.create(null);
const cellCol = [];   // discovery column index per cell
const cellVal = [];   // already CSV-escaped cell text
const rowStart = [];  // cell index where each row begins

function leaf(node, text) {
  let col = node.col;
  if (col < 0) {
    col = colByName[node.n];
    if (col === undefined) {
      col = colNames.length;
      colByName[node.n] = col;
      colNames.push(node.n);
    }
    node.col = col;
  }
  cellCol.push(col);
  cellVal.push(text);
}

function walk(obj, node) {
  const kids = node.c;
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    let child = kids[k];
    if (child === undefined) {
      child = { n: node.n ? node.n + '.' + k : k, c: Object.create(null), col: -1 };
      kids[k] = child;
    }
    const v = obj[k];
    if (v !== null && typeof v === 'object') {
      if (Array.isArray(v)) leaf(child, esc(JSON.stringify(v)));
      else walk(v, child);
    } else if (typeof v === 'string') {
      leaf(child, esc(v));
    } else if (v === null) {
      leaf(child, '');
    } else if (typeof v === 'boolean') {
      leaf(child, v ? 'true' : 'false');
    } else {
      leaf(child, String(v));
    }
  }
}

const root = { n: '', c: Object.create(null), col: -1 };
for (let r = 0; r < rows.length; r++) {
  rowStart.push(cellCol.length);
  walk(rows[r], root);
}
rowStart.push(cellCol.length);

// Header order is JavaScript's default string sort (UTF-16 code units).
const sorted = colNames.slice().sort();
const cols = sorted.length;
const posByName = Object.create(null);
for (let i = 0; i < cols; i++) posByName[sorted[i]] = i;
const perm = new Array(colNames.length);
for (let i = 0; i < colNames.length; i++) perm[i] = posByName[colNames[i]];
for (let i = 0; i < cellCol.length; i++) cellCol[i] = perm[cellCol[i]];

const parts = [sorted.map(esc).join(','), '\n'];
const scratch = new Array(cols);
const stamp = new Int32Array(cols);
const COMMAS = ','.repeat(2048);
function commaRun(n) {
  return n <= 2048 ? COMMAS.slice(0, n) : ','.repeat(n);
}
for (let r = 0; r < rows.length; r++) {
  const a = rowStart[r];
  const b = rowStart[r + 1];
  const k = b - a;
  if (k < 32 && k * 8 < cols) {
    // Sparse row in a wide table: insertion-sort its few cells by column
    // and emit empty fields as runs of commas, never scanning all cols.
    for (let i = a + 1; i < b; i++) {
      const c = cellCol[i];
      const v = cellVal[i];
      let j = i - 1;
      while (j >= a && cellCol[j] > c) {
        cellCol[j + 1] = cellCol[j];
        cellVal[j + 1] = cellVal[j];
        j--;
      }
      cellCol[j + 1] = c;
      cellVal[j + 1] = v;
    }
    let cur = 0; // next field index not yet emitted
    for (let i = a; i < b; i++) {
      const p = cellCol[i];
      const gap = p - cur + (cur > 0 ? 1 : 0);
      if (gap > 0) parts.push(commaRun(gap));
      parts.push(cellVal[i]);
      cur = p + 1;
    }
    if (k === 0) {
      if (cols > 1) parts.push(commaRun(cols - 1));
    } else if (cols > cur) {
      parts.push(commaRun(cols - cur));
    }
    parts.push('\n');
  } else {
    const gen = r + 1;
    for (let i = a; i < b; i++) {
      const p = cellCol[i];
      scratch[p] = cellVal[i];
      stamp[p] = gen;
    }
    for (let p = 0; p < cols; p++) {
      if (stamp[p] !== gen) scratch[p] = '';
    }
    parts.push(scratch.join(','), '\n');
  }
}

const outName = inName.endsWith('.in') ? inName.slice(0, -3) + '.out' : inName + '.out';
writeFileSync(outDir + '/' + outName, parts.join(''));
