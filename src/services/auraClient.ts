export type AuraErrorCode =
  | "MISSING_API_KEY"
  | "INVALID_INPUT"
  | "AUTH_ERROR"
  | "RATE_LIMIT"
  | "HTTP_ERROR"
  | "TIMEOUT"
  | "NETWORK_ERROR"
  | "INVALID_RESPONSE";

export class AuraApiError extends Error {
  public readonly code: AuraErrorCode;
  public readonly status?: number;
  public readonly userMessage: string;

  constructor(code: AuraErrorCode, userMessage: string, technicalDetail: string, status?: number) {
    super(technicalDetail);
    this.name = "AuraApiError";
    this.code = code;
    this.status = status;
    this.userMessage = userMessage;
  }
}

export interface AuraClientOptions {
  baseUrl: string;
  apiKey: string | null;
  model?: string;
  reasoning?: boolean;
  webSearch?: boolean;
  timeoutMs: number;
}

interface AuraChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: unknown;
    };
  }>;
}

const MAX_PROMPT_LENGTH = 2_000;

export function validatePrompt(prompt: string): string {
  const trimmed = prompt.trim();
  if (!trimmed) {
    throw new AuraApiError(
      "INVALID_INPUT",
      "질문 내용을 입력해 주세요. 빈 메시지는 Aura API에 전송할 수 없습니다.",
      "Prompt is empty after trimming."
    );
  }
  if (trimmed.length > MAX_PROMPT_LENGTH) {
    throw new AuraApiError(
      "INVALID_INPUT",
      `질문은 최대 ${MAX_PROMPT_LENGTH}자까지 입력할 수 있습니다. (현재 ${trimmed.length}자)`,
      `Prompt length ${trimmed.length} exceeded ${MAX_PROMPT_LENGTH}.`
    );
  }
  return trimmed;
}

export class AuraClient {
  private readonly endpointUrl: string;
  private readonly apiKey: string | null;
  private readonly model: string;
  private readonly reasoning?: boolean;
  private readonly webSearch?: boolean;
  private readonly timeoutMs: number;

  constructor(options: AuraClientOptions) {
    this.endpointUrl = `${options.baseUrl.replace(/\/+$/, "")}/api/v1/chat/completions`;
    this.apiKey = options.apiKey;
    this.model = options.model ?? "aura";
    this.reasoning = options.reasoning;
    this.webSearch = options.webSearch;
    this.timeoutMs = options.timeoutMs;
  }

  public async ask(rawPrompt: string): Promise<string> {
    const prompt = validatePrompt(rawPrompt);

    if (!this.apiKey) {
      throw new AuraApiError(
        "MISSING_API_KEY",
        "서버 환경 변수 AURA_API_KEY가 설정되지 않아 Aura API를 호출할 수 없습니다. 관리자에게 문의하세요.",
        "AURA_API_KEY environment variable is missing."
      );
    }

    const payload: Record<string, unknown> = {
      model: this.model,
      messages: [{ role: "user", content: prompt }],
    };
    if (typeof this.reasoning === "boolean") {
      payload.reasoning = this.reasoning;
    }
    if (typeof this.webSearch === "boolean") {
      payload.web_search = this.webSearch;
    }

    let response: Response;
    try {
      response = await fetch(this.endpointUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "TimeoutError") {
        throw new AuraApiError(
          "TIMEOUT",
          `Aura API 응답 시간이 초과되었습니다(${Math.round(this.timeoutMs / 1000)}초). 잠시 후 다시 시도해 주세요.`,
          `Request timed out after ${this.timeoutMs}ms.`
        );
      }
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new AuraApiError(
          "TIMEOUT",
          "요청이 시간 초과로 중단되었습니다. 잠시 후 다시 시도해 주세요.",
          "Request was aborted."
        );
      }
      throw new AuraApiError(
        "NETWORK_ERROR",
        "Aura API 서버에 연결할 수 없습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.",
        `Network error while calling Aura API: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      if (response.status === 401 || response.status === 403) {
        throw new AuraApiError(
          "AUTH_ERROR",
          "Aura API 인증에 실패했습니다(401/403). 유효한 AURA_API_KEY가 설정되어 있는지 확인해 주세요.",
          `Aura API auth failed with HTTP ${response.status}: ${errorText.slice(0, 200)}`,
          response.status
        );
      }
      if (response.status === 429) {
        throw new AuraApiError(
          "RATE_LIMIT",
          "Aura API 요청 한도를 초과했습니다(429). 잠시 후 다시 시도해 주세요.",
          `Aura API rate limited with HTTP 429: ${errorText.slice(0, 200)}`,
          429
        );
      }
      throw new AuraApiError(
        "HTTP_ERROR",
        `Aura API에서 HTTP ${response.status} 오류를 반환했습니다.`,
        `Aura API returned HTTP ${response.status}: ${errorText.slice(0, 200)}`,
        response.status
      );
    }

    let data: AuraChatCompletionResponse;
    try {
      data = (await response.json()) as AuraChatCompletionResponse;
    } catch (err) {
      throw new AuraApiError(
        "INVALID_RESPONSE",
        "Aura API 응답 JSON을 해석하지 못했습니다.",
        `Failed to parse JSON from Aura API: ${err instanceof Error ? err.message : String(err)}`,
        response.status
      );
    }

    const content = data.choices?.[0]?.message?.content;
    if (typeof content !== "string" || content.trim().length === 0) {
      throw new AuraApiError(
        "INVALID_RESPONSE",
        "Aura API 응답에 유효한 답변 텍스트(choices[0].message.content)가 없습니다.",
        "Missing or empty choices[0].message.content in Aura API response.",
        response.status
      );
    }

    return content.trim();
  }
}