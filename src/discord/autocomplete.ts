// オートコンプリート：入力途中の文字列から候補を作る（Discord に依存しない純粋な関数）
import { Generations, toID } from '@smogon/calc';
import { abilitiesOf, ja, list, normalizeJa, search, tryResolve } from '../names.js';

export interface Suggestion {
  name: string; // 候補として表示する文字列（100文字まで）
  value: string; // 選んだときに入る値（100文字まで）
}

const MAX = 25;
const LIMIT = 100;
const gen = Generations.get(9);

const damagingMoves = (() => {
  const ok = new Set<string>();
  for (const m of gen.moves) if (m.category !== 'Status' && !m.isZ && !m.isMax) ok.add(m.name);
  return list('moves').filter((e) => ok.has(e.en));
})();
const speciesPool = list('species');
const POPULAR_ITEMS = [
  'Choice Specs', 'Choice Band', 'Choice Scarf', 'Life Orb', 'Focus Sash', 'Assault Vest',
  'Booster Energy', 'Leftovers', 'Sitrus Berry', 'Expert Belt', 'Clear Amulet', 'Covert Cloak',
];
const allItems = list('items');
const popularItems = POPULAR_ITEMS.map((en) => allItems.find((e) => e.en === en)).filter((e) => !!e);
const otherItems = allItems.filter((e) => !POPULAR_ITEMS.includes(e.en));
/** 対戦でよく使う持ち物を先に出す */
function searchItems(term: string, limit = MAX) {
  return [...search('items', term, limit, popularItems), ...search('items', term, limit, otherItems)].slice(0, limit);
}
const naturePool = list('natures');
const typePool = list('types').filter((e) => e.en !== '???');

const STAT_JA: Record<string, string> = { hp: 'H', atk: 'A', def: 'B', spa: 'C', spd: 'D', spe: 'S' };
const natureNote = (en: string) => {
  const n = gen.natures.get(toID(en));
  return !n || n.plus === n.minus ? '補正なし' : `${STAT_JA[n.plus!]}↑${STAT_JA[n.minus!]}↓`;
};

/** 技の候補 */
export function suggestMoves(input: string): Suggestion[] {
  return search('moves', input, MAX, damagingMoves).map((e) => {
    const m = gen.moves.get(toID(e.en));
    const cat = m?.category === 'Physical' ? '物理' : '特殊';
    const note = m ? ` (${ja('types', m.type)}・${cat}${m.basePower ? `・威力${m.basePower}` : ''})` : '';
    return { name: `${e.ja}${note}`, value: e.ja };
  });
}

const EV_PRESETS_ATK = ['A252', 'C252', 'A252S4', 'C252S4', 'H252A252', 'H252C252'];
const EV_PRESETS_DEF = ['H252B4', 'H252D4', 'H4', 'H252B252', 'H252D252', 'H244B252'];

/**
 * 型の1行表記の候補。最後の語だけを補完し、候補は「入力全体を置き換えた文字列」で返す。
 *   "サーフ"            → サーフゴー
 *   "サーフゴー@メガ"    → サーフゴー@こだわりメガネ
 *   "サーフゴー@メガネ ひか" → … ひかえめ
 */
export function suggestSet(input: string, role: 'attacker' | 'defender'): Suggestion[] {
  const text = input.normalize('NFKC').replace(/\s*@\s*/g, '@');
  const out: Suggestion[] = [];
  const push = (full: string, label = full) => {
    if (full.length <= LIMIT && label.length <= LIMIT && !out.some((o) => o.value === full)) out.push({ name: label, value: full });
  };

  const tokens = text.split(/\s+/);
  const last = tokens[tokens.length - 1];
  const prefix = tokens.slice(0, -1).join(' ');
  const join = (t: string) => (prefix ? `${prefix} ${t}` : t);

  // 1語目：ポケモン名（と @持ち物）
  if (tokens.length === 1) {
    const [sp, item] = last.split('@');
    if (item === undefined) {
      for (const e of search('species', sp, MAX, speciesPool)) push(e.ja);
      if (input === '') {
        out.unshift({ name: '例: サーフゴー@メガネ ひかえめ C252 テラスはがね', value: 'サーフゴー@こだわりメガネ ひかえめ C252 テラスはがね' });
      }
    } else {
      const species = tryResolve('species', sp);
      const spJa = species ? ja('species', species) : sp;
      for (const e of searchItems(item)) push(`${spJa}@${e.ja}`);
    }
    return out.slice(0, MAX);
  }

  const species = tryResolve('species', tokens[0].split('@')[0]);
  const used = new Set(tokens.slice(1, -1).map((t) => normalizeJa(t)));

  if (last === '') {
    // 次に書けるもののおすすめ
    const evs = role === 'attacker' ? EV_PRESETS_ATK : EV_PRESETS_DEF;
    for (const ev of evs) push(join(ev), `${join(ev)}  ← 努力値`);
    const natures = role === 'attacker' ? ['Modest', 'Timid', 'Adamant', 'Jolly'] : ['Bold', 'Calm', 'Impish', 'Careful'];
    for (const n of natures) push(join(ja('natures', n)), `${join(ja('natures', n))}  ← 性格(${natureNote(n)})`);
    if (species) for (const a of abilitiesOf(species)) push(join(ja('abilities', a)), `${join(ja('abilities', a))}  ← 特性`);
    push(join('テラス'), `${join('テラス')}…  ← テラスタイプ`);
    return out.slice(0, MAX);
  }

  // テラスタイプ
  const tera = last.match(/^テラス?(?:タル)?(.*)$/);
  if (tera) {
    for (const e of search('types', tera[1], MAX, typePool)) push(join(`テラス${e.ja}`));
    if (out.length) return out.slice(0, MAX);
  }

  // 努力値や補正などの記号はそのまま
  if (/^[HABCDS0-9+\-%]+$/i.test(last) || /^(LV|HP|IV|個体)/i.test(last)) {
    push(text, text);
    return out;
  }

  // 特性（そのポケモンのもの）→ 性格 → 持ち物 の順に候補
  if (species) {
    const own = abilitiesOf(species).map((en) => ({ en, ja: ja('abilities', en) }));
    for (const e of search('abilities', last, MAX, own)) push(join(e.ja), `${join(e.ja)}  ← 特性`);
  }
  for (const e of search('natures', last, MAX, naturePool)) {
    if (!used.has(normalizeJa(e.ja))) push(join(e.ja), `${join(e.ja)}  ← 性格(${natureNote(e.en)})`);
  }
  for (const e of searchItems(last, 10)) push(join(e.ja), `${join(e.ja)}  ← 持ち物`);
  if (!out.length) push(text, text);
  return out.slice(0, MAX);
}
