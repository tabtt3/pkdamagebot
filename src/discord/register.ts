// /dame コマンドを Discord に登録する（コマンドの定義を変えたときだけ実行）
//   npm run register              → グローバル登録（サーバーに追加・自分のアプリに追加のどちらでも使える）
//   DISCORD_GUILD_ID を設定すると  → そのサーバーにだけ即時登録（開発用。サーバーに追加したBotでのみ表示）
import { REST, Routes, type RESTPostAPIChatInputApplicationCommandsJSONBody } from 'discord.js';
import { dameCommand } from './command.js';

const token = process.env.DISCORD_TOKEN;
const appId = process.env.DISCORD_APPLICATION_ID;
const guildId = process.env.DISCORD_GUILD_ID?.trim();

if (!token || !appId) {
  console.error('DISCORD_TOKEN と DISCORD_APPLICATION_ID を .env に設定してください');
  process.exit(1);
}

const rest = new REST().setToken(token);
const command: RESTPostAPIChatInputApplicationCommandsJSONBody = dameCommand.toJSON();

try {
  if (guildId) {
    // サーバー専用のコマンドでは「どこに追加できるか」の指定は使えないので外す
    const { integration_types: _i, contexts: _c, ...guildCommand } = command;
    const res = (await rest.put(Routes.applicationGuildCommands(appId, guildId), { body: [guildCommand] })) as { name: string }[];
    console.log(`サーバー ${guildId} に登録しました: ${res.map((c) => `/${c.name}`).join(', ')}`);
    console.log('※ サーバー専用の登録です。「サーバーに追加」したBotで、このサーバーでのみ表示されます。');
    console.log('  「自分のアプリに追加」で使う場合や他のサーバーでも使う場合は、DISCORD_GUILD_ID を空にして登録し直してください。');
  } else {
    const res = (await rest.put(Routes.applicationCommands(appId), { body: [command] })) as { name: string }[];
    console.log(`グローバルに登録しました: ${res.map((c) => `/${c.name}`).join(', ')}`);
    console.log('※ 反映まで数分かかることがあります。表示されないときは Discord を Ctrl+R（⌘+R）で再読み込みしてください。');
  }
} catch (e) {
  console.error('登録に失敗しました。トークンと Application ID が同じアプリのものか確認してください。');
  console.error(e);
  process.exit(1);
}
