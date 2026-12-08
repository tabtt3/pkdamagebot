// /dame コマンドを Discord に登録する（コマンドの定義を変えたときだけ実行）
//   npm run register
//   DISCORD_GUILD_ID を設定するとそのサーバーにだけ即時登録（開発用）。未設定ならグローバル登録。
import { REST, Routes } from 'discord.js';
import { dameCommand } from './command.js';

const token = process.env.DISCORD_TOKEN;
const appId = process.env.DISCORD_APPLICATION_ID;
const guildId = process.env.DISCORD_GUILD_ID;

if (!token || !appId) {
  console.error('DISCORD_TOKEN と DISCORD_APPLICATION_ID を .env に設定してください');
  process.exit(1);
}

const rest = new REST().setToken(token);
const body = [dameCommand.toJSON()];

if (guildId) {
  await rest.put(Routes.applicationGuildCommands(appId, guildId), { body });
  console.log(`サーバー ${guildId} に /${dameCommand.name} を登録しました（すぐ使えます）`);
} else {
  await rest.put(Routes.applicationCommands(appId), { body });
  console.log(`/${dameCommand.name} をグローバルに登録しました（反映まで少しかかることがあります）`);
}
