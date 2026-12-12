export const IS_COMPONENTS_V2_FLAG = 1 << 15; // 32768

export const ComponentType = {
  ActionRow: 1,
  Button: 2,
  Section: 9,
  TextDisplay: 10,
  Separator: 14,
  Container: 17,
} as const;

export const ButtonStyle = {
  Primary: 1,
  Secondary: 2,
  Success: 3,
  Danger: 4,
  Link: 5,
} as const;

export interface ButtonComponentV2 {
  type: typeof ComponentType.Button;
  style: number;
  label: string;
  custom_id?: string;
  url?: string;
  disabled?: boolean;
}

export interface TextDisplayComponentV2 {
  type: typeof ComponentType.TextDisplay;
  content: string;
}

export interface SectionComponentV2 {
  type: typeof ComponentType.Section;
  components: TextDisplayComponentV2[];
  accessory: ButtonComponentV2;
}

export interface SeparatorComponentV2 {
  type: typeof ComponentType.Separator;
  divider?: boolean;
  spacing?: 1 | 2;
}

export interface ActionRowComponentV2 {
  type: typeof ComponentType.ActionRow;
  components: ButtonComponentV2[];
}

export interface ContainerComponentV2 {
  type: typeof ComponentType.Container;
  accent_color?: number;
  components: Array<
    SectionComponentV2 | TextDisplayComponentV2 | SeparatorComponentV2 | ActionRowComponentV2
  >;
}

export interface ComponentsV2MessagePayload {
  flags: number;
  components: ContainerComponentV2[];
}

const MAX_TOTAL_TEXT_CHARS = 3_800; // Discord Components V2 전체 텍스트 상한(4,000자) 여유 확보

function clampText(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, Math.max(0, maxLength - 15))}\n...(길이 제한으로 일부 생략됨)`;
}

export function buildAuraAnswerPayload(params: {
  question: string;
  answer: string;
  requesterTag: string;
  rerunCustomId: string;
}): ComponentsV2MessagePayload {
  const safeQuestion = clampText(params.question, 500);
  const safeAnswer = clampText(params.answer, MAX_TOTAL_TEXT_CHARS - safeQuestion.length - 200);

  const container: ContainerComponentV2 = {
    type: ComponentType.Container,
    accent_color: 0x5865f2,
    components: [
      {
        type: ComponentType.Section,
        components: [
          {
            type: ComponentType.TextDisplay,
            content: `### Aura 응답\n**질문:** ${safeQuestion}`,
          },
        ],
        accessory: {
          type: ComponentType.Button,
          style: ButtonStyle.Secondary,
          label: "다시 질문",
          custom_id: params.rerunCustomId,
        },
      },
      {
        type: ComponentType.Separator,
        divider: true,
        spacing: 1,
      },
      {
        type: ComponentType.TextDisplay,
        content: safeAnswer,
      },
      {
        type: ComponentType.Separator,
        divider: false,
        spacing: 1,
      },
      {
        type: ComponentType.TextDisplay,
        content: `-# 요청자: ${params.requesterTag} · model: aura`,
      },
    ],
  };

  return {
    flags: IS_COMPONENTS_V2_FLAG,
    components: [container],
  };
}

export function buildAuraErrorPayload(params: {
  title: string;
  message: string;
  errorCode: string;
}): ComponentsV2MessagePayload {
  const container: ContainerComponentV2 = {
    type: ComponentType.Container,
    accent_color: 0xed4245,
    components: [
      {
        type: ComponentType.TextDisplay,
        content: `### ${clampText(params.title, 100)}\n${clampText(params.message, 2_000)}`,
      },
      {
        type: ComponentType.Separator,
        divider: true,
        spacing: 1,
      },
      {
        type: ComponentType.TextDisplay,
        content: `-# 오류 코드: ${params.errorCode}`,
      },
    ],
  };

  return {
    flags: IS_COMPONENTS_V2_FLAG,
    components: [container],
  };
}