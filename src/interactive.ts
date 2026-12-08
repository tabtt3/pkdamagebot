// 対話形式でダメージ計算する
//   npm run calc        （引数なしで起動すると対話形式）
import fs from 'node:fs';
import path from 'node:path';
import { checkbox, input, search, select, Separator } from '@inquirer/prompts';
import { Generations, toID } from '@smogon/calc';
import { runCalc, type FieldOptions } from './calc.js';
import { abilitiesOf, ja, list, search as searchNames } from './names.js';
import { applyTokens, parseStatRun, type SetSpec } from './parse.js';
import { renderPng } from './render.js';
import { loadImages } from './sprites.js';

const gen = Generations.get(9);

// 操作説明を日本語に
const KEY_JA: Record<string, string> = { navigate: '移動', select: '選択', submit: '決定', all: '全選択', invert: '反転' };
const theme = {
  style: {
    keysHelpTip: (keys: [string, string][]) =>
      `\x1b[2m${keys.map(([k, a]) => `${k === 'space' ? 'スペース' : k} ${KEY_JA[a] ?? a}`).join(' • ')}\x1b[22m`,
  },
};

const NONE = '__none__';
const STAT_JA: Record<string, string> = { hp: 'H', atk: 'A', def: 'B', spa: 'C', spd: 'D', spe: 'S' };

// 対戦でよく使う持ち物（何も打っていないときに先頭に出す）
const POPULAR_ITEMS = [
  'Choice Specs', 'Choice Band', 'Choice Scarf', 'Life Orb', 'Focus Sash', 'Assault Vest',
  'Booster Energy', 'Leftovers', 'Sitrus Berry', 'Expert Belt', 'Clear Amulet', 'Covert Cloak',
  'Rocky Helmet', 'Mystic Water', 'Charcoal', 'Wellspring Mask', 'Hearthflame Mask', 'Cornerstone Mask',
];

// 攻撃技だけ（変化技・Z技・ダイマックス技は除く）
const damagingMoves = (() => {
  const ok = new Set<string>();
  for (const m of gen.moves) {
    // 威力0の けたぐり・ヘビーボンバー などの可変威力技も含める
    if (m.category !== 'Status' && !m.isZ && !m.isMax) ok.add(m.name);
  }
  return list('moves').filter((e) => ok.has(e.en));
})();
const speciesPool = list('species');
const itemPool = (() => {
  const all = list('items');
  const pop = POPULAR_ITEMS.map((en) => all.find((e) => e.en === en)).filter((e) => !!e);
  return [...pop, ...all.filter((e) => !POPULAR_ITEMS.includes(e.en))];
})();
const typePool = list('types').filter((e) => e.en !== '???');

function moveLabel(en: string) {
  const m = gen.moves.get(toID(en));
  if (!m) return ja('moves', en);
  const cat = m.category === 'Physical' ? '物理' : '特殊';
  return `${ja('moves', en)}  (${ja('types', m.type)}・${cat}${m.basePower ? `・威力${m.basePower}` : ''})`;
}
function speciesLabel(en: string) {
  const s = gen.species.get(toID(en));
  if (!s) return ja('species', en);
  const bs = s.baseStats;
  return `${ja('species', en)}  (${s.types.map((t) => ja('types', t)).join('/')}  ${bs.hp}-${bs.atk}-${bs.def}-${bs.spa}-${bs.spd}-${bs.spe})`;
}
function natureLabel(en: string) {
  const n = gen.natures.get(toID(en))!;
  return n.plus === n.minus ? `${ja('natures', en)} (補正なし)` : `${ja('natures', en)} (${STAT_JA[n.plus!]}↑ ${STAT_JA[n.minus!]}↓)`;
}

// ---------- 個々の質問 ----------

async function askSpecies(message: string, def?: string) {
  return search<string>({
    theme,
    message,
    default: def,
    pageSize: 10,
    source: (term) =>
      searchNames('species', term ?? (def ? ja('species', def) : ''), 40, speciesPool).map((e) => ({
        name: speciesLabel(e.en),
        short: e.ja,
        value: e.en,
      })),
  });
}

async function askMove(def?: string) {
  return search<string>({
    theme,
    message: '技',
    pageSize: 10,
    default: def,
    source: (term) =>
      searchNames('moves', term ?? (def ? ja('moves', def) : ''), 40, damagingMoves).map((e) => ({
        name: moveLabel(e.en),
        short: e.ja,
        value: e.en,
      })),
  });
}

async function askItem(def?: string) {
  return search<string>({
    theme,
    message: '持ち物',
    pageSize: 10,
    source: (term) => {
      const hits = searchNames('items', term, 40, itemPool).map((e) => ({ name: ja('items', e.en), value: e.en }));
      const none = { name: 'なし', value: NONE };
      if (!term && def) {
        const d = { name: `${ja('items', def)}（前回）`, value: def };
        return [d, none, ...hits.filter((h) => h.value !== def)];
      }
      return term ? hits : [none, ...hits];
    },
  });
}

async function askAbility(species: string, def?: string) {
  const s = gen.species.get(toID(species))!;
  const fromData = abilitiesOf(species);
  const abilities = fromData.length ? fromData : [...new Set(Object.values(s.abilities ?? {}).filter(Boolean) as string[])];
  if (abilities.length <= 1) return abilities[0];
  return select<string>({
    theme,
    message: '特性',
    default: def && abilities.includes(def) ? def : undefined,
    choices: abilities.map((a) => ({ name: ja('abilities', a), value: a })),
  });
}

async function askNature(recommended: string[], def?: string) {
  const all = gen.natures;
  const names = [...all].map((n) => n.name);
  const neutral = names.filter((n) => {
    const x = all.get(toID(n))!;
    return x.plus === x.minus;
  });
  const order = [...recommended, 'Serious', ...names.filter((n) => !recommended.includes(n) && !neutral.includes(n))];
  return select<string>({
    theme,
    message: '性格',
    pageSize: 10,
    default: def ?? recommended[0],
    choices: order.map((n) => ({ name: natureLabel(n), short: ja('natures', n), value: n })),
  });
}

async function askEvs(def: string) {
  const v = await input({
    message: '努力値（例: A252 / H252B4、空欄で無振り）',
    default: def,
    validate: (s) => !s.trim() || !!parseStatRun(s.trim().toUpperCase().normalize('NFKC')) || 'H/A/B/C/D/S と数字で書いてください（例: H252D4）',
  });
  return parseStatRun(v.trim().toUpperCase().normalize('NFKC')) ?? {};
}

async function askTera(def?: string) {
  return search<string>({
    theme,
    message: 'テラスタル',
    pageSize: 10,
    source: (term) => {
      const hits = searchNames('types', term, 30, typePool).map((e) => ({ name: e.ja, value: e.en }));
      const none = { name: 'しない', value: NONE };
      if (!term && def) return [{ name: `${ja('types', def)}（前回）`, value: def }, none, ...hits];
      return term ? hits : [none, ...hits];
    },
  });
}

async function askExtra(spec: SetSpec) {
  const v = await input({
    message: 'その他（ランク補正 C+1、HP50%、やけど など。空欄でスキップ）',
    validate: (s) => {
      try {
        applyTokens(structuredClone(spec), s);
        return true;
      } catch (e) {
        return (e as Error).message;
      }
    },
  });
  return applyTokens(spec, v);
}

// ---------- ひとまとまりの入力 ----------

interface AttackerState {
  spec: SetSpec;
  move: string;
}

async function askAttacker(prev?: AttackerState): Promise<AttackerState> {
  console.log('\n── 攻撃側 ──');
  const species = await askSpecies('ポケモン（文字を打つと絞り込み）', prev?.spec.species);
  const same = prev?.spec.species === species;
  const move = await askMove(same ? prev?.move : undefined);
  const m = gen.moves.get(toID(move))!;
  const physical = m.category === 'Physical';
  const item = await askItem(same ? prev?.spec.item : undefined);
  const ability = await askAbility(species, same ? prev?.spec.ability : undefined);
  const nature = await askNature(physical ? ['Adamant', 'Jolly'] : ['Modest', 'Timid'], same ? prev?.spec.nature : undefined);
  const evs = await askEvs(same && prev ? evString(prev.spec) : physical ? 'A252' : 'C252');
  const tera = await askTera(same ? prev?.spec.teraType : undefined);
  let spec: SetSpec = {
    species,
    item: item === NONE ? undefined : item,
    ability,
    nature,
    evs,
    ivs: {},
    boosts: {},
    level: 50,
    teraType: tera === NONE ? undefined : (tera as SetSpec['teraType']),
  };
  spec = await askExtra(spec);
  return { spec, move };
}

async function askDefender(prev?: SetSpec): Promise<SetSpec> {
  console.log('\n── 防御側 ──');
  const species = await askSpecies('ポケモン（文字を打つと絞り込み）', prev?.species);
  const same = prev?.species === species;
  const item = await askItem(same ? prev?.item : undefined);
  const ability = await askAbility(species, same ? prev?.ability : undefined);
  const nature = await askNature(['Bold', 'Calm', 'Impish', 'Careful'], same ? prev?.nature : 'Serious');
  const evs = await askEvs(same && prev ? evString(prev) : '');
  const tera = await askTera(same ? prev?.teraType : undefined);
  let spec: SetSpec = {
    species,
    item: item === NONE ? undefined : item,
    ability,
    nature,
    evs,
    ivs: {},
    boosts: {},
    level: 50,
    teraType: tera === NONE ? undefined : (tera as SetSpec['teraType']),
  };
  spec = await askExtra(spec);
  return spec;
}

const FIELD_CHOICES = [
  { name: 'ダブルバトル', value: 'doubles' },
  { name: '急所', value: 'crit' },
  new Separator('── 天候 ──'),
  { name: '晴れ', value: 'w:晴れ' },
  { name: '雨', value: 'w:雨' },
  { name: '砂嵐', value: 'w:砂' },
  { name: '雪', value: 'w:雪' },
  new Separator('── フィールド ──'),
  { name: 'エレキフィールド', value: 't:エレキ' },
  { name: 'グラスフィールド', value: 't:グラス' },
  { name: 'ミストフィールド', value: 't:ミスト' },
  { name: 'サイコフィールド', value: 't:サイコ' },
  new Separator('── 防御側の壁など ──'),
  { name: 'リフレクター', value: 'reflect' },
  { name: 'ひかりのかべ', value: 'lightScreen' },
  { name: 'オーロラベール', value: 'auroraVeil' },
  { name: 'フレンドガード', value: 'friendGuard' },
  new Separator('── 攻撃側 ──'),
  { name: 'てだすけ', value: 'helpingHand' },
] as const;

async function askField(prev: string[]): Promise<{ field: FieldOptions; picked: string[] }> {
  console.log('\n── 場の条件 ──');
  const picked = await checkbox<string>({
    theme,
    shortcuts: { all: null, invert: null },
    message: '当てはまるものを選択（スペースで選択、Enterで決定。何もなければそのままEnter）',
    pageSize: 20,
    choices: FIELD_CHOICES.map((c) => (c instanceof Separator ? c : { ...c, checked: prev.includes(c.value) })),
    validate: (cs) => {
      const v = cs.map((c) => c.value);
      if (v.filter((x) => x.startsWith('w:')).length > 1) return '天候は1つだけ選んでください';
      if (v.filter((x) => x.startsWith('t:')).length > 1) return 'フィールドは1つだけ選んでください';
      return true;
    },
  });
  const field: FieldOptions = {};
  for (const p of picked) {
    if (p.startsWith('w:')) field.weather = p.slice(2);
    else if (p.startsWith('t:')) field.terrain = p.slice(2);
    else (field as Record<string, boolean>)[p] = true;
  }
  return { field, picked };
}

// ---------- コマンド表記（次回 CLI で同じ計算をしたいとき用） ----------

function evString(s: SetSpec) {
  return (['hp', 'atk', 'def', 'spa', 'spd', 'spe'] as const)
    .filter((k) => s.evs[k])
    .map((k) => `${STAT_JA[k]}${s.evs[k]}`)
    .join('');
}
function setString(s: SetSpec) {
  const parts = [ja('species', s.species) + (s.item ? `@${ja('items', s.item)}` : '')];
  if (s.nature) parts.push(ja('natures', s.nature));
  const ev = evString(s);
  if (ev) parts.push(ev);
  if (s.ability) parts.push(`特性:${ja('abilities', s.ability)}`);
  if (s.teraType) parts.push(`テラス${ja('types', s.teraType)}`);
  for (const [k, v] of Object.entries(s.boosts)) parts.push(`${STAT_JA[k]}${v! > 0 ? '+' : ''}${v}`);
  const ivs = Object.entries(s.ivs).map(([k, v]) => `${STAT_JA[k]}${v}`);
  if (ivs.length) parts.push(`個体${ivs.join('')}`);
  if (s.hpPercent !== undefined) parts.push(`HP${s.hpPercent}%`);
  if (s.status) parts.push({ brn: 'やけど', par: 'まひ', psn: 'どく', tox: 'もうどく', slp: 'ねむり', frz: 'こおり' }[s.status]);
  return parts.join(' ');
}
function commandString(a: SetSpec, move: string, d: SetSpec, picked: string[]) {
  const flags = picked.map((p) =>
    p.startsWith('w:') ? `--weather ${p.slice(2)}`
    : p.startsWith('t:') ? `--terrain ${p.slice(2)}`
    : `--${p.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}`,
  );
  return ['npm run calc --', `"${setString(a)}"`, ja('moves', move), `"${setString(d)}"`, ...flags].join(' ');
}

// ---------- メインループ ----------

export async function interactive() {
  console.log('ダメージ計算（対話形式）  ※ Ctrl+C で終了');
  let atk = await askAttacker();
  let def = await askDefender();
  let fieldState = await askField([]);

  for (;;) {
    try {
      const view = runCalc({ attacker: atk.spec, move: atk.move, defender: def, field: fieldState.field });
      const png = renderPng(view, await loadImages(view));
      const safe = (s: string) => s.replace(/[\\/:*?"<>|\s]+/g, '_');
      const out = path.join('out', `${safe(view.attacker.name)}-${safe(view.move.name)}-${safe(view.defender.name)}.png`);
      fs.mkdirSync('out', { recursive: true });
      fs.writeFileSync(out, png);
      console.log(
        `\n▶ ${view.attacker.name}の${view.move.name} → ${view.defender.name}\n` +
          `  ${view.min}〜${view.max} / ${view.maxHP}  (${view.minPct.toFixed(1)}%〜${view.maxPct.toFixed(1)}%)  ${view.ko.text}\n` +
          `  画像: ${out}\n` +
          `  同じ計算のコマンド: ${commandString(atk.spec, atk.move, def, fieldState.picked)}\n`,
      );
    } catch (e) {
      console.error(`\nエラー: ${(e as Error).message}\n`);
    }

    const next = await select<string>({
    theme,
      message: '次は？',
      choices: [
        { name: '防御側を変える', value: 'def' },
        { name: '技だけ変える', value: 'move' },
        { name: '攻撃側を変える', value: 'atk' },
        { name: '攻撃と防御を入れ替える（技は選び直し）', value: 'swap' },
        { name: '場の条件を変える', value: 'field' },
        { name: '最初から', value: 'all' },
        { name: '終了', value: 'quit' },
      ],
    });
    if (next === 'quit') break;
    if (next === 'def') def = await askDefender(def);
    if (next === 'move') atk = { ...atk, move: await askMove(atk.move) };
    if (next === 'atk') atk = await askAttacker(atk);
    if (next === 'field') fieldState = await askField(fieldState.picked);
    if (next === 'swap') {
      const newDef = atk.spec;
      console.log('\n── 攻撃側（入れ替え） ──');
      atk = { spec: def, move: await askMove() };
      def = newDef;
    }
    if (next === 'all') {
      atk = await askAttacker();
      def = await askDefender();
      fieldState = await askField([]);
    }
  }
}
