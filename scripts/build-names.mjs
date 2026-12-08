// PokeAPI の CSV から「日本語名 ⇔ @smogon/calc の英語名」の対応表を作る。
// 使い方: node scripts/build-names.mjs <PokeAPIのcsvディレクトリ>
//   CSV: https://github.com/PokeAPI/pokeapi/tree/master/data/v2/csv
// 出力: data/names.json（生成済みのものをリポジトリに含めているので通常は実行不要）
import fs from 'node:fs';
import path from 'node:path';
import { Generations, toID } from '@smogon/calc';

const dir = process.argv[2];
if (!dir) {
  console.error('usage: node scripts/build-names.mjs <csv-dir>');
  process.exit(1);
}

const JA_KANA = '1';
const JA = '11';
const EN = '9';

function readCsv(name) {
  const text = fs.readFileSync(path.join(dir, `${name}.csv`), 'utf8').trim();
  const [header, ...lines] = text.split(/\r?\n/);
  const cols = header.split(',');
  return lines.map((line) => {
    // 名前に , を含むものは無いが、念のためダブルクォートに対応
    const cells = [];
    let cur = '';
    let q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === ',' && !q) {
        cells.push(cur);
        cur = '';
      } else cur += ch;
    }
    cells.push(cur);
    return Object.fromEntries(cols.map((c, i) => [c, cells[i] ?? '']));
  });
}

function namesById(file, idCol, nameCol = 'name') {
  const map = new Map(); // id -> {ja, kana, en}
  for (const r of readCsv(file)) {
    const e = map.get(r[idCol]) ?? {};
    if (r.local_language_id === JA) e.ja = r[nameCol];
    if (r.local_language_id === JA_KANA) e.kana = r[nameCol];
    if (r.local_language_id === EN) e.en = r[nameCol];
    map.set(r[idCol], e);
  }
  return map;
}

const gen = Generations.get(9);

// smogon 側の名前を toID で引けるようにする
function smogonIndex(iter) {
  const m = new Map();
  for (const x of iter) m.set(toID(x.name), x.name);
  return m;
}
const sSpecies = smogonIndex(gen.species);
const sMoves = smogonIndex(gen.moves);
const sAbilities = smogonIndex(gen.abilities);
const sItems = smogonIndex(gen.items);
const sNatures = smogonIndex(gen.natures);
const sTypes = smogonIndex(gen.types);

// out[kind] = { ja→en 入力用, en→ja 表示用 }
const out = {};
function add(kind, jaNames, en) {
  out[kind] ??= { toEn: {}, toJa: {} };
  const o = out[kind];
  const names = jaNames.filter(Boolean);
  if (!names.length) return;
  if (!o.toJa[en]) o.toJa[en] = names[0];
  for (const n of names) {
    const key = normalizeJa(n);
    if (!o.toEn[key]) o.toEn[key] = en;
  }
}

// 全角英数→半角、空白除去、ひらがな→カタカナ（入力ゆれ吸収用）
function normalizeJa(s) {
  return s
    .normalize('NFKC')
    .replace(/[\s・･]/g, '')
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .toLowerCase();
}

// --- 技・特性・持ち物・性格・タイプ ---
const idToEn = {}; // kind -> Map(PokeAPI id -> smogon 名)
function simple(kind, base, names, idCol, smogon) {
  const ids = new Map(readCsv(base).map((r) => [r.id, r.identifier]));
  idToEn[kind] = new Map();
  for (const [id, n] of names(idCol)) {
    const ident = ids.get(id);
    const en = smogon.get(toID(n.en ?? '')) ?? smogon.get(toID(ident ?? ''));
    if (!en) continue;
    idToEn[kind].set(id, en);
    add(kind, [n.ja, n.kana], en);
  }
}
simple('moves', 'moves', (c) => namesById('move_names', c), 'move_id', sMoves);
simple('abilities', 'abilities', (c) => namesById('ability_names', c), 'ability_id', sAbilities);
simple('items', 'items', (c) => namesById('item_names', c), 'item_id', sItems);
simple('natures', 'natures', (c) => namesById('nature_names', c), 'nature_id', sNatures);
simple('types', 'types', (c) => namesById('type_names', c), 'type_id', sTypes);

// --- ポケモン（基本形） ---
const speciesNames = namesById('pokemon_species_names', 'pokemon_species_id');
const speciesIdent = new Map(readCsv('pokemon_species').map((r) => [r.id, r.identifier]));
for (const [id, n] of speciesNames) {
  const en = sSpecies.get(toID(n.en ?? '')) ?? sSpecies.get(toID(speciesIdent.get(id) ?? ''));
  if (en) add('species', [n.ja, n.kana], en);
}

// --- フォルム違い（ウォッシュロトム、オーガポン(いどのめん) など） ---
const forms = readCsv('pokemon_forms');
const formNames = new Map();
for (const r of readCsv('pokemon_form_names')) {
  if (r.local_language_id !== JA && r.local_language_id !== JA_KANA) continue;
  const e = formNames.get(r.pokemon_form_id) ?? {};
  if (r.local_language_id === JA) e.ja = r;
  else e.kana = r;
  formNames.set(r.pokemon_form_id, e);
}
// pokemon_id -> species_id
const pokemonToSpecies = new Map(readCsv('pokemon').map((r) => [r.id, r.species_id]));

function smogonForm(identifier) {
  const parts = identifier.split('-');
  for (let i = parts.length; i > 0; i--) {
    const hit = sSpecies.get(toID(parts.slice(0, i).join('-')));
    if (hit) return hit;
  }
  return undefined;
}

for (const f of forms) {
  if (!f.form_identifier || /gmax|totem|starter/.test(f.identifier)) continue;
  const en = smogonForm(f.identifier);
  if (!en) continue;
  const fn = formNames.get(f.id);
  if (!fn) continue;
  const speciesId = pokemonToSpecies.get(f.pokemon_id) ?? f.pokemon_id;
  const base = speciesNames.get(speciesId);
  const labels = [];
  for (const r of [fn.ja, fn.kana]) {
    if (!r) continue;
    if (r.pokemon_name) labels.push(r.pokemon_name);
    else if (base?.ja && r.form_name.includes(base.ja)) labels.push(r.form_name);
    else if (base?.ja && r.form_name) labels.push(`${base.ja}(${r.form_name})`);
  }
  // 基本形と同じ smogon 名（例: Urshifu = いちげきのかた）は基本形の表示名を優先
  if (out.species.toJa[en]) {
    for (const l of labels) {
      const k = normalizeJa(l);
      if (!out.species.toEn[k]) out.species.toEn[k] = en;
    }
  } else add('species', labels, en);
}

// --- ポケモンごとの特性（@smogon/calc は1つ目の特性しか持たないため） ---
const pokemonIdent = new Map(readCsv('pokemon').map((r) => [r.id, r.identifier]));
const abilityRows = readCsv('pokemon_abilities').sort((a, b) => Number(a.slot) - Number(b.slot));
const speciesAbilities = {};
for (const r of abilityRows) {
  const ident = pokemonIdent.get(r.pokemon_id);
  if (!ident || /gmax|totem/.test(ident)) continue;
  let sp = sSpecies.get(toID(ident));
  if (!sp && Number(r.pokemon_id) > 10000) {
    // 「ogerpon-wellspring-mask」→ Ogerpon-Wellspring のように末尾を削って一致させる（基本形に落ちたら採用しない）
    const f = smogonForm(ident);
    if (f?.includes('-')) sp = f;
  }
  const ab = idToEn.abilities.get(r.ability_id);
  if (!sp || !ab) continue;
  const list = (speciesAbilities[sp] ??= []);
  if (!list.includes(ab)) list.push(ab);
}
out.speciesAbilities = speciesAbilities;

// --- 画像の番号（PokeAPI/sprites のファイル名） ---
//   ポケモン: sprites/pokemon/other/home/<pokemon id>.png
//   持ち物:   sprites/items/<identifier>.png
const spriteSpecies = {};
for (const r of readCsv('pokemon')) {
  if (/gmax|totem/.test(r.identifier)) continue;
  let sp = sSpecies.get(toID(r.identifier));
  if (!sp) {
    const f = smogonForm(r.identifier);
    if (f && (Number(r.id) <= 10000 || f.includes('-'))) sp = f;
  }
  if (sp && !spriteSpecies[sp]) spriteSpecies[sp] = Number(r.id);
}
const itemIdent = new Map(readCsv('items').map((r) => [r.id, r.identifier]));
const spriteItems = {};
for (const [id, en] of idToEn.items) spriteItems[en] ??= itemIdent.get(id);
out.sprites = { species: spriteSpecies, items: spriteItems };

fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/names.json', JSON.stringify(out));
for (const [k, v] of Object.entries(out)) {
  if (v?.toEn) console.log(k, Object.keys(v.toEn).length, 'keys /', Object.keys(v.toJa).length, 'entries');
}
console.log('speciesAbilities', Object.keys(speciesAbilities).length);
console.log('sprites', Object.keys(spriteSpecies).length, 'species /', Object.keys(spriteItems).length, 'items');
