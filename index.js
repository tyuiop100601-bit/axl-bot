const http = require('http');
const PORT = process.env.PORT || 3000;
http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('AXL bot is alive');
  })
  .listen(PORT, () => {
    console.log(`HTTP server listening on port ${PORT}`);
  });
require('dotenv').config();
const { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder } = require('discord.js');

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID || '1586107464179515586';

if (!TOKEN) {
  console.error('Missing DISCORD_TOKEN in environment variables.');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const commands = [
  new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Check A X L latency'),
  new SlashCommandBuilder()
    .setName('play')
    .setDescription('Queue a song (voice engine setup required)')
    .addStringOption(opt =>
      opt.setName('query')
        .setDescription('Song name or link')
        .setRequired(true)
    )
].map(cmd => cmd.toJSON());

client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);
  try {
    const rest = new REST({ version: '10' }).setToken(TOKEN);
    await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
    console.log('Slash commands registered.');
  } catch (err) {
    console.error('Failed to register commands:', err);
  }
});

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'ping') {
    await interaction.reply(`Pong! ${Math.round(client.ws.ping)}ms`);
  } else if (interaction.commandName === 'play') {
    const query = interaction.options.getString('query', true);
    await interaction.reply(`تم استلام طلب **A X L**: \`${query}\` (أضف محرك الصوت لتشغيل الفويس).`);
  }
});

client.login(TOKEN);
