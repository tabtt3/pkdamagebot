// 日本語名 ⇔ @smogon/calc の英語名の変換
import { toID } from '@smogon/calc';
import namesJson from '../data/names.json' with { type: 'json' };

export type Kind = 'species' | 'moves' | 'abilities' | 'items' | 'natures' | 'types';
type Table = { toEn: Record<string, string>; toJa: Record<string, string> };
const names = namesJson as unknown as Record<Kind, Table> & { speciesAbilities: Record<string, string[]> };

/** そのポケモンが持ちうる特性（通常特性→夢特性の順） */
export function abilitiesOf(species: string): string[] {
  return names.speciesAbilities[species] ?? [];
}

// よく使う略称
const ALIASES: Partial<Record<Kind, Record<string, string>>> = {
  items: {
    メガネ: 'Choice Specs',
    ハチマキ: 'Choice Band',
    スカーフ: 'Choice Scarf',
    チョッキ: 'Assault Vest',
    タスキ: 'Focus Sash',
    珠: 'Life Orb',
    タマ: 'Life Orb',
    残飯: 'Leftovers',
    ブーエナ: 'Booster Energy',
    ブースター: 'Booster Energy',
    帯: 'Expert Belt',
    たつじんのおび: 'Expert Belt',
  },
};

/** 入力ゆれ吸収：全角→半角、空白除去、ひらがな→カタカナ */
export function normalizeJa(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[\s・･]/g, '')
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .toLowerCase();
}

const enIndex = new Map<Kind, Map<string, string>>();
function englishIndex(kind: Kind) {
  let m = enIndex.get(kind);
  if (!m) {
    m = new Map(Object.keys(names[kind].toJa).map((en) => [toID(en), en]));
    enIndex.set(kind, m);
  }
  return m;
}

/** 日本語（または英語）の名前を smogon の英語名に変換。見つからなければ undefined */
export function tryResolve(kind: Kind, input: string): string | undefined {
  const raw = input.trim();
  if (!raw) return undefined;
  const key = normalizeJa(raw);
  const alias = ALIASES[kind]?.[raw] ?? ALIASES[kind]?.[key];
  if (alias) return alias;
  const table = names[kind].toEn;
  if (table[key]) return table[key];
  const en = toID(raw) ? englishIndex(kind).get(toID(raw)) : undefined;
  if (en) return en;
  // フォルム違いの省略入力：「オーガポン-いど」「ロトム洗濯」→ 前方一致＋部分一致が1件ならそれ
  if (kind === 'species') {
    const m = key.match(/^(.+?)[-(（](.+?)[)）]?$/);
    if (m) {
      const [, base, form] = m;
      const hits = new Set(
        Object.keys(table)
          .filter((k) => k.includes(base) && k.includes(form))
          .map((k) => table[k]),
      );
      if (hits.size === 1) return [...hits][0];
    }
  }
  return undefined;
}

export function resolve(kind: Kind, input: string): string {
  const en = tryResolve(kind, input);
  if (en) return en;
  const key = normalizeJa(input);
  const cand = Object.keys(names[kind].toEn)
    .filter((k) => k.includes(key))
    .slice(0, 5)
    .map((k) => ja(kind, names[kind].toEn[k]));
  const label = { species: 'ポケモン', moves: '技', abilities: '特性', items: '持ち物', natures: '性格', types: 'タイプ' }[kind];
  throw new Error(
    `${label}「${input}」が見つかりません` + (cand.length ? `（候補: ${[...new Set(cand)].join('、')}）` : ''),
  );
}

/** 英語名 → 日本語の表示名 */
export function ja(kind: Kind, en: string | undefined): string {
  if (!en) return '';
  return names[kind].toJa[en] ?? en;
}

/** 候補一覧（英語名と日本語の表示名） */
export function list(kind: Kind): { en: string; ja: string }[] {
  return Object.entries(names[kind].toJa).map(([en, j]) => ({ en, ja: j }));
}

/** 入力途中の文字列で候補を絞り込む（完全一致→略称→前方一致→部分一致→飛び飛び一致の順） */
export function search(kind: Kind, term: string | undefined, limit = 40, pool = list(kind)) {
  const q = normalizeJa(term ?? '');
  const qe = toID(term ?? '');
  if (!q) return pool.slice(0, limit);
  const alias = ALIASES[kind]?.[term!.trim()] ?? ALIASES[kind]?.[q];
  const subseq = (s: string) => {
    let i = 0;
    for (const ch of s) if (ch === q[i]) i++;
    return i === q.length;
  };
  const scored: { e: { en: string; ja: string }; score: number; i: number }[] = [];
  pool.forEach((e, i) => {
    const j = normalizeJa(e.ja);
    const id = toID(e.en);
    let score = -1;
    if (j === q || (qe && id === qe)) score = 0;
    else if (alias === e.en) score = 0.5;
    else if (j.startsWith(q) || (qe && id.startsWith(qe))) score = 1;
    else if (j.includes(q) || (qe && id.includes(qe))) score = 2;
    else if (q.length >= 2 && subseq(j)) score = 3; // 「シャドボ」→ シャドーボール
    if (score >= 0) scored.push({ e, score, i });
  });
  return scored
    .sort((a, b) => a.score - b.score || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.e);
}
