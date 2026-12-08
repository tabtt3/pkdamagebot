// @smogon/calc でダメージを計算し、画像やテキストに使える形に整える
import { calculate, Field, Generations, Move, Pokemon, type State } from '@smogon/calc';

type Weather = NonNullable<State.Field['weather']>;
type Terrain = NonNullable<State.Field['terrain']>;
import { ja, resolve } from './names.js';
import { parseSet, type SetSpec } from './parse.js';

export interface FieldOptions {
  doubles?: boolean;
  weather?: string; // 晴れ / 雨 / 砂 / 雪
  terrain?: string; // エレキ / グラス / ミスト / サイコ
  crit?: boolean;
  reflect?: boolean;
  lightScreen?: boolean;
  auroraVeil?: boolean;
  helpingHand?: boolean;
  friendGuard?: boolean;
  gen?: number;
  level?: number;
}

export interface CalcInput {
  attacker: string | SetSpec; // 型の1行表記、または組み立て済みの SetSpec
  move: string;
  defender: string | SetSpec;
  field?: FieldOptions;
}

export interface SideView {
  name: string;
  speciesEn: string;
  item?: string; // 持ち物（日本語）
  itemEn?: string;
  ability?: string;
  nature?: string;
  evs: string; // 「C252」「無振り」
  extras: string[]; // 個体値・ランク補正・Lv・状態異常・残りHP
  details: string[]; // 上をまとめた表示用（持ち物・特性・性格・努力値…）
  teraType?: string;
  types: string[];
  stat: { label: string; value: number };
}

export interface CalcView {
  attacker: SideView;
  defender: SideView;
  move: { name: string; type: string; category: '物理' | '特殊' | '変化'; bp: number; crit: boolean; hits: number };
  min: number;
  max: number;
  maxHP: number;
  curHP: number;
  minPct: number;
  maxPct: number;
  rolls: number[];
  ko: { text: string; n: number; chance?: number };
  conditions: string[];
  desc: string; // smogon 形式の英語説明（デバッグ用）
}

const WEATHER: Record<string, Weather> = {
  晴れ: 'Sun', はれ: 'Sun', 日差し: 'Sun', sun: 'Sun',
  雨: 'Rain', あめ: 'Rain', rain: 'Rain',
  砂: 'Sand', すな: 'Sand', 砂嵐: 'Sand', sand: 'Sand',
  雪: 'Snow', ゆき: 'Snow', snow: 'Snow',
};
const TERRAIN: Record<string, Terrain> = {
  エレキ: 'Electric', electric: 'Electric',
  グラス: 'Grassy', grassy: 'Grassy',
  ミスト: 'Misty', misty: 'Misty',
  サイコ: 'Psychic', psychic: 'Psychic',
};
const WEATHER_JA: Record<Weather, string> = {
  Sun: '晴れ', Rain: '雨', Sand: '砂嵐', Snow: '雪', Hail: 'あられ',
  'Harsh Sunshine': 'おおひでり', 'Heavy Rain': 'おおあめ', 'Strong Winds': 'らんきりゅう',
};
const TERRAIN_JA: Record<Terrain, string> = {
  Electric: 'エレキフィールド', Grassy: 'グラスフィールド', Misty: 'ミストフィールド', Psychic: 'サイコフィールド',
};
const STATUS_JA: Record<string, string> = { brn: 'やけど', par: 'まひ', psn: 'どく', tox: 'もうどく', slp: 'ねむり', frz: 'こおり' };
const STAT_JA = { hp: 'H', atk: 'A', def: 'B', spa: 'C', spd: 'D', spe: 'S' } as const;

function lookup<T>(table: Record<string, T>, v: string | undefined, label: string): T | undefined {
  if (!v) return undefined;
  const hit = table[v] ?? table[v.replace(/(フィールド|場)$/, '')] ?? table[v.toLowerCase()];
  if (!hit) throw new Error(`${label}「${v}」が読めません（${Object.keys(table).filter((k) => /[^\x00-\x7f]/.test(k)).join(' / ')}）`);
  return hit;
}

function toPokemon(gen: ReturnType<typeof Generations.get>, s: SetSpec) {
  const p = new Pokemon(gen, s.species, {
    level: s.level,
    item: s.item as never,
    ability: s.ability as never,
    nature: (s.nature ?? 'Serious') as never,
    evs: s.evs,
    ivs: s.ivs,
    boosts: s.boosts,
    teraType: s.teraType,
    status: s.status,
  });
  if (s.hpPercent !== undefined) p.originalCurHP = Math.max(1, Math.floor((p.maxHP() * s.hpPercent) / 100));
  return p;
}

function evText(s: SetSpec): string {
  const parts = (Object.keys(STAT_JA) as (keyof typeof STAT_JA)[])
    .filter((k) => s.evs[k])
    .map((k) => `${STAT_JA[k]}${s.evs[k]}`);
  return parts.length ? parts.join('') : '無振り';
}

function sideView(s: SetSpec, p: Pokemon, statKey: 'atk' | 'spa' | 'def' | 'spd' | 'hp'): SideView {
  const extras: string[] = [];
  const ivs = (Object.keys(s.ivs) as (keyof typeof STAT_JA)[]).map((k) => `${STAT_JA[k]}${s.ivs[k]}`);
  if (ivs.length) extras.push(`個体値${ivs.join('')}`);
  const boosts = (Object.keys(s.boosts) as (keyof typeof STAT_JA)[]).map(
    (k) => `${STAT_JA[k]}${s.boosts[k]! > 0 ? '+' : ''}${s.boosts[k]}`,
  );
  if (boosts.length) extras.push(boosts.join(' '));
  if (s.level !== 50) extras.push(`Lv${s.level}`);
  if (s.status) extras.push(STATUS_JA[s.status]);
  if (s.hpPercent !== undefined) extras.push(`残りHP${s.hpPercent}%`);
  const item = p.item ? ja('items', p.item) : undefined;
  const ability = p.ability ? ja('abilities', p.ability) : undefined;
  const nature = s.nature ? ja('natures', s.nature) : undefined;
  const evs = evText(s);
  return {
    name: ja('species', p.name),
    speciesEn: p.name,
    item,
    itemEn: p.item,
    ability,
    nature,
    evs,
    extras,
    details: [item, ability, nature, evs, ...extras].filter((x): x is string => !!x),
    teraType: s.teraType ? ja('types', s.teraType) : undefined,
    types: p.types.map((t) => ja('types', t)),
    stat: { label: STAT_JA[statKey], value: statKey === 'hp' ? p.maxHP() : p.stats[statKey] },
  };
}

export function runCalc(input: CalcInput): CalcView {
  const f = input.field ?? {};
  const gen = Generations.get((f.gen ?? 9) as 9);
  const level = f.level ?? 50;
  const aSpec = typeof input.attacker === 'string' ? parseSet(input.attacker, level) : input.attacker;
  const dSpec = typeof input.defender === 'string' ? parseSet(input.defender, level) : input.defender;
  const attacker = toPokemon(gen, aSpec);
  const defender = toPokemon(gen, dSpec);

  const moveName = resolve('moves', input.move.replace(/\s*(急所|きゅうしょ)$/, ''));
  const crit = !!f.crit || /(急所|きゅうしょ)$/.test(input.move.trim());
  const move = new Move(gen, moveName, { isCrit: crit });

  const weather = lookup(WEATHER, f.weather, '天候');
  const terrain = lookup(TERRAIN, f.terrain, 'フィールド');
  const field = new Field({
    gameType: f.doubles ? 'Doubles' : 'Singles',
    weather,
    terrain,
    attackerSide: { isHelpingHand: !!f.helpingHand },
    defenderSide: {
      isReflect: !!f.reflect,
      isLightScreen: !!f.lightScreen,
      isAuroraVeil: !!f.auroraVeil,
      isFriendGuard: !!f.friendGuard,
    },
  });

  const result = calculate(gen, attacker, defender, move, field);
  const [min, max] = result.range();
  const maxHP = result.defender.maxHP();
  const curHP = result.defender.curHP();

  const dmg = result.damage;
  const rolls = Array.isArray(dmg) && typeof dmg[0] === 'number' ? (dmg as number[]) : [];

  let ko: CalcView['ko'];
  if (max === 0) ko = { text: 'ダメージなし', n: 0 };
  else {
    try {
      const k = result.kochance();
      if (!k.n) ko = { text: '確定数なし', n: 0 };
      else if (k.chance === undefined || k.chance >= 1) ko = { text: `確定${k.n}発`, n: k.n, chance: 1 };
      else ko = { text: `乱数${k.n}発 (${(k.chance * 100).toFixed(1)}%)`, n: k.n, chance: k.chance };
    } catch {
      ko = { text: '確定数なし', n: 0 };
    }
  }

  const category = move.category === 'Physical' ? '物理' : move.category === 'Special' ? '特殊' : '変化';
  const usesDef = move.overrideDefensiveStat
    ? move.overrideDefensiveStat
    : category === '物理' ? 'def' : 'spd';
  const usesAtk = move.overrideOffensiveStat ?? (category === '物理' ? 'atk' : 'spa');

  const conditions = [
    f.doubles ? 'ダブル' : 'シングル',
    weather ? WEATHER_JA[weather] : '',
    terrain ? TERRAIN_JA[terrain] : '',
    crit ? '急所' : '',
    f.reflect ? 'リフレクター' : '',
    f.lightScreen ? 'ひかりのかべ' : '',
    f.auroraVeil ? 'オーロラベール' : '',
    f.helpingHand ? 'てだすけ' : '',
    f.friendGuard ? 'フレンドガード' : '',
  ].filter(Boolean);

  return {
    attacker: sideView(aSpec, attacker, usesAtk as 'atk' | 'spa' | 'def'),
    defender: { ...sideView(dSpec, defender, usesDef as 'def' | 'spd'), },
    move: { name: ja('moves', move.name), type: ja('types', move.type), category, bp: move.bp, crit: crit || move.isCrit, hits: move.hits },
    min,
    max,
    maxHP,
    curHP,
    minPct: (min / maxHP) * 100,
    maxPct: (max / maxHP) * 100,
    rolls,
    ko,
    conditions,
    desc: (() => {
      try {
        return result.desc();
      } catch {
        return '';
      }
    })(),
  };
}
