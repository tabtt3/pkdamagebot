// ローカル実行用 CLI
//   npm run calc -- "サーフゴー@メガネ ひかえめ C252" ゴールドラッシュ "ハバタクカミ H4" [オプション]
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { runCalc } from './calc.js';
import { interactive } from './interactive.js';
import { renderPng } from './render.js';
import { loadImages } from './sprites.js';

const HELP = `使い方:
  npm run calc                                        対話形式で入力
  npm run calc -- "<攻撃側>" "<技>" "<防御側>" [オプション]   1行で指定

例:
  npm run calc -- "サーフゴー@メガネ ひかえめ C252" ゴールドラッシュ "ハバタクカミ H4"
  npm run calc -- "パオジアン@タスキ いじっぱり A252 テラスあく" "つららおとし 急所" "カイリュー H252B4" --doubles

型の書き方（順不同・空白区切り）:
  ポケモン@持ち物   先頭に書く（持ち物は「メガネ」「ハチマキ」「タスキ」など略称可）
  性格             ひかえめ / いじっぱり など
  努力値           H252D4 / C252S4 のように書く（未指定は無振り）
  個体値           個体S0 / IV:A0
  ランク補正       C+1 / B-1
  テラスタル       テラスはがね
  特性             特性名をそのまま、または 特性:かたやぶり
  その他           Lv50 / HP50% / やけど / まひ

オプション:
  -o, --out <file>      出力先（既定: out/<攻撃側>-<技>-<防御側>.png）
  --doubles             ダブルバトル（範囲技の威力補正あり）
  --weather <天候>      晴れ / 雨 / 砂 / 雪
  --terrain <場>        エレキ / グラス / ミスト / サイコ
  --crit                急所（技名の後ろに「急所」と書いても可）
  --reflect             防御側にリフレクター
  --light-screen        防御側にひかりのかべ
  --aurora-veil         防御側にオーロラベール
  --helping-hand        てだすけ
  --friend-guard        フレンドガード
  --level <n>           既定のレベル（既定: 50）
  --json                計算結果をJSONでも表示
`;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', short: 'o' },
    doubles: { type: 'boolean' },
    weather: { type: 'string' },
    terrain: { type: 'string' },
    crit: { type: 'boolean' },
    reflect: { type: 'boolean' },
    'light-screen': { type: 'boolean' },
    'aurora-veil': { type: 'boolean' },
    'helping-hand': { type: 'boolean' },
    'friend-guard': { type: 'boolean' },
    level: { type: 'string' },
    json: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
});

if (!values.help && positionals.length === 0) {
  try {
    await interactive();
  } catch (e) {
    // Ctrl+C
    if ((e as Error).name !== 'ExitPromptError') throw e;
  }
  console.log('終了しました');
  process.exit(0);
}

if (values.help || positionals.length < 3) {
  console.log(HELP);
  process.exit(values.help ? 0 : 1);
}

const [attacker, move, defender] = positionals;

try {
  const view = runCalc({
    attacker,
    move,
    defender,
    field: {
      doubles: values.doubles,
      weather: values.weather,
      terrain: values.terrain,
      crit: values.crit,
      reflect: values.reflect,
      lightScreen: values['light-screen'],
      auroraVeil: values['aurora-veil'],
      helpingHand: values['helping-hand'],
      friendGuard: values['friend-guard'],
      level: values.level ? Number(values.level) : undefined,
    },
  });

  const png = renderPng(view, await loadImages(view));
  const safe = (s: string) => s.replace(/[\\/:*?"<>|\s]+/g, '_');
  const out =
    values.out ?? path.join('out', `${safe(view.attacker.name)}-${safe(view.move.name)}-${safe(view.defender.name)}.png`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, png);

  console.log(
    `${view.attacker.name}の${view.move.name} → ${view.defender.name}: ` +
      `${view.min}〜${view.max} (${view.minPct.toFixed(1)}%〜${view.maxPct.toFixed(1)}%) ${view.ko.text}`,
  );
  if (values.json) console.log(JSON.stringify(view, null, 2));
  console.log(`画像: ${out}`);
} catch (e) {
  console.error(`エラー: ${(e as Error).message}`);
  process.exit(1);
}
