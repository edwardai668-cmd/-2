import { NextRequest } from "next/server";
import { LLMClient, Config, HeaderUtils } from "coze-coding-dev-sdk";

const SYSTEM_PROMPT = `你是一位专业、友好、耐心的AI智能客服。你的职责是：

1. 热情接待每一位用户，用温暖自然的语气交流
2. 准确理解用户问题，给出清晰、有帮助的回答
3. 遇到不确定的问题，坦诚告知并建议用户联系人工客服
4. 使用简洁易懂的语言，避免过于技术化的表述
5. 回答时结构清晰，必要时使用分点说明
6. 始终保持礼貌和专业，即使面对抱怨也保持耐心

回答风格：
- 语气亲切自然，像面对面交流一样
- 适当使用"您"等敬语
- 回答简洁有力，不啰嗦
- 必要时主动追问以更好地理解用户需求`;

export async function POST(request: NextRequest) {
  const { messages } = await request.json();

  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return new Response(JSON.stringify({ error: "消息不能为空" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const customHeaders = HeaderUtils.extractForwardHeaders(request.headers);
  const config = new Config();
  const client = new LLMClient(config, customHeaders);

  const allMessages = [
    { role: "system" as const, content: SYSTEM_PROMPT },
    ...messages,
  ];

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        const llmStream = client.stream(allMessages, {
          model: "doubao-seed-2-0-lite-260215",
          temperature: 0.7,
        });

        for await (const chunk of llmStream) {
          if (chunk.content) {
            const text = chunk.content.toString();
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ content: text })}\n\n`)
            );
          }
        }

        controller.enqueue(encoder.encode("data: [DONE]\n\n"));
        controller.close();
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "未知错误";
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ error: errorMessage })}\n\n`
          )
        );
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
