import { NextRequest } from "next/server";
import {
  KnowledgeClient,
  Config,
  KnowledgeDocument,
  DataSourceType,
  HeaderUtils,
  S3Storage,
  FetchClient,
} from "coze-coding-dev-sdk";
import { getSupabaseClient } from "@/storage/database/supabase-client";

const DATASET_NAME = "customer_service_faq";

function getKnowledgeClient(request: NextRequest) {
  const customHeaders = HeaderUtils.extractForwardHeaders(request.headers);
  const config = new Config();
  return new KnowledgeClient(config, customHeaders);
}

function getStorage() {
  return new S3Storage({
    endpointUrl: process.env.COZE_BUCKET_ENDPOINT_URL,
    accessKey: "",
    secretKey: "",
    bucketName: process.env.COZE_BUCKET_NAME,
    region: "cn-beijing",
  });
}

function getFetchClient(request: NextRequest) {
  const customHeaders = HeaderUtils.extractForwardHeaders(request.headers);
  const config = new Config();
  return new FetchClient(config, customHeaders);
}

interface KnowledgeDocRow {
  id: number;
  doc_id: string;
  title: string;
  category: string | null;
  content_preview: string | null;
  file_name: string | null;
  file_key: string | null;
  is_deleted: boolean;
  created_at: string;
}

// POST: Add text knowledge + register in Supabase
export async function POST(request: NextRequest) {
  const { content, title, category } = await request.json();

  if (!content || typeof content !== "string" || !content.trim()) {
    return Response.json({ error: "内容不能为空" }, { status: 400 });
  }

  const client = getKnowledgeClient(request);
  const fullContent = title
    ? `【${title.trim()}】\n${content.trim()}`
    : content.trim();

  try {
    const docs: KnowledgeDocument[] = [
      { source: DataSourceType.TEXT, raw_data: fullContent },
    ];

    const response = await client.addDocuments(docs, DATASET_NAME, {
      separator: "\n\n",
      max_tokens: 1000,
      remove_extra_spaces: true,
    });

    if (response.code === 0 && response.doc_ids && response.doc_ids.length > 0) {
      const docId = response.doc_ids[0];
      // Register in Supabase
      const supabase = getSupabaseClient();
      const { error: dbError } = await supabase.from("knowledge_documents").insert({
        doc_id: docId,
        title: title?.trim() || content.trim().slice(0, 50),
        category: category || "other",
        content_preview: content.trim().slice(0, 200),
      });
      if (dbError) {
        console.error("Failed to register doc in DB:", dbError.message);
      }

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
    const message = error instanceof Error ? error.message : "添加失败";
    return Response.json({ error: message }, { status: 500 });
  }
}

// GET: Search knowledge + list documents
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("action") || "search";

  if (mode === "list") {
    return listDocuments();
  }

  // Search mode
  const query = searchParams.get("q") || "";
  const topK = parseInt(searchParams.get("topK") || "20", 10);

  if (!query.trim()) {
    return Response.json({ error: "搜索关键词不能为空" }, { status: 400 });
  }

  const client = getKnowledgeClient(request);

  try {
    const response = await client.search(query, [DATASET_NAME], topK, 0.0);

    if (response.code === 0) {
      // Get deleted doc_ids from Supabase to filter
      const deletedDocIds = await getDeletedDocIds();

      const chunks = response.chunks
        .filter((chunk) => chunk.doc_id && !deletedDocIds.has(chunk.doc_id))
        .map((chunk) => ({
          content: chunk.content,
          score: chunk.score,
          doc_id: chunk.doc_id,
          chunk_id: chunk.chunk_id,
        }));

      return Response.json({ success: true, chunks });
    } else {
      return Response.json(
        { error: response.msg || "搜索失败" },
        { status: 500 }
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "搜索失败";
    return Response.json({ error: message }, { status: 500 });
  }
}

// DELETE: Soft-delete a document
export async function DELETE(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const rowId = searchParams.get("id");
  const docIdFromQuery = searchParams.get("doc_id");

  // Try to get from body first, then from query params
  let doc_id = docIdFromQuery || "";
  let dbRowId = rowId || "";

  if (!doc_id && !dbRowId) {
    // Try reading body
    try {
      const body = await request.json();
      doc_id = body.doc_id || "";
      dbRowId = body.id || "";
    } catch {
      // No body
    }
  }

  if (!doc_id && !dbRowId) {
    return Response.json({ error: "id 或 doc_id 不能为空" }, { status: 400 });
  }

  try {
    const supabase = getSupabaseClient();

    // Find the document in Supabase
    let query = supabase
      .from("knowledge_documents")
      .select("id, doc_id, file_key, is_deleted");

    if (dbRowId) {
      query = query.eq("id", parseInt(dbRowId, 10));
    } else {
      query = query.eq("doc_id", doc_id);
    }

    const { data, error: findError } = await query.maybeSingle();

    if (findError) {
      return Response.json({ error: `查询失败: ${findError.message}` }, { status: 500 });
    }

    if (!data) {
      // Document not in registry, register and soft-delete
      const effectiveDocId = doc_id || `unknown-${dbRowId}`;
      const { error: insertError } = await supabase
        .from("knowledge_documents")
        .insert({
          doc_id: effectiveDocId,
          title: "已删除文档",
          is_deleted: true,
        });
      if (insertError) {
        return Response.json({ error: `注册失败: ${insertError.message}` }, { status: 500 });
      }
      return Response.json({ success: true, message: "已标记删除" });
    }

    if (data.is_deleted) {
      return Response.json({ error: "文档已删除" }, { status: 400 });
    }

    // Soft delete in Supabase
    const { error: updateError } = await supabase
      .from("knowledge_documents")
      .update({ is_deleted: true, updated_at: new Date().toISOString() })
      .eq("id", data.id);

    if (updateError) {
      return Response.json({ error: `删除失败: ${updateError.message}` }, { status: 500 });
    }

    // Optionally delete file from storage
    if (data.file_key) {
      try {
        const storage = getStorage();
        await storage.deleteFile({ fileKey: data.file_key });
      } catch {
        // File deletion is best-effort
      }
    }

    return Response.json({ success: true, message: "已标记删除" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "删除失败";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Helper: list all non-deleted documents
async function listDocuments() {
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("knowledge_documents")
      .select("id, doc_id, title, category, content_preview, file_name, is_deleted, created_at")
      .eq("is_deleted", false)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      return Response.json({ error: `查询失败: ${error.message}` }, { status: 500 });
    }

    return Response.json({ success: true, documents: data as KnowledgeDocRow[] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "查询失败";
    return Response.json({ error: message }, { status: 500 });
  }
}

// Helper: get set of deleted doc_ids
async function getDeletedDocIds(): Promise<Set<string>> {
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("knowledge_documents")
      .select("doc_id")
      .eq("is_deleted", true);

    if (error || !data) return new Set();
    return new Set(data.map((row: { doc_id: string }) => row.doc_id));
  } catch {
    return new Set();
  }
}
