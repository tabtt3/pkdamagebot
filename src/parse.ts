// 「サーフゴー@メガネ ひかえめ C252 テラスはがね」のような1行の型表記を読む
import type { State, StatID } from '@smogon/calc';

type StatusName = Exclude<State.Pokemon['status'], '' | undefined>;
type TypeName = NonNullable<State.Pokemon['teraType']>;
import { normalizeJa, resolve, tryResolve } from './names.js';

export type StatTable = Partial<Record<StatID, number>>;

export interface SetSpec {
  species: string;
  item?: string;
  ability?: string;
  nature?: string;
  evs: StatTable;
  ivs: StatTable;
  boosts: StatTable;
  teraType?: TypeName;
  status?: StatusName;
  level: number;
  hpPercent?: number;
}

const STAT: Record<string, StatID> = { H: 'hp', A: 'atk', B: 'def', C: 'spa', D: 'spd', S: 'spe' };

const STATUS: Record<string, StatusName> = {
  やけど: 'brn',
  火傷: 'brn',
  まひ: 'par',
  麻痺: 'par',
  どく: 'psn',
  毒: 'psn',
  もうどく: 'tox',
  猛毒: 'tox',
  ねむり: 'slp',
  眠り: 'slp',
  こおり: 'frz',
  氷: 'frz',
};

/** "H252D4" / "A252S4" のような努力値表記。H252 → {hp:252} */
export function parseStatRun(s: string): StatTable | undefined {
  const re = /([HABCDS])(\d{1,3})/gy;
  const out: StatTable = {};
  let m: RegExpExecArray | null;
  let pos = 0;
  while ((m = re.exec(s))) {
    out[STAT[m[1]]] = Number(m[2]);
    pos = re.lastIndex;
  }
  return pos === s.length && pos > 0 ? out : undefined;
}

export function parseSet(text: string, defaultLevel = 50): SetSpec {
  // @ の前後の空白を詰め、全角記号を半角に
  const src = text.normalize('NFKC').replace(/\s*@\s*/g, '@').trim();
  if (!src) throw new Error('ポケモンが指定されていません');
  const tokens = src.split(/\s+/);

  const [head, headItem] = tokens.shift()!.split('@');
  const spec: SetSpec = {
    species: resolve('species', head),
    evs: {},
    ivs: {},
    boosts: {},
    level: defaultLevel,
  };
  if (headItem) spec.item = resolve('items', headItem);
  return applyTokens(spec, tokens.join(' '));
}

/** 「C+1 HP50% やけど」のような追加指定を spec に反映する */
export function applyTokens(spec: SetSpec, text: string): SetSpec {
  const tokens = text.normalize('NFKC').trim().split(/\s+/).filter(Boolean);
  for (const raw of tokens) {
    const t = raw.replace(/^@/, '');
    const up = t.toUpperCase();
    let m: RegExpMatchArray | null;

    // key:value 形式
    if ((m = t.match(/^(特性|とくせい|持ち物|もちもの|道具|性格|せいかく|テラス?タル?|テラ)[:=](.+)$/))) {
      const [, k, v] = m;
      if (/特性|とくせい/.test(k)) spec.ability = resolve('abilities', v);
      else if (/持ち物|もちもの|道具/.test(k)) spec.item = resolve('items', v);
      else if (/性格|せいかく/.test(k)) spec.nature = resolve('natures', v);
      else spec.teraType = resolve('types', v) as TypeName;
      continue;
    }
    // 努力値 H252D4
    const evs = parseStatRun(up);
    if (evs) {
      Object.assign(spec.evs, evs);
      continue;
    }
    // 個体値 個体S0 / IV:S0
    if ((m = up.match(/^(?:IV|個体値?)[:=]?(.+)$/))) {
      const ivs = parseStatRun(m[1]);
      if (!ivs) throw new Error(`個体値の書き方が読めません: ${raw}`);
      Object.assign(spec.ivs, ivs);
      continue;
    }
    // ランク補正 C+1 / B-2 / A+6
    if ((m = up.match(/^([ABCDS])([+-]\d)$/))) {
      spec.boosts[STAT[m[1]]] = Number(m[2]);
      continue;
    }
    // レベル
    if ((m = up.match(/^LV\.?(\d{1,3})$/))) {
      spec.level = Number(m[1]);
      continue;
    }
    // 残りHP
    if ((m = up.match(/^(?:残り)?HP(\d{1,3})%$/))) {
      spec.hpPercent = Number(m[1]);
      continue;
    }
    // テラスタル：テラスはがね / テラはがね
    if ((m = t.match(/^テラス(?:タル)?(.+)$|^テラ(.+)$/))) {
      const type = tryResolve('types', m[1] ?? m[2]);
      if (type) {
        spec.teraType = type as TypeName;
        continue;
      }
    }
    if (STATUS[t]) {
      spec.status = STATUS[t];
      continue;
    }
    // 性格 → 持ち物 → 特性 の順で照合
    const nature = tryResolve('natures', t);
    if (nature) {
      spec.nature = nature;
      continue;
    }
    const item = tryResolve('items', t);
    if (item) {
      spec.item = item;
      continue;
    }
    const ability = tryResolve('abilities', t);
    if (ability) {
      spec.ability = ability;
      continue;
    }
    throw new Error(`「${raw}」が読めません（性格・持ち物・特性・努力値などとして認識できませんでした）`);
  }
  return spec;
}
