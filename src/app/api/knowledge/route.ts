import { NextRequest } from "next/server";
import {
  KnowledgeClient,
  Config,
  KnowledgeDocument,
  DataSourceType,
  HeaderUtils,
} from "coze-coding-dev-sdk";

const DATASET_NAME = "customer_service_faq";

export async function POST(request: NextRequest) {
  const { content, title } = await request.json();

  if (!content || typeof content !== "string" || !content.trim()) {
    return Response.json({ error: "内容不能为空" }, { status: 400 });
  }

  const customHeaders = HeaderUtils.extractForwardHeaders(request.headers);
  const config = new Config();
  const client = new KnowledgeClient(config, customHeaders);

  // Prepend title as a header if provided
  const fullContent = title
    ? `【${title.trim()}】\n${content.trim()}`
    : content.trim();

  try {
    const docs: KnowledgeDocument[] = [
      {
        source: DataSourceType.TEXT,
        raw_data: fullContent,
      },
    ];

    const response = await client.addDocuments(docs, DATASET_NAME, {
      separator: "\n\n",
      max_tokens: 1000,
      remove_extra_spaces: true,
    });

    if (response.code === 0) {
      return Response.json({
        success: true,
        doc_ids: response.doc_ids,
        message: "添加成功",
      });
    } else {
      return Response.json(
        { error: response.msg || "添加失败" },
        { status: 500 }
      );
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "添加失败";
    return Response.json({ error: message }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q") || "";
  const topK = parseInt(searchParams.get("topK") || "20", 10);

  if (!query.trim()) {
    return Response.json({ error: "搜索关键词不能为空" }, { status: 400 });
  }

  const customHeaders = HeaderUtils.extractForwardHeaders(request.headers);
  const config = new Config();
  const client = new KnowledgeClient(config, customHeaders);

  try {
    const response = await client.search(query, [DATASET_NAME], topK, 0.0);

    if (response.code === 0) {
      return Response.json({
        success: true,
        chunks: response.chunks.map((chunk) => ({
          content: chunk.content,
          score: chunk.score,
          doc_id: chunk.doc_id,
          chunk_id: chunk.chunk_id,
        })),
      });
    } else {
      return Response.json(
        { error: response.msg || "搜索失败" },
        { status: 500 }
      );
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "搜索失败";
    return Response.json({ error: message }, { status: 500 });
  }
}
