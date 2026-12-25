require('dotenv').config();
const http = require('http');
const { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder } = require('discord.js');
const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  entersState
} = require('@discordjs/voice');
const play = require('play-dl');

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID || '1586107464179515586';

if (!TOKEN) {
  console.error('Missing DISCORD_TOKEN in environment variables.');
  process.exit(1);
}

const PORT = process.env.PORT || 3000;
http
  .createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('AXL bot is alive');
  })
  .listen(PORT, () => {
    console.log(`HTTP server listening on port ${PORT}`);
  });

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates
  ]
});

const guildPlayers = new Map();

const commands = [
  new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Check A X L latency'),
  new SlashCommandBuilder()
    .setName('join')
    .setDescription('Join your current voice channel'),
  new SlashCommandBuilder()
    .setName('leave')
    .setDescription('Leave the voice channel'),
  new SlashCommandBuilder()
    .setName('play')
    .setDescription('Play a song from YouTube (link or name)')
    .addStringOption(opt =>
      opt.setName('query')
        .setDescription('YouTube URL or song name')
        .setRequired(true)
    )
].map(cmd => cmd.toJSON());

function getOrCreateState(guildId) {
  if (!guildPlayers.has(guildId)) {
    const player = createAudioPlayer();
    guildPlayers.set(guildId, { player, connection: null });
  }
  return guildPlayers.get(guildId);
}

client.once('clientReady', async () => {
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
    return;
  }

  const memberVoice = interaction.member?.voice?.channel;
  const state = getOrCreateState(interaction.guildId);

  if (interaction.commandName === 'join') {
    if (!memberVoice) {
      await interaction.reply({ content: 'ادخل روم صوتي أولاً في سيرفر **AXL**.', ephemeral: true });
      return;
    }

    const connection = joinVoiceChannel({
      channelId: memberVoice.id,
      guildId: interaction.guildId,
      adapterCreator: interaction.guild.voiceAdapterCreator
    });
    state.connection = connection;
    connection.subscribe(state.player);

    try {
      await entersState(connection, VoiceConnectionStatus.Ready, 15_000);
      await interaction.reply(`دخل **A X L** إلى <#${memberVoice.id}>.`);
    } catch {
      await interaction.reply('تعذر تثبيت الاتصال الصوتي خلال المهلة المحددة.');
    }
    return;
  }

  if (interaction.commandName === 'leave') {
    if (state.connection) {
      state.connection.destroy();
      state.connection = null;
      await interaction.reply('خرج **A X L** من الروم الصوتي.');
    } else {
      await interaction.reply({ content: 'البوت ليس داخل روم صوتي حالياً.', ephemeral: true });
    }
    return;
  }

  if (interaction.commandName === 'play') {
    const query = interaction.options.getString('query', true).trim();
    if (!memberVoice) {
      await interaction.reply({ content: 'ادخل روم صوتي أولاً ثم أعد المحاولة.', ephemeral: true });
      return;
    }

    await interaction.deferReply();

    try {
      let videoUrl = query;
      if (play.yt_validate(query) !== 'video') {
        const results = await play.search(query, { limit: 1 });
        if (!results.length) {
          await interaction.editReply('ما لقيت نتيجة مناسبة في يوتيوب.');
          return;
        }
        videoUrl = results[0].url;
      }

      const stream = await play.stream(videoUrl);
      const connection = joinVoiceChannel({
        channelId: memberVoice.id,
        guildId: interaction.guildId,
        adapterCreator: interaction.guild.voiceAdapterCreator
      });
      state.connection = connection;
      connection.subscribe(state.player);

      await entersState(connection, VoiceConnectionStatus.Ready, 15_000);
      const resource = createAudioResource(stream.stream, { inputType: stream.type });
      state.player.play(resource);
      await entersState(state.player, AudioPlayerStatus.Playing, 15_000);
      await interaction.editReply(`جاري التشغيل عبر **A X L** في <#${memberVoice.id}>: ${videoUrl}`);
    } catch (err) {
      console.error('YouTube playback error:', err);
      await interaction.editReply('تعذر تشغيل المقطع من يوتيوب (غالباً بسبب قيود يوتيوب على السحابة أو نقص `ffmpeg`).');
    }
  }
});

client.login(TOKEN);
