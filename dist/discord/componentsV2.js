export const IS_COMPONENTS_V2_FLAG = 1 << 15; // 32768
export const ComponentType = {
    ActionRow: 1,
    Button: 2,
    Section: 9,
    TextDisplay: 10,
    Separator: 14,
    Container: 17,
};
export const ButtonStyle = {
    Primary: 1,
    Secondary: 2,
    Success: 3,
    Danger: 4,
    Link: 5,
};
const MAX_TOTAL_TEXT_CHARS = 3_800; // Discord Components V2 전체 텍스트 상한(4,000자) 여유 확보
function clampText(text, maxLength) {
    if (text.length <= maxLength) {
        return text;
    }
    return `${text.slice(0, Math.max(0, maxLength - 15))}\n...(길이 제한으로 일부 생략됨)`;
}
export function buildAuraAnswerPayload(params) {
    const safeQuestion = clampText(params.question, 500);
    const safeAnswer = clampText(params.answer, MAX_TOTAL_TEXT_CHARS - safeQuestion.length - 200);
    const container = {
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
export function buildAuraErrorPayload(params) {
    const container = {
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
