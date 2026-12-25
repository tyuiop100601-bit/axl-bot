require('dotenv').config();
const http = require('http');
const {
  Client,
  GatewayIntentBits,
  REST,
  Routes,
  SlashCommandBuilder,
} = require('discord.js');
const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  VoiceConnectionStatus,
  entersState,
  NoSubscriberBehavior,
} = require('@discordjs/voice');
const play = require('play-dl');

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID || '1586107464179515586';
const PORT = Number(process.env.PORT) || 3000;

if (!TOKEN) {
  console.error('Missing DISCORD_TOKEN in environment variables.');
  process.exit(1);
}

// خادم HTTP بسيط لدعم فحص المنفذ في Render Web Service
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('A X L bot is running');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`HTTP server listening on port ${PORT}`);
});

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMembers,
  ],
});

const guildStates = new Map();

function getGuildState(guildId) {
  if (!guildStates.has(guildId)) {
    const player = createAudioPlayer({
      behaviors: {
        noSubscriber: NoSubscriberBehavior.Pause,
      },
    });
    guildStates.set(guildId, {
      connection: null,
      player,
    });
  }
  return guildStates.get(guildId);
}

async function resolveMemberVoiceChannel(interaction) {
  const guild = interaction.guild;
  const cached = interaction.member?.voice?.channel;
  const voiceStateChannel =
    guild?.voiceStates?.cache?.get(interaction.user.id)?.channel || null;

  console.log('VOICE DEBUG:', {
    userId: interaction.user.id,
    memberChannel: interaction.member?.voice?.channelId || null,
    guildStateChannel: voiceStateChannel?.id || null,
  });

  if (cached) return cached;
  if (voiceStateChannel) return voiceStateChannel;

  if (!guild) return null;
  try {
    const member = await guild.members.fetch(interaction.user.id);
    return (
      member?.voice?.channel ||
      guild.voiceStates?.cache?.get(interaction.user.id)?.channel ||
      null
    );
  } catch {
    return null;
  }
}

const commands = [
  new SlashCommandBuilder()
    .setName('join')
    .setDescription('إدخال A X L إلى الروم الصوتي الحالي'),
  new SlashCommandBuilder()
    .setName('leave')
    .setDescription('إخراج A X L من الروم الصوتي'),
  new SlashCommandBuilder()
    .setName('play')
    .setDescription('تشغيل مقطع صوتي من رابط أو بحث يوتيوب')
    .addStringOption((option) =>
      option
        .setName('query')
        .setDescription('رابط يوتيوب أو اسم الأغنية')
        .setRequired(true)
    ),
].map((cmd) => cmd.toJSON());

async function registerCommands() {
  const rest = new REST({ version: '10' }).setToken(TOKEN);
  await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
  console.log('Slash commands registered.');
}

client.once('ready', async () => {
  console.log(`Logged in as ${client.user.tag}`);
  try {
    await registerCommands();
  } catch (err) {
    console.error('Failed to register slash commands:', err);
  }
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const guildId = interaction.guildId;
  if (!guildId) return;

  const state = getGuildState(guildId);

  if (interaction.commandName === 'join') {
    const voiceChannel = await resolveMemberVoiceChannel(interaction);
    if (!voiceChannel) {
      await interaction.reply({
        content: 'ادخل روم صوتي أولاً ثم جرّب `/join`.',
        ephemeral: true,
      });
      return;
    }

    try {
      const connection = joinVoiceChannel({
        channelId: voiceChannel.id,
        guildId: interaction.guild.id,
        adapterCreator: interaction.guild.voiceAdapterCreator,
        selfDeaf: true,
      });

      connection.subscribe(state.player);
      state.connection = connection;

      await entersState(connection, VoiceConnectionStatus.Ready, 15_000);
      await interaction.reply(`دخل **A X L** إلى <#${voiceChannel.id}>.`);
    } catch (err) {
      console.error('Join error:', err);
      await interaction.reply({
        content: 'تعذر تثبيت الاتصال الصوتي خلال المهلة المحددة.',
        ephemeral: true,
      });
    }
    return;
  }

  if (interaction.commandName === 'leave') {
    if (state.connection) {
      state.player.stop();
      state.connection.destroy();
      state.connection = null;
      await interaction.reply('خرج **A X L** من الروم الصوتي.');
    } else {
      await interaction.reply({
        content: 'البوت ليس داخل روم صوتي حالياً.',
        ephemeral: true,
      });
    }
    return;
  }

  if (interaction.commandName === 'play') {
    const voiceChannel = await resolveMemberVoiceChannel(interaction);
    if (!voiceChannel) {
      await interaction.reply({
        content: 'ادخل روم صوتي أولاً ثم جرّب `/play`.',
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply();

    const query = interaction.options.getString('query', true);

    try {
      let url = query;
      if (play.yt_validate(query) !== 'video') {
        const results = await play.search(query, { limit: 1 });
        if (!results || !results.length) {
          await interaction.editReply('لم يتم العثور على نتيجة مطابقة.');
          return;
        }
        url = results[0].url;
      }

      const connection = joinVoiceChannel({
        channelId: voiceChannel.id,
        guildId: interaction.guild.id,
        adapterCreator: interaction.guild.voiceAdapterCreator,
        selfDeaf: true,
      });

      connection.subscribe(state.player);
      state.connection = connection;

      await entersState(connection, VoiceConnectionStatus.Ready, 15_000);

      const stream = await play.stream(url);
      const resource = createAudioResource(stream.stream, {
        inputType: stream.type,
      });

      state.player.play(resource);
      await interaction.editReply(`جاري التشغيل: ${url}`);
    } catch (err) {
      console.error('Play error:', err);
      await interaction.editReply(
        'تعذر تشغيل الصوت من هذا المصدر حالياً (قد يكون بسبب قيود الاستضافة أو البث).'
      );
    }
  }
});

client.on('guildCreate', (guild) => {
  const s = getGuildState(guild.id);
  s.player.on('error', (error) => {
    console.error('Audio player error:', error.message);
  });
});

client.on('error', (err) => {
  console.error('Discord client error:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});

client.login(TOKEN).catch((err) => {
  console.error('Failed to login to Discord:', err);
  process.exit(1);
});
