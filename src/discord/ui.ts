// 結果メッセージ（画像＋ボタン・メニュー）と編集フォームを組み立てる
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  LabelBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { runCalc, type CalcView, type FieldOptions } from '../calc.js';
import { renderPng } from '../render.js';
import { loadImages } from '../sprites.js';
import type { DameState } from './state.js';

// customId の形式: dame:<操作>:<stateId>[:<引数>]
export const ID = {
  toggle: (sid: string, key: ToggleKey) => `dame:t:${sid}:${key}`,
  select: (sid: string, key: SelectKey) => `dame:s:${sid}:${key}`,
  edit: (sid: string) => `dame:edit:${sid}`,
  swap: (sid: string) => `dame:swap:${sid}`,
  modal: (sid: string, mode: 'edit' | 'swap') => `dame:m:${sid}:${mode}`,
};
export function parseId(customId: string) {
  const [prefix, op, sid, arg] = customId.split(':');
  return prefix === 'dame' ? { op, sid, arg } : undefined;
}

export type ToggleKey = 'crit' | 'doubles' | 'helpingHand' | 'friendGuard';
export type SelectKey = 'weather' | 'terrain' | 'screen';

const TOGGLES: { key: ToggleKey; label: string }[] = [
  { key: 'crit', label: '急所' },
  { key: 'doubles', label: 'ダブル' },
  { key: 'helpingHand', label: 'てだすけ' },
  { key: 'friendGuard', label: 'フレンドガード' },
];

const SELECTS: Record<SelectKey, { label: string; options: { value: string; label: string }[] }> = {
  weather: {
    label: '天候',
    options: [
      { value: 'none', label: 'なし' },
      { value: '晴れ', label: '晴れ' },
      { value: '雨', label: '雨' },
      { value: '砂', label: '砂嵐' },
      { value: '雪', label: '雪' },
    ],
  },
  terrain: {
    label: 'フィールド',
    options: [
      { value: 'none', label: 'なし' },
      { value: 'エレキ', label: 'エレキフィールド' },
      { value: 'グラス', label: 'グラスフィールド' },
      { value: 'ミスト', label: 'ミストフィールド' },
      { value: 'サイコ', label: 'サイコフィールド' },
    ],
  },
  screen: {
    label: '防御側の壁',
    options: [
      { value: 'none', label: 'なし' },
      { value: 'reflect', label: 'リフレクター' },
      { value: 'lightScreen', label: 'ひかりのかべ' },
      { value: 'auroraVeil', label: 'オーロラベール' },
    ],
  },
};

/** フィールドの現在値（メニューの選択状態用） */
export function currentSelect(f: FieldOptions, key: SelectKey): string {
  if (key === 'weather') return f.weather ?? 'none';
  if (key === 'terrain') return f.terrain ?? 'none';
  return f.reflect ? 'reflect' : f.lightScreen ? 'lightScreen' : f.auroraVeil ? 'auroraVeil' : 'none';
}

/** メニューで選んだ値をフィールドに反映 */
export function applySelect(f: FieldOptions, key: SelectKey, value: string): FieldOptions {
  const v = value === 'none' ? undefined : value;
  if (key === 'weather') return { ...f, weather: v };
  if (key === 'terrain') return { ...f, terrain: v };
  return { ...f, reflect: v === 'reflect', lightScreen: v === 'lightScreen', auroraVeil: v === 'auroraVeil' };
}

export function summary(v: CalcView): string {
  return (
    `**${v.attacker.name}**の**${v.move.name}** → **${v.defender.name}**\n` +
    `${v.minPct.toFixed(1)}%〜${v.maxPct.toFixed(1)}%（${v.min}〜${v.max} / ${v.maxHP}） **${v.ko.text}**`
  );
}

function components(sid: string, f: FieldOptions) {
  const rows: ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] = [];
  rows.push(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      TOGGLES.map(({ key, label }) => {
        const on = !!f[key];
        return new ButtonBuilder()
          .setCustomId(ID.toggle(sid, key))
          .setLabel(on ? `✓ ${label}` : label)
          .setStyle(on ? ButtonStyle.Primary : ButtonStyle.Secondary);
      }),
    ),
  );
  rows.push(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(ID.edit(sid)).setLabel('型・技を編集').setEmoji('✏️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(ID.swap(sid)).setLabel('攻守を入れ替え').setEmoji('🔄').setStyle(ButtonStyle.Secondary),
    ),
  );
  for (const key of Object.keys(SELECTS) as SelectKey[]) {
    const def = SELECTS[key];
    const cur = currentSelect(f, key);
    rows.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(ID.select(sid, key))
          .addOptions(
            def.options.map((o) => ({ value: o.value, label: `${def.label}: ${o.label}`, default: o.value === cur })),
          ),
      ),
    );
  }
  return rows;
}

/** 状態から結果メッセージを作る（計算できない入力なら例外） */
export async function buildResult(state: DameState, sid: string) {
  const view = runCalc({ attacker: state.attacker, move: state.move, defender: state.defender, field: state.field });
  const png = renderPng(view, await loadImages(view));
  const file = new AttachmentBuilder(png, { name: 'damage.png', description: summary(view).replace(/\*/g, '') });
  return { content: summary(view), files: [file], components: components(sid, state.field) };
}

/** 型・技の編集フォーム（攻守入れ替えのときは入れ替えた状態で開き、技を空にする） */
export function buildModal(state: DameState, sid: string, mode: 'edit' | 'swap') {
  const atk = mode === 'swap' ? state.defender : state.attacker;
  const def = mode === 'swap' ? state.attacker : state.defender;
  const move = mode === 'swap' ? '' : state.move;
  const field = (id: string, label: string, value: string, placeholder: string, description: string) => {
    const input = new TextInputBuilder()
      .setCustomId(id)
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMaxLength(200)
      .setPlaceholder(placeholder);
    if (value) input.setValue(value);
    return new LabelBuilder().setLabel(label).setDescription(description).setTextInputComponent(input);
  };
  return new ModalBuilder()
    .setCustomId(ID.modal(sid, mode))
    .setTitle(mode === 'swap' ? '攻守を入れ替え（技を入力）' : '型・技を編集')
    .addLabelComponents(
      field('attacker', '攻撃側', atk, 'サーフゴー@メガネ ひかえめ C252 テラスはがね', 'ポケモン@持ち物 性格 努力値 特性 テラス〇〇 C+1 など'),
      field('move', '技', move, 'ゴールドラッシュ', mode === 'swap' ? '入れ替えた攻撃側が使う技' : '末尾に「急所」と書いても可'),
      field('defender', '防御側', def, 'ハバタクカミ H252D4', '書き方は攻撃側と同じ'),
    );
}
