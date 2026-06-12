"use client";

import { useState, useCallback, useRef } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface KnowledgeChunk {
  content: string;
  score: number;
  doc_id: string;
  chunk_id: string;
}

interface DocRecord {
  id: number;
  doc_id: string;
  title: string;
  category: string;
  content_preview: string;
  source_type: string;
  file_name: string | null;
  created_at: string;
}

type TabType = "add" | "upload" | "search" | "manage";

const CATEGORIES = [
  "退货退款",
  "配送物流",
  "产品质保",
  "支付方式",
  "会员权益",
  "联系方式",
  "订单管理",
  "账号安全",
  "优惠活动",
  "发票开具",
  "其他",
];

const ACCEPTED_EXTENSIONS = [
  ".pdf",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".xls",
  ".xlsx",
  ".csv",
  ".txt",
  ".md",
  ".epub",
  ".mobi",
  ".xml",
];

export default function AdminPage() {
  const [activeTab, setActiveTab] = useState<TabType>("add");

  // Add form state
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [addResult, setAddResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  // Upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadCategory, setUploadCategory] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");
  const [uploadResult, setUploadResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<KnowledgeChunk[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [totalIndexed, setTotalIndexed] = useState<number | null>(null);

  // Manage state
  const [documents, setDocuments] = useState<DocRecord[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);

  const handleAdd = useCallback(async () => {
    if (!content.trim()) return;

    setIsAdding(true);
    setAddResult(null);

    try {
      const fullContent = category
        ? `[分类: ${category}] ${content.trim()}`
        : content.trim();

      const response = await fetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || category || undefined,
          content: fullContent,
        }),
      });

      const data = await response.json();

      if (data.success) {
        setAddResult({ success: true, message: "添加成功！" });
        setTitle("");
        setContent("");
        setCategory("");
      } else {
        setAddResult({
          success: false,
          message: data.error || "添加失败",
        });
      }
    } catch {
      setAddResult({ success: false, message: "网络错误" });
    } finally {
      setIsAdding(false);
    }
  }, [title, content, category]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = "." + file.name.split(".").pop()?.toLowerCase();
    if (!ACCEPTED_EXTENSIONS.includes(ext)) {
      setUploadResult({
        success: false,
        message: `不支持的文件格式 ${ext}，支持：${ACCEPTED_EXTENSIONS.join(", ")}`,
      });
      return;
    }

    setSelectedFile(file);
    setUploadResult(null);
  };

  const handleUpload = useCallback(async () => {
    if (!selectedFile) return;

    setIsUploading(true);
    setUploadProgress("准备上传...");
    setUploadResult(null);

    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      if (uploadCategory) {
        formData.append("category", uploadCategory);
      }
      formData.append("title", selectedFile.name.replace(/\.[^/.]+$/, ""));

      setUploadProgress("上传文件中...");

      const response = await fetch("/api/knowledge/upload", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (data.success) {
        setUploadProgress("解析完成并入库");
        setUploadResult({
          success: true,
          message: `文件 "${selectedFile.name}" 上传并解析成功，已添加 ${data.chunkCount || ""}条知识`,
        });
        setSelectedFile(null);
        setUploadCategory("");
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      } else {
        setUploadProgress("");
        setUploadResult({
          success: false,
          message: data.error || "上传失败",
        });
      }
    } catch {
      setUploadProgress("");
      setUploadResult({ success: false, message: "网络错误" });
    } finally {
      setIsUploading(false);
    }
  }, [selectedFile, uploadCategory]);

  const handleSearch = useCallback(async () => {
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    setSearchError("");
    setSearchResults([]);

    try {
      const response = await fetch(
        `/api/knowledge?q=${encodeURIComponent(searchQuery.trim())}&topK=20`
      );
      const data = await response.json();

      if (data.success) {
        setSearchResults(data.chunks);
        setTotalIndexed(data.chunks.length);
      } else {
        setSearchError(data.error || "搜索失败");
      }
    } catch {
      setSearchError("网络错误");
    } finally {
      setIsSearching(false);
    }
  }, [searchQuery]);

  const handleQuickSearch = (query: string) => {
    setSearchQuery(query);
    setTimeout(() => {
      const doSearch = async () => {
        setIsSearching(true);
        setSearchError("");
        setSearchResults([]);
        try {
          const response = await fetch(
            `/api/knowledge?q=${encodeURIComponent(query)}&topK=20`
          );
          const data = await response.json();
          if (data.success) {
            setSearchResults(data.chunks);
            setTotalIndexed(data.chunks.length);
          } else {
            setSearchError(data.error || "搜索失败");
          }
        } catch {
          setSearchError("网络错误");
        } finally {
          setIsSearching(false);
        }
      };
      doSearch();
    }, 0);
  };

  const loadDocuments = useCallback(async () => {
    setIsLoadingDocs(true);
    try {
      const response = await fetch("/api/knowledge?action=list");
      const data = await response.json();
      if (data.success) {
        setDocuments(data.documents);
      }
    } catch {
      // silently fail
    } finally {
      setIsLoadingDocs(false);
    }
  }, []);

  const handleDelete = useCallback(
    async (id: number) => {
      setDeletingId(id);
      try {
        const response = await fetch(`/api/knowledge?id=${id}`, {
          method: "DELETE",
        });
        const data = await response.json();
        if (data.success) {
          setDocuments((prev) => prev.filter((doc) => doc.id !== id));
          setDeleteConfirm(null);
        }
      } catch {
        // silently fail
      } finally {
        setDeletingId(null);
      }
    },
    []
  );

  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    return d.toLocaleDateString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const tabs: { key: TabType; label: string; icon: string }[] = [
    { key: "add", label: "添加知识", icon: "M12 4.5v15m7.5-7.5h-15" },
    { key: "upload", label: "文件上传", icon: "M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" },
    { key: "search", label: "检索知识", icon: "m21 21-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" },
    { key: "manage", label: "文档管理", icon: "M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25H12" },
  ];

  return (
    <div className="min-h-dvh bg-[#FAFAF8]">
      {/* Header */}
      <header className="border-b border-[#E5E5E3] bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500">
              <svg
                className="h-5 w-5 text-white"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.5}
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="m21.21 15.89-10-14.5a1 1 0 0 0-1.42 0l-10 14.5a1 1 0 0 0 .12 1.26l5.8 5.8a1 1 0 0 0 .7.3h3.18a1 1 0 0 0 .7-.3l5.8-5.8a1 1 0 0 0 .12-1.26Z"
                />
              </svg>
            </div>
            <div>
              <h1 className="text-lg font-semibold text-[#1A1A1A]">
                知识库管理
              </h1>
              <p className="text-xs text-gray-500">
                customer_service_faq 数据集
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="text-sm text-emerald-600 hover:text-emerald-700 transition-colors"
          >
            返回客服
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        {/* Tab Switcher */}
        <div className="mb-6 flex gap-1 rounded-xl bg-white p-1 border border-[#E5E5E3]">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => {
                setActiveTab(tab.key);
                if (tab.key === "manage") loadDocuments();
              }}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-all ${
                activeTab === tab.key
                  ? "bg-emerald-500 text-white shadow-sm"
                  : "text-gray-600 hover:bg-gray-50"
              }`}
            >
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.5}
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d={tab.icon}
                />
              </svg>
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Add Tab */}
        {activeTab === "add" && (
          <div className="space-y-4">
            <Card className="border-[#E5E5E3]">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">添加新知识条目</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-[#1A1A1A]">
                    分类
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        onClick={() =>
                          setCategory(category === cat ? "" : cat)
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs transition-all ${
                          category === cat
                            ? "border-emerald-400 bg-emerald-50 text-emerald-700"
                            : "border-[#E5E5E3] text-gray-600 hover:border-gray-300"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-[#1A1A1A]">
                    标题（可选）
                  </label>
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="如：退货退款政策"
                    className="rounded-lg border-[#E5E5E3]"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-[#1A1A1A]">
                    内容 <span className="text-red-500">*</span>
                  </label>
                  <Textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="输入知识库内容，尽量详细完整。例如：退货退款政策：自购买之日起7天内可申请无理由退货..."
                    className="min-h-[160px] rounded-lg border-[#E5E5E3] text-[15px] leading-[1.7]"
                  />
                  <p className="mt-1 text-xs text-gray-400">
                    {content.length} 字
                  </p>
                </div>

                <Button
                  onClick={handleAdd}
                  disabled={!content.trim() || isAdding}
                  className="w-full rounded-lg bg-emerald-500 py-2.5 text-white hover:bg-emerald-600 disabled:opacity-40"
                >
                  {isAdding ? "添加中..." : "添加到知识库"}
                </Button>

                {addResult && (
                  <div
                    className={`rounded-lg px-4 py-3 text-sm ${
                      addResult.success
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-red-50 text-red-700"
                    }`}
                  >
                    {addResult.message}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="border-[#E5E5E3] bg-gray-50/50">
              <CardContent className="py-4">
                <h3 className="mb-2 text-sm font-medium text-[#1A1A1A]">
                  添加建议
                </h3>
                <ul className="space-y-1.5 text-xs text-gray-500">
                  <li>每条知识尽量聚焦一个主题，避免混合多个不相关内容</li>
                  <li>内容尽量详细完整，包含关键数字、流程步骤等</li>
                  <li>选择合适的分类有助于后续管理</li>
                  <li>添加后知识库需要短暂索引时间，通常几秒内可搜索到</li>
                </ul>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Upload Tab */}
        {activeTab === "upload" && (
          <div className="space-y-4">
            <Card className="border-[#E5E5E3]">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">上传文件到知识库</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* File drop zone */}
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="cursor-pointer rounded-xl border-2 border-dashed border-[#E5E5E3] bg-gray-50/50 p-8 text-center transition-colors hover:border-emerald-400 hover:bg-emerald-50/30"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPTED_EXTENSIONS.join(",")}
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                  <svg
                    className="mx-auto mb-3 h-10 w-10 text-gray-400"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={1.2}
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
                    />
                  </svg>
                  {selectedFile ? (
                    <div>
                      <p className="text-sm font-medium text-[#1A1A1A]">
                        {selectedFile.name}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        {(selectedFile.size / 1024).toFixed(1)} KB
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-sm font-medium text-gray-600">
                        点击选择文件，或将文件拖到此处
                      </p>
                      <p className="mt-1 text-xs text-gray-400">
                        支持 PDF、Word、Excel、PPT、TXT、Markdown、EPUB 等格式
                      </p>
                    </div>
                  )}
                </div>

                {/* Category for upload */}
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-[#1A1A1A]">
                    分类（可选）
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        onClick={() =>
                          setUploadCategory(uploadCategory === cat ? "" : cat)
                        }
                        className={`rounded-lg border px-3 py-1.5 text-xs transition-all ${
                          uploadCategory === cat
                            ? "border-emerald-400 bg-emerald-50 text-emerald-700"
                            : "border-[#E5E5E3] text-gray-600 hover:border-gray-300"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Upload progress */}
                {uploadProgress && (
                  <div className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                    {uploadProgress}
                  </div>
                )}

                {/* Upload button */}
                <Button
                  onClick={handleUpload}
                  disabled={!selectedFile || isUploading}
                  className="w-full rounded-lg bg-emerald-500 py-2.5 text-white hover:bg-emerald-600 disabled:opacity-40"
                >
                  {isUploading ? "上传解析中..." : "上传并解析入库"}
                </Button>

                {uploadResult && (
                  <div
                    className={`rounded-lg px-4 py-3 text-sm ${
                      uploadResult.success
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-red-50 text-red-700"
                    }`}
                  >
                    {uploadResult.message}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="border-[#E5E5E3] bg-gray-50/50">
              <CardContent className="py-4">
                <h3 className="mb-2 text-sm font-medium text-[#1A1A1A]">
                  支持的文件格式
                </h3>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {[
                    { ext: "PDF", desc: "PDF 文档" },
                    { ext: "DOC/DOCX", desc: "Word 文档" },
                    { ext: "PPT/PPTX", desc: "PowerPoint" },
                    { ext: "XLS/XLSX/CSV", desc: "Excel 表格" },
                    { ext: "TXT/MD", desc: "文本/Markdown" },
                    { ext: "EPUB/MOBI", desc: "电子书" },
                  ].map((fmt) => (
                    <div
                      key={fmt.ext}
                      className="rounded-lg border border-[#E5E5E3] bg-white px-3 py-2"
                    >
                      <p className="text-xs font-medium text-[#1A1A1A]">
                        {fmt.ext}
                      </p>
                      <p className="text-[11px] text-gray-400">{fmt.desc}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Search Tab */}
        {activeTab === "search" && (
          <div className="space-y-4">
            <Card className="border-[#E5E5E3]">
              <CardContent className="pt-5">
                <div className="flex gap-3">
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                    placeholder="输入关键词搜索知识库..."
                    className="rounded-lg border-[#E5E5E3]"
                  />
                  <Button
                    onClick={handleSearch}
                    disabled={!searchQuery.trim() || isSearching}
                    className="shrink-0 rounded-lg bg-emerald-500 px-5 text-white hover:bg-emerald-600 disabled:opacity-40"
                  >
                    {isSearching ? "搜索中..." : "搜索"}
                  </Button>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {["退货", "配送", "质保", "支付", "会员", "人工客服", "订单"].map(
                    (tag) => (
                      <button
                        key={tag}
                        onClick={() => handleQuickSearch(tag)}
                        className="rounded-md bg-gray-100 px-2.5 py-1 text-xs text-gray-600 transition-colors hover:bg-emerald-50 hover:text-emerald-700"
                      >
                        {tag}
                      </button>
                    )
                  )}
                </div>
              </CardContent>
            </Card>

            {searchError && (
              <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                {searchError}
              </div>
            )}

            {searchResults.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-gray-500">
                    找到{" "}
                    <span className="font-medium text-[#1A1A1A]">
                      {totalIndexed}
                    </span>{" "}
                    条相关结果
                  </p>
                </div>
                {searchResults.map((chunk, index) => (
                  <Card key={chunk.chunk_id} className="border-[#E5E5E3]">
                    <CardContent className="py-4">
                      <div className="mb-2 flex items-center gap-2">
                        <Badge
                          variant="secondary"
                          className="rounded-md bg-emerald-50 text-emerald-700 text-[11px]"
                        >
                          #{index + 1}
                        </Badge>
                        <Badge
                          variant="outline"
                          className="rounded-md text-[11px]"
                        >
                          相关度 {(chunk.score * 100).toFixed(0)}%
                        </Badge>
                      </div>
                      <p className="text-sm leading-[1.7] text-[#1A1A1A] whitespace-pre-wrap">
                        {chunk.content}
                      </p>
                      <p className="mt-2 text-[11px] text-gray-400">
                        doc_id: {chunk.doc_id}
                      </p>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {searchResults.length === 0 &&
              searchQuery &&
              !isSearching &&
              !searchError && (
                <div className="py-12 text-center text-sm text-gray-400">
                  输入关键词点击搜索，查看知识库中的内容
                </div>
              )}

            {!searchQuery && (
              <div className="py-12 text-center text-sm text-gray-400">
                点击上方快捷标签，或输入关键词搜索
              </div>
            )}
          </div>
        )}

        {/* Manage Tab */}
        {activeTab === "manage" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-gray-500">
                共 <span className="font-medium text-[#1A1A1A]">{documents.length}</span> 条记录
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={loadDocuments}
                disabled={isLoadingDocs}
                className="rounded-lg border-[#E5E5E3] text-xs"
              >
                {isLoadingDocs ? "加载中..." : "刷新"}
              </Button>
            </div>

            {isLoadingDocs && documents.length === 0 && (
              <div className="py-16 text-center text-sm text-gray-400">
                加载中...
              </div>
            )}

            {!isLoadingDocs && documents.length === 0 && (
              <Card className="border-[#E5E5E3]">
                <CardContent className="py-16 text-center">
                  <svg
                    className="mx-auto mb-3 h-12 w-12 text-gray-300"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth={1}
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"
                    />
                  </svg>
                  <p className="text-sm text-gray-400">
                    暂无文档记录
                  </p>
                  <p className="mt-1 text-xs text-gray-300">
                    通过「添加知识」或「文件上传」添加内容后，这里会显示文档列表
                  </p>
                </CardContent>
              </Card>
            )}

            {documents.map((doc) => (
              <Card key={doc.id} className="border-[#E5E5E3]">
                <CardContent className="py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-medium text-[#1A1A1A] truncate">
                          {doc.title}
                        </h3>
                        <Badge
                          variant="secondary"
                          className="shrink-0 rounded-md bg-emerald-50 text-emerald-700 text-[10px]"
                        >
                          {doc.category || "未分类"}
                        </Badge>
                        {doc.source_type === "file" && (
                          <Badge
                            variant="outline"
                            className="shrink-0 rounded-md text-[10px]"
                          >
                            {doc.file_name}
                          </Badge>
                        )}
                        <Badge
                          variant="outline"
                          className="shrink-0 rounded-md text-[10px] text-gray-500"
                        >
                          {doc.source_type === "file" ? "文件导入" : "手动添加"}
                        </Badge>
                      </div>
                      <p className="text-xs text-gray-500 line-clamp-2 leading-[1.6]">
                        {doc.content_preview}
                      </p>
                      <p className="mt-1.5 text-[11px] text-gray-400">
                        {formatDate(doc.created_at)} · doc_id: {doc.doc_id}
                      </p>
                    </div>

                    {/* Delete button */}
                    <div className="shrink-0">
                      {deleteConfirm === doc.id ? (
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7 rounded-md px-3 text-xs"
                            disabled={deletingId === doc.id}
                            onClick={() => handleDelete(doc.id)}
                          >
                            {deletingId === doc.id ? "删除中..." : "确认"}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 rounded-md px-3 text-xs"
                            onClick={() => setDeleteConfirm(null)}
                          >
                            取消
                          </Button>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 rounded-md px-2 text-xs text-gray-400 hover:text-red-500"
                          onClick={() => setDeleteConfirm(doc.id)}
                        >
                          <svg
                            className="mr-1 h-3.5 w-3.5"
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth={1.5}
                            stroke="currentColor"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0"
                            />
                          </svg>
                          删除
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
