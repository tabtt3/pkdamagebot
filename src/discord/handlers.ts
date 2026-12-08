// /dame のインタラクション処理（bot.ts から呼ぶ。Discord への接続とは切り離してある）
import {
  MessageFlags,
  type AutocompleteInteraction,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from 'discord.js';
import { runCalc, type FieldOptions } from '../calc.js';
import { suggestMoves, suggestSet } from './autocomplete.js';
import { getState, saveState, type DameState } from './state.js';
import { applySelect, buildModal, buildResult, parseId, type SelectKey, type ToggleKey } from './ui.js';

const EXAMPLE = '書き方の例: `サーフゴー@メガネ ひかえめ C252 テラスはがね`';
const EXPIRED = 'この結果は古くて操作できません。もう一度 `/dame` で計算してください。';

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

/** スラッシュコマンドのオプション → 場の条件 */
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

/** 入力を検証。問題があればエラーメッセージを返す */
function validate(s: Pick<DameState, 'attacker' | 'move' | 'defender' | 'field'>): string | undefined {
  try {
    runCalc(s);
    return undefined;
  } catch (e) {
    return (e as Error).message;
  }
}

export async function onCommand(i: ChatInputCommandInteraction) {
  const input = {
    attacker: i.options.getString('攻撃側', true),
    move: i.options.getString('技', true),
    defender: i.options.getString('防御側', true),
    field: fieldFrom(i),
  };
  const ephemeral = i.options.getBoolean('自分だけに表示') ?? false;

  // 計算は一瞬なので先に検証し、入力ミスは本人にだけ返す
  const err = validate(input);
  if (err) {
    await i.reply({
      content: `⚠️ ${err}\n入力: \`${input.attacker}\` / \`${input.move}\` / \`${input.defender}\`\n${EXAMPLE}`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  // 画像の取得・描画に少しかかることがあるので「考え中…」を先に出す
  await i.deferReply(ephemeral ? { flags: MessageFlags.Ephemeral } : {});
  const state = { ...input, userId: i.user.id };
  const sid = saveState(state);
  await i.editReply(await buildResult({ ...state, updatedAt: Date.now() }, sid));
}

/**
 * 状態を変えて結果を出し直す。
 *   コマンドを実行した本人 → 元のメッセージを書き換える
 *   ほかの人             → その人にだけ見える新しい結果を出す（元のメッセージはそのまま）
 */
async function rerender(
  i: ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction,
  sid: string,
  state: DameState,
  next: Omit<DameState, 'updatedAt' | 'userId'>,
) {
  const owner = i.user.id === state.userId;
  if (owner && (!i.isModalSubmit() || i.isFromMessage())) {
    await i.deferUpdate();
    saveState({ ...next, userId: state.userId }, sid);
    await i.editReply({ ...(await buildResult({ ...next, userId: state.userId, updatedAt: Date.now() }, sid)), attachments: [] });
  } else {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const mine = { ...next, userId: i.user.id };
    const newSid = saveState(mine);
    await i.editReply(await buildResult({ ...mine, updatedAt: Date.now() }, newSid));
  }
}

export async function onButton(i: ButtonInteraction) {
  const id = parseId(i.customId);
  if (!id) return;
  const state = getState(id.sid);
  if (!state) {
    await i.reply({ content: EXPIRED, flags: MessageFlags.Ephemeral });
    return;
  }
  if (id.op === 'edit' || id.op === 'swap') {
    await i.showModal(buildModal(state, id.sid, id.op));
    return;
  }
  if (id.op === 't') {
    const key = id.arg as ToggleKey;
    const { userId: _u, updatedAt: _t, ...rest } = state;
    await rerender(i, id.sid, state, { ...rest, field: { ...state.field, [key]: !state.field[key] } });
  }
}

export async function onSelect(i: StringSelectMenuInteraction) {
  const id = parseId(i.customId);
  if (!id || id.op !== 's') return;
  const state = getState(id.sid);
  if (!state) {
    await i.reply({ content: EXPIRED, flags: MessageFlags.Ephemeral });
    return;
  }
  const { userId: _u, updatedAt: _t, ...rest } = state;
  await rerender(i, id.sid, state, { ...rest, field: applySelect(state.field, id.arg as SelectKey, i.values[0]) });
}

export async function onModal(i: ModalSubmitInteraction) {
  const id = parseId(i.customId);
  if (!id || id.op !== 'm') return;
  const state = getState(id.sid);
  if (!state) {
    await i.reply({ content: EXPIRED, flags: MessageFlags.Ephemeral });
    return;
  }
  const next = {
    attacker: i.fields.getTextInputValue('attacker').trim(),
    move: i.fields.getTextInputValue('move').trim(),
    defender: i.fields.getTextInputValue('defender').trim(),
    // 攻守を入れ替えたら、片側にだけかかる条件（壁・てだすけ・フレンドガード・急所）は外す
    field:
      id.arg === 'swap'
        ? { ...state.field, reflect: false, lightScreen: false, auroraVeil: false, helpingHand: false, friendGuard: false, crit: false }
        : state.field,
  };
  const err = validate(next);
  if (err) {
    // フォームの中身は消えてしまうので、入力をコピーできる形で返す
    await i.reply({
      content: `⚠️ ${err}\n入力: \`${next.attacker}\` / \`${next.move}\` / \`${next.defender}\`\n${EXAMPLE}`,
      flags: MessageFlags.Ephemeral,
    });
    return;
  }
  await rerender(i, id.sid, state, next);
}
