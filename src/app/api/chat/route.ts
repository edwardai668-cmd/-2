import { NextRequest } from "next/server";
import {
  LLMClient,
  KnowledgeClient,
  Config,
  HeaderUtils,
} from "coze-coding-dev-sdk";

const DATASET_NAME = "customer_service_faq";

const SYSTEM_PROMPT = `你是一位专业、友好、耐心的AI智能客服。你的职责是：

1. 热情接待每一位用户，用温暖自然的语气交流
2. 根据提供的知识库信息准确回答用户问题
3. 如果知识库中没有相关信息，坦诚告知并建议转接人工客服
4. 使用简洁易懂的语言，避免过于技术化的表述
5. 回答时结构清晰，必要时使用分点说明
6. 始终保持礼貌和专业，即使面对抱怨也保持耐心

回答规则：
- 优先基于【知识库参考信息】回答，不要编造不确定的内容
- 如果知识库信息不足以回答问题，在回答末尾加上 [NEED_HUMAN] 标记
- 语气亲切自然，像面对面交流一样
- 适当使用"您"等敬语
- 回答简洁有力，不啰嗦
- 必要时主动追问以更好地理解用户需求`;

const NEED_HUMAN_KEYWORDS = [
  "人工客服",
  "人工",
  "转人工",
  "真人",
  "投诉",
  "举报",
  "赔偿",
  "起诉",
  "律师",
  "监管部门",
];

function shouldTransferToHuman(userMessage: string): boolean {
  const lower = userMessage.toLowerCase();
  return NEED_HUMAN_KEYWORDS.some((kw) => lower.includes(kw));
}

async function searchKnowledge(
  query: string,
  customHeaders: Record<string, string>
): Promise<string> {
  try {
    const config = new Config();
    const knowledgeClient = new KnowledgeClient(config, customHeaders);

    const searchResponse = await knowledgeClient.search(query, [DATASET_NAME], 5, 0.1);

    if (searchResponse.code === 0 && searchResponse.chunks.length > 0) {
      const contexts = searchResponse.chunks
        .map((chunk, i) => `[${i + 1}] (相关度: ${(chunk.score * 100).toFixed(0)}%) ${chunk.content}`)
        .join("\n\n");
      return contexts;
    }
    return "";
  } catch (error) {
    console.error("Knowledge search error:", error);
    return "";
  }
}

export async function POST(request: NextRequest) {
  const { messages } = await request.json();

  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return new Response(JSON.stringify({ error: "消息不能为空" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const customHeaders = HeaderUtils.extractForwardHeaders(request.headers);
  const lastUserMessage = messages.filter((m: { role: string }) => m.role === "user").pop();
  const userContent = typeof lastUserMessage?.content === "string" ? lastUserMessage.content : "";

  // Step 1: Check if user explicitly requests human agent
  const needHuman = shouldTransferToHuman(userContent);

  // Step 2: Search knowledge base for relevant context
  const knowledgeContext = await searchKnowledge(userContent, customHeaders);

  // Step 3: Build enhanced system prompt with knowledge
  let enhancedPrompt = SYSTEM_PROMPT;
  if (knowledgeContext) {
    enhancedPrompt += `\n\n【知识库参考信息】\n${knowledgeContext}\n\n请基于以上知识库信息回答用户问题。如果信息不足以完整回答，请回答已知部分并在末尾加上 [NEED_HUMAN] 标记。`;
  } else {
    enhancedPrompt += `\n\n【知识库参考信息】\n未找到与用户问题相关的知识库信息。请根据常识回答，并在末尾加上 [NEED_HUMAN] 标记建议用户转接人工客服获取更准确的帮助。`;
  }

  if (needHuman) {
    enhancedPrompt += `\n\n【重要】用户明确要求转接人工客服，请在回答中确认正在为您转接人工客服，并简要告知联系方式。在回答末尾加上 [NEED_HUMAN] 标记。`;
  }

  const config = new Config();
  const client = new LLMClient(config, customHeaders);

  const allMessages = [
    { role: "system" as const, content: enhancedPrompt },
    ...messages,
  ];

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      try {
        // Send metadata first: knowledge found or not
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({
              meta: {
                knowledgeFound: knowledgeContext.length > 0,
                needHuman: needHuman,
              },
            })}\n\n`
          )
        );

        const llmStream = client.stream(allMessages, {
          model: "doubao-seed-2-0-lite-260215",
          temperature: 0.7,
        });

        let fullContent = "";

        for await (const chunk of llmStream) {
          if (chunk.content) {
            const text = chunk.content.toString();
            fullContent += text;
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ content: text })}\n\n`)
            );
          }
        }

        // Check if AI determined need for human transfer
        const aiSuggestsHuman = fullContent.includes("[NEED_HUMAN]");
        if (aiSuggestsHuman) {
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ needHuman: true })}\n\n`
            )
          );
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
