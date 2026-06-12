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

const SUPPORTED_EXTENSIONS = [
  "txt", "md", "csv", "pdf", "doc", "docx", "ppt", "pptx", "xls", "xlsx", "epub", "xml",
];

const CONTENT_TYPE_MAP: Record<string, string> = {
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  epub: "application/epub+zip",
  xml: "application/xml",
};

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const category = (formData.get("category") as string) || "other";

    if (!file) {
      return Response.json({ error: "请选择文件" }, { status: 400 });
    }

    // Validate file extension
    const fileName = file.name;
    const ext = fileName.split(".").pop()?.toLowerCase() || "";
    if (!SUPPORTED_EXTENSIONS.includes(ext)) {
      return Response.json(
        { error: `不支持的文件格式 .${ext}，支持：${SUPPORTED_EXTENSIONS.join(", ")}` },
        { status: 400 }
      );
    }

    // Upload to object storage
    const storage = new S3Storage({
      endpointUrl: process.env.COZE_BUCKET_ENDPOINT_URL,
      accessKey: "",
      secretKey: "",
      bucketName: process.env.COZE_BUCKET_NAME,
      region: "cn-beijing",
    });

    const fileBuffer = Buffer.from(await file.arrayBuffer());
    const fileKey = await storage.uploadFile({
      fileContent: fileBuffer,
      fileName: `knowledge/${fileName}`,
      contentType: CONTENT_TYPE_MAP[ext] || "application/octet-stream",
    });

    // Generate presigned URL for parsing
    const presignedUrl = await storage.generatePresignedUrl({
      key: fileKey,
      expireTime: 3600,
    });

    // Parse file content using FetchClient
    const customHeaders = HeaderUtils.extractForwardHeaders(request.headers);
    const config = new Config();
    const fetchClient = new FetchClient(config, customHeaders);
    const fetchResponse = await fetchClient.fetch(presignedUrl);

    // Extract text content
    const textContent = fetchResponse.content
      .filter((item): item is { type: "text"; text: string } => item.type === "text" && !!item.text)
      .map((item) => item.text)
      .join("\n\n");

    if (!textContent.trim()) {
      return Response.json(
        { error: "无法从文件中提取文本内容" },
        { status: 400 }
      );
    }

    // Add to knowledge base
    const knowledgeClient = new KnowledgeClient(config, customHeaders);
    const title = fetchResponse.title || fileName.replace(/\.[^.]+$/, "");

    const docs: KnowledgeDocument[] = [
      {
        source: DataSourceType.TEXT,
        raw_data: `【${title}】\n${textContent.trim()}`,
      },
    ];

    const response = await knowledgeClient.addDocuments(docs, DATASET_NAME, {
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
        title,
        category,
        content_preview: textContent.trim().slice(0, 200),
        file_name: fileName,
        file_key: fileKey,
      });
      if (dbError) {
        console.error("Failed to register doc in DB:", dbError.message);
      }

      return Response.json({
        success: true,
        doc_id: docId,
        title,
        content_length: textContent.length,
        message: "文件上传并解析成功",
      });
    } else {
      return Response.json(
        { error: response.msg || "导入知识库失败" },
        { status: 500 }
      );
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "文件上传失败";
    return Response.json({ error: message }, { status: 500 });
  }
}
