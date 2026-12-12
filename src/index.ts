import {
  ApplicationIntegrationType,
  Client,
  Events,
  GatewayIntentBits,
  InteractionContextType,
  REST,
  Routes,
  SlashCommandBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
} from "discord.js";
import { loadConfig } from "./config/env.js";
import { AuraApiError, AuraClient, validatePrompt } from "./services/auraClient.js";
import { buildAuraAnswerPayload, buildAuraErrorPayload } from "./discord/componentsV2.js";

const config = loadConfig();
const auraClient = new AuraClient({
  baseUrl: config.auraApiBaseUrl,
  apiKey: config.auraApiKey,
  timeoutMs: config.auraTimeoutMs,
});

const recentQuestions = new Map<string, { prompt: string; expiresAt: number }>();

function storePromptForRetry(prompt: string): string {
  const now = Date.now();
  for (const [key, entry] of recentQuestions.entries()) {
    if (entry.expiresAt <= now) {
      recentQuestions.delete(key);
    }
  }
  const id = `aura_retry_${now}_${Math.random().toString(36).slice(2, 8)}`;
  recentQuestions.set(id, {
    prompt,
    expiresAt: now + 15 * 60 * 1000,
  });
  return id;
}

async function registerSlashCommands(): Promise<void> {
  const command = new SlashCommandBuilder()
    .setName("aura")
    .setDescription("Aura API에게 질문하고 Components V2 카드로 답변을 받습니다.")
    .setIntegrationTypes(
      ApplicationIntegrationType.UserInstall,
      ApplicationIntegrationType.GuildInstall
    )
    .setContexts(
      InteractionContextType.Guild,
      InteractionContextType.BotDM,
      InteractionContextType.PrivateChannel
    )
    .addStringOption((option) =>
      option
        .setName("질문")
        .setDescription("Aura에게 물어볼 내용 (최대 2000자)")
        .setRequired(true)
    );

  const rest = new REST({ version: "10" }).setToken(config.discordToken);
  const body = [command.toJSON()];

  if (config.discordGuildId) {
    await rest.put(
      Routes.applicationGuildCommands(config.discordClientId, config.discordGuildId),
      { body }
    );
  } else {
    await rest.put(Routes.applicationCommands(config.discordClientId), { body });
  }
}

async function handleSlashCommand(interaction: ChatInputCommandInteraction): Promise<void> {
  const rawQuestion = interaction.options.getString("질문", true);

  let validatedQuestion: string;
  try {
    validatedQuestion = validatePrompt(rawQuestion);
  } catch (err) {
    if (err instanceof AuraApiError) {
      await interaction.reply(
        buildAuraErrorPayload({
          title: "입력값 오류",
          message: err.userMessage,
          errorCode: err.code,
        })
      );
      return;
    }
    throw err;
  }

  await interaction.deferReply();

  try {
    const answer = await auraClient.ask(validatedQuestion);
    const rerunId = storePromptForRetry(validatedQuestion);
    const requesterTag = interaction.user.username;

    await interaction.editReply(
      buildAuraAnswerPayload({
        question: validatedQuestion,
        answer,
        requesterTag,
        rerunCustomId: rerunId,
      })
    );
  } catch (err) {
    if (err instanceof AuraApiError) {
      console.error(`[AuraClient:${err.code}]`, err.message);
      await interaction.editReply(
        buildAuraErrorPayload({
          title: "Aura API 호출 실패",
          message: err.userMessage,
          errorCode: err.code,
        })
      );
      return;
    }

    console.error("[AuraBot:UnexpectedError]", err);
    await interaction.editReply(
      buildAuraErrorPayload({
        title: "예상치 못한 서버 오류",
        message: "요청 처리 중 알 수 없는 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
        errorCode: "INTERNAL_ERROR",
      })
    );
  }
}

async function handleRetryButton(interaction: ButtonInteraction): Promise<void> {
  const customId = interaction.customId;
  const saved = recentQuestions.get(customId);

  if (!saved || saved.expiresAt <= Date.now()) {
    recentQuestions.delete(customId);
    await interaction.reply(
      buildAuraErrorPayload({
        title: "재질문 만료",
        message: "이 버튼의 재질문 유효 시간이 만료되었습니다. `/aura` 명령어로 다시 질문해 주세요.",
        errorCode: "RETRY_EXPIRED",
      })
    );
    return;
  }

  await interaction.deferReply();

  try {
    const answer = await auraClient.ask(saved.prompt);
    const nextRerunId = storePromptForRetry(saved.prompt);
    const requesterTag = interaction.user.username;

    await interaction.editReply(
      buildAuraAnswerPayload({
        question: saved.prompt,
        answer,
        requesterTag,
        rerunCustomId: nextRerunId,
      })
    );
  } catch (err) {
    if (err instanceof AuraApiError) {
      console.error(`[AuraClient:${err.code}]`, err.message);
      await interaction.editReply(
        buildAuraErrorPayload({
          title: "Aura API 호출 실패",
          message: err.userMessage,
          errorCode: err.code,
        })
      );
      return;
    }

    console.error("[AuraBot:RetryError]", err);
    await interaction.editReply(
      buildAuraErrorPayload({
        title: "재질문 처리 오류",
        message: "재질문 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.",
        errorCode: "INTERNAL_ERROR",
      })
    );
  }
}

async function bootstrap(): Promise<void> {
  await registerSlashCommands();

  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
  });

  client.once(Events.ClientReady, (readyClient) => {
    console.log(`Discord 봇 로그인 완료: ${readyClient.user.tag}`);
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    if (interaction.isChatInputCommand() && interaction.commandName === "aura") {
      await handleSlashCommand(interaction);
      return;
    }
    if (interaction.isButton() && interaction.customId.startsWith("aura_retry_")) {
      await handleRetryButton(interaction);
    }
  });

  await client.login(config.discordToken);
}

bootstrap().catch((err) => {
  console.error("[BootstrapError]", err instanceof Error ? err.message : err);
  process.exit(1);
});
