import "dotenv/config";

export interface AppConfig {
  discordToken: string;
  discordClientId: string;
  discordGuildId?: string;
  auraApiBaseUrl: string;
  auraApiKey: string | null;
  auraModel: string;
  auraReasoning?: boolean;
  auraWebSearch?: boolean;
  auraTimeoutMs: number;
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`필수 환경 변수 [${name}]가 설정되지 않았습니다.`);
  }
  return value;
}

function parseTimeoutMs(raw: string | undefined): number {
  if (!raw || raw.trim() === "") {
    return 20_000;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1_000 || parsed > 120_000) {
    throw new Error("AURA_API_TIMEOUT_MS는 1000 이상 120000 이하의 숫자여야 합니다.");
  }
  return Math.floor(parsed);
}

function parseOptionalBoolean(raw: string | undefined): boolean | undefined {
  if (!raw || raw.trim() === "") {
    return undefined;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true" || normalized === "1") {
    return true;
  }
  if (normalized === "false" || normalized === "0") {
    return false;
  }
  return undefined;
}

export function loadConfig(): AppConfig {
  const rawAuraKey = process.env.AURA_API_KEY?.trim() ?? "";
  const rawModel = process.env.AURA_MODEL?.trim();

  return {
    discordToken: requireEnv("DISCORD_TOKEN"),
    discordClientId: requireEnv("DISCORD_CLIENT_ID"),
    discordGuildId: process.env.DISCORD_GUILD_ID?.trim() || undefined,
    auraApiBaseUrl: (process.env.AURA_API_BASE_URL?.trim() || "https://aura.koharu.live").replace(
      /\/+$/,
      ""
    ),
    auraApiKey: rawAuraKey.length > 0 ? rawAuraKey : null,
    auraModel: rawModel && rawModel.length > 0 ? rawModel : "aura",
    auraReasoning: parseOptionalBoolean(process.env.AURA_REASONING),
    auraWebSearch: parseOptionalBoolean(process.env.AURA_WEB_SEARCH),
    auraTimeoutMs: parseTimeoutMs(process.env.AURA_API_TIMEOUT_MS),
  };
}