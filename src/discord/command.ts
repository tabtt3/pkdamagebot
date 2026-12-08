// /dame コマンドの定義
import {
  ApplicationIntegrationType,
  InteractionContextType,
  SlashCommandBuilder,
} from 'discord.js';

export const COMMAND_NAME = 'dame';

export const dameCommand = new SlashCommandBuilder()
  .setName(COMMAND_NAME)
  .setDescription('ダメージ計算して結果を画像で貼る')
  // サーバーに入れても、個人にインストールしてDMやどのサーバーでも使ってもOK
  .setIntegrationTypes(ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall)
  .setContexts(InteractionContextType.Guild, InteractionContextType.BotDM, InteractionContextType.PrivateChannel)
  .addStringOption((o) =>
    o
      .setName('攻撃側')
      .setNameLocalization('en-US', 'attacker')
      .setDescription('例: サーフゴー@メガネ ひかえめ C252 テラスはがね')
      .setRequired(true)
      .setAutocomplete(true),
  )
  .addStringOption((o) =>
    o.setName('技').setNameLocalization('en-US', 'move').setDescription('例: ゴールドラッシュ').setRequired(true).setAutocomplete(true),
  )
  .addStringOption((o) =>
    o
      .setName('防御側')
      .setNameLocalization('en-US', 'defender')
      .setDescription('例: ハバタクカミ H252D4 おくびょう')
      .setRequired(true)
      .setAutocomplete(true),
  )
  .addBooleanOption((o) => o.setName('ダブル').setNameLocalization('en-US', 'doubles').setDescription('ダブルバトル'))
  .addBooleanOption((o) => o.setName('急所').setNameLocalization('en-US', 'crit').setDescription('急所に当たった場合'))
  .addStringOption((o) =>
    o
      .setName('天候')
      .setNameLocalization('en-US', 'weather')
      .setDescription('天候')
      .addChoices(
        { name: '晴れ', value: '晴れ' },
        { name: '雨', value: '雨' },
        { name: '砂嵐', value: '砂' },
        { name: '雪', value: '雪' },
      ),
  )
  .addStringOption((o) =>
    o
      .setName('フィールド')
      .setNameLocalization('en-US', 'terrain')
      .setDescription('フィールド')
      .addChoices(
        { name: 'エレキフィールド', value: 'エレキ' },
        { name: 'グラスフィールド', value: 'グラス' },
        { name: 'ミストフィールド', value: 'ミスト' },
        { name: 'サイコフィールド', value: 'サイコ' },
      ),
  )
  .addStringOption((o) =>
    o
      .setName('壁')
      .setNameLocalization('en-US', 'screen')
      .setDescription('防御側の壁')
      .addChoices(
        { name: 'リフレクター', value: 'reflect' },
        { name: 'ひかりのかべ', value: 'lightScreen' },
        { name: 'オーロラベール', value: 'auroraVeil' },
      ),
  )
  .addBooleanOption((o) => o.setName('てだすけ').setNameLocalization('en-US', 'helping_hand').setDescription('てだすけ'))
  .addBooleanOption((o) =>
    o.setName('フレンドガード').setNameLocalization('en-US', 'friend_guard').setDescription('防御側にフレンドガード'),
  )
  .addBooleanOption((o) =>
    o.setName('自分だけに表示').setNameLocalization('en-US', 'private').setDescription('結果を自分だけに表示する'),
  );
