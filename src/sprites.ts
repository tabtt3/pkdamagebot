// ポケモンと持ち物の画像を PokeAPI/sprites から取得する（一度取ったものは .cache/ に保存して使い回す）
//   画像は株式会社ポケモンの著作物です。表示しない場合は環境変数 SHOW_SPRITES=false を設定してください。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import namesJson from '../data/names.json' with { type: 'json' };
import type { CalcView } from './calc.js';

const sprites = (namesJson as unknown as { sprites: { species: Record<string, number>; items: Record<string, string> } })
  .sprites;

const BASE = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites';
const CACHE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.cache', 'sprites');

export interface RenderImages {
  attacker?: Buffer;
  defender?: Buffer;
  attackerItem?: Buffer;
  defenderItem?: Buffer;
}

export const spritesEnabled = () => !/^(false|0|off|no)$/i.test(process.env.SHOW_SPRITES ?? '');

const memory = new Map<string, Promise<Buffer | undefined>>();

async function fetchCached(rel: string): Promise<Buffer | undefined> {
  const file = path.join(CACHE_DIR, rel);
  try {
    return fs.readFileSync(file);
  } catch {
    // 未取得
  }
  try {
    const res = await fetch(`${BASE}/${rel}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return undefined;
    const buf = Buffer.from(await res.arrayBuffer());
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buf);
    return buf;
  } catch {
    return undefined; // 取れなければ画像なしで描く
  }
}

function load(rel: string | undefined) {
  if (!rel) return Promise.resolve(undefined);
  let p = memory.get(rel);
  if (!p) {
    p = fetchCached(rel);
    memory.set(rel, p);
    // 失敗したものは次回また試す
    p.then((b) => b ?? memory.delete(rel));
  }
  return p;
}

const speciesPath = (en: string) => {
  const id = sprites.species[en];
  return id ? `pokemon/other/home/${id}.png` : undefined;
};
const itemPath = (en: string | undefined) => {
  const ident = en && sprites.items[en];
  return ident ? `items/${ident}.png` : undefined;
};

/** 計算結果に必要な画像をまとめて取得 */
export async function loadImages(v: CalcView): Promise<RenderImages> {
  if (!spritesEnabled()) return {};
  const [attacker, defender, attackerItem, defenderItem] = await Promise.all([
    load(speciesPath(v.attacker.speciesEn)),
    load(speciesPath(v.defender.speciesEn)),
    load(itemPath(v.attacker.itemEn)),
    load(itemPath(v.defender.itemEn)),
  ]);
  return { attacker, defender, attackerItem, defenderItem };
}
