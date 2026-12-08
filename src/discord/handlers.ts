// /dame のインタラクション処理（bot.ts から呼ぶ。Discord への接続とは切り離してある）
import {
  AttachmentBuilder,
  MessageFlags,
  type AutocompleteInteraction,
  type ChatInputCommandInteraction,
} from 'discord.js';
import { runCalc, type CalcView, type FieldOptions } from '../calc.js';
import { renderPng } from '../render.js';
import { suggestMoves, suggestSet } from './autocomplete.js';

export async function onAutocomplete(i: AutocompleteInteraction) {
  const focused = i.options.getFocused(true);
  const value = String(focused.value ?? '');
  const choices =
    focused.name === '技' ? suggestMoves(value)
    : focused.name === '攻撃側' ? suggestSet(value, 'attacker')
    : focused.name === '防御側' ? suggestSet(value, 'defender')
    : [];
  await i.respond(choices);
}

/** スラッシュコマンドのオプション → 計算の入力 */
export function fieldFrom(i: ChatInputCommandInteraction): FieldOptions {
  const screen = i.options.getString('壁');
  return {
    doubles: i.options.getBoolean('ダブル') ?? false,
    crit: i.options.getBoolean('急所') ?? false,
    weather: i.options.getString('天候') ?? undefined,
    terrain: i.options.getString('フィールド') ?? undefined,
    reflect: screen === 'reflect',
    lightScreen: screen === 'lightScreen',
    auroraVeil: screen === 'auroraVeil',
    helpingHand: i.options.getBoolean('てだすけ') ?? false,
    friendGuard: i.options.getBoolean('フレンドガード') ?? false,
  };
}

export function summary(v: CalcView): string {
  return (
    `**${v.attacker.name}**の**${v.move.name}** → **${v.defender.name}**\n` +
    `${v.minPct.toFixed(1)}%〜${v.maxPct.toFixed(1)}%（${v.min}〜${v.max} / ${v.maxHP}） **${v.ko.text}**`
  );
}

export async function onCommand(i: ChatInputCommandInteraction) {
  const attacker = i.options.getString('攻撃側', true);
  const move = i.options.getString('技', true);
  const defender = i.options.getString('防御側', true);
  const ephemeral = i.options.getBoolean('自分だけに表示') ?? false;

  // 計算は一瞬なので先に行い、入力ミスは本人にだけ返す
  let view: CalcView;
  try {
    view = runCalc({ attacker, move, defender, field: fieldFrom(i) });
  } catch (e) {
    await i.reply({
      content:
        `⚠️ ${(e as Error).message}\n` +
        `入力: \`${attacker}\` / \`${move}\` / \`${defender}\`\n` +
        '書き方の例: `サーフゴー@メガネ ひかえめ C252 テラスはがね`',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // 画像の描画は少し時間がかかることがあるので「考え中…」を先に出す
  await i.deferReply(ephemeral ? { flags: MessageFlags.Ephemeral } : {});
  const png = renderPng(view);
  const file = new AttachmentBuilder(png, { name: 'damage.png', description: summary(view).replace(/\*/g, '') });
  await i.editReply({ content: summary(view), files: [file] });
}
