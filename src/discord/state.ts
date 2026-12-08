// ボタンやメニューから再計算するために、各メッセージの入力内容を覚えておく
//   メモリに置きつつ .cache/states.json にも保存するので、Bot を再起動しても続きから操作できる
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { FieldOptions } from '../calc.js';

export interface DameState {
  attacker: string;
  move: string;
  defender: string;
  field: FieldOptions;
  userId: string; // コマンドを実行した人（この人が押したときだけ元のメッセージを書き換える）
  updatedAt: number;
}

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.cache', 'states.json');
const MAX = 2000;
const TTL = 1000 * 60 * 60 * 24 * 14; // 2週間

const states = new Map<string, DameState>();
try {
  const saved = JSON.parse(fs.readFileSync(FILE, 'utf8')) as [string, DameState][];
  const now = Date.now();
  for (const [id, s] of saved) if (now - s.updatedAt < TTL) states.set(id, s);
} catch {
  // 初回
}

let timer: NodeJS.Timeout | undefined;
function persist() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(FILE, JSON.stringify([...states]));
    } catch (e) {
      console.error('状態の保存に失敗しました', e);
    }
  }, 500);
}

export function getState(id: string): DameState | undefined {
  return states.get(id);
}

export function saveState(state: Omit<DameState, 'updatedAt'>, id?: string): string {
  const key = id ?? randomBytes(6).toString('base64url');
  states.delete(key); // 挿入順＝古い順にするため入れ直す
  states.set(key, { ...state, updatedAt: Date.now() });
  while (states.size > MAX) states.delete(states.keys().next().value!);
  persist();
  return key;
}
