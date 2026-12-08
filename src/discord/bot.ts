// Discord Bot 本体（Gateway 接続。ローカルの PC で起動すれば動く）
//   npm run bot
import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { COMMAND_NAME } from './command.js';
import { onAutocomplete, onButton, onCommand, onModal, onSelect } from './handlers.js';

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error('DISCORD_TOKEN が設定されていません（.env を確認してください）');
  process.exit(1);
}

// スラッシュコマンドだけ使うので特権インテントは不要
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.once(Events.ClientReady, (c) => {
  console.log(`ログインしました: ${c.user.tag}`);
  console.log(`招待URL: https://discord.com/oauth2/authorize?client_id=${c.user.id}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isAutocomplete() && interaction.commandName === COMMAND_NAME) {
      await onAutocomplete(interaction);
    } else if (interaction.isChatInputCommand() && interaction.commandName === COMMAND_NAME) {
      await onCommand(interaction);
    } else if (interaction.isButton() && interaction.customId.startsWith('dame:')) {
      await onButton(interaction);
    } else if (interaction.isStringSelectMenu() && interaction.customId.startsWith('dame:')) {
      await onSelect(interaction);
    } else if (interaction.isModalSubmit() && interaction.customId.startsWith('dame:')) {
      await onModal(interaction);
    }
  } catch (e) {
    console.error(e);
    // 応答前に落ちた場合は本人にだけエラーを返す
    if (interaction.isRepliable() && !interaction.isAutocomplete()) {
      const content = '⚠️ 計算中にエラーが起きました';
      if (interaction.deferred || interaction.replied) await interaction.followUp({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
      else await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  }
});

client.login(token);
