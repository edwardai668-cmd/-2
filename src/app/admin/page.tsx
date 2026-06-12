"use client";

import { useState, useCallback } from "react";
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

type TabType = "add" | "search";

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

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<KnowledgeChunk[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  // Stats
  const [totalIndexed, setTotalIndexed] = useState<number | null>(null);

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
    // Auto trigger search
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
          <button
            onClick={() => setActiveTab("add")}
            className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium transition-all ${
              activeTab === "add"
                ? "bg-emerald-500 text-white shadow-sm"
                : "text-gray-600 hover:bg-gray-50"
            }`}
          >
            添加知识
          </button>
          <button
            onClick={() => setActiveTab("search")}
            className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-medium transition-all ${
              activeTab === "search"
                ? "bg-emerald-500 text-white shadow-sm"
                : "text-gray-600 hover:bg-gray-50"
            }`}
          >
            检索知识
          </button>
        </div>

        {/* Add Tab */}
        {activeTab === "add" && (
          <div className="space-y-4">
            <Card className="border-[#E5E5E3]">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">添加新知识条目</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Category */}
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

                {/* Title */}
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

                {/* Content */}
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

                {/* Submit */}
                <Button
                  onClick={handleAdd}
                  disabled={!content.trim() || isAdding}
                  className="w-full rounded-lg bg-emerald-500 py-2.5 text-white hover:bg-emerald-600 disabled:opacity-40"
                >
                  {isAdding ? "添加中..." : "添加到知识库"}
                </Button>

                {/* Result feedback */}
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

            {/* Quick add tips */}
            <Card className="border-[#E5E5E3] bg-gray-50/50">
              <CardContent className="py-4">
                <h3 className="mb-2 text-sm font-medium text-[#1A1A1A]">
                  添加建议
                </h3>
                <ul className="space-y-1.5 text-xs text-gray-500">
                  <li>
                    每条知识尽量聚焦一个主题，避免混合多个不相关内容
                  </li>
                  <li>内容尽量详细完整，包含关键数字、流程步骤等</li>
                  <li>选择合适的分类有助于后续管理</li>
                  <li>添加后知识库需要短暂索引时间，通常几秒内可搜索到</li>
                </ul>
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

                {/* Quick search tags */}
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

            {/* Search Error */}
            {searchError && (
              <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                {searchError}
              </div>
            )}

            {/* Results */}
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

            {/* No results */}
            {searchResults.length === 0 &&
              searchQuery &&
              !isSearching &&
              !searchError && (
                <div className="py-12 text-center text-sm text-gray-400">
                  输入关键词点击搜索，查看知识库中的内容
                </div>
              )}

            {/* Initial state */}
            {!searchQuery && (
              <div className="py-12 text-center text-sm text-gray-400">
                点击上方快捷标签，或输入关键词搜索
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
