"use client";

import Link from "next/link";
import {
  useState,
  useRef,
  useEffect,
  useCallback,
  type KeyboardEvent,
} from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";

interface Message {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  knowledgeFound?: boolean;
  needHuman?: boolean;
}

const SUGGESTIONS = [
  { icon: "📦", text: "退货退款政策是什么？" },
  { icon: "🚚", text: "配送需要多长时间？" },
  { icon: "💳", text: "支持哪些支付方式？" },
  { icon: "👤", text: "转接人工客服" },
];

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [transferredToHuman, setTransferredToHuman] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) {
      const viewport = scrollRef.current.querySelector(
        "[data-radix-scroll-area-viewport]"
      );
      if (viewport) {
        viewport.scrollTop = viewport.scrollHeight;
      }
    }
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  const sendMessage = useCallback(
    async (content: string) => {
      if (!content.trim() || isLoading) return;

      const userMessage: Message = {
        id: generateId(),
        role: "user",
        content: content.trim(),
      };

      const assistantId = generateId();
      setMessages((prev) => [...prev, userMessage]);
      setInput("");
      setIsLoading(true);

      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }

      const history = [...messages, userMessage]
        .filter((m) => m.role !== "system")
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      abortRef.current = new AbortController();

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: history }),
          signal: abortRef.current.signal,
        });

        if (!response.ok) {
          throw new Error("请求失败");
        }

        const reader = response.body?.getReader();
        if (!reader) throw new Error("无法读取响应流");

        const decoder = new TextDecoder();
        let accumulated = "";
        let knowledgeFound = false;
        let needHuman = false;

        setMessages((prev) => [
          ...prev,
          { id: assistantId, role: "assistant", content: "" },
        ]);

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value, { stream: true });
          const lines = chunk.split("\n");

          for (const line of lines) {
            if (line.startsWith("data: ")) {
              const data = line.slice(6);
              if (data === "[DONE]") break;

              try {
                const parsed = JSON.parse(data);

                // Handle metadata
                if (parsed.meta) {
                  knowledgeFound = parsed.meta.knowledgeFound;
                  needHuman = parsed.meta.needHuman;
                }

                // Handle content chunks
                if (parsed.content) {
                  // Remove NEED_HUMAN marker from visible content
                  accumulated += parsed.content;
                  const displayContent = accumulated.replace(
                    /\[NEED_HUMAN\]/g,
                    ""
                  );
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantId
                        ? {
                            ...m,
                            content: displayContent,
                            knowledgeFound,
                            needHuman,
                          }
                        : m
                    )
                  );
                }

                // Handle AI-determined human transfer
                if (parsed.needHuman) {
                  needHuman = true;
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantId ? { ...m, needHuman: true } : m
                    )
                  );
                }

                if (parsed.error) {
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === assistantId
                        ? { ...m, content: `抱歉，出了点问题：${parsed.error}` }
                        : m
                    )
                  );
                }
              } catch {
                // Skip invalid JSON lines
              }
            }
          }
        }
      } catch (error: unknown) {
        if (error instanceof Error && error.name === "AbortError") return;
        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            role: "assistant",
            content: "抱歉，网络连接出现问题，请稍后再试。",
          },
        ]);
      } finally {
        setIsLoading(false);
        abortRef.current = null;
      }
    },
    [messages, isLoading]
  );

  const handleTransferToHuman = useCallback(() => {
    setTransferredToHuman(true);
    const systemMsg: Message = {
      id: generateId(),
      role: "system",
      content:
        "已为您转接人工客服，请稍候。客服热线：400-888-9999（工作日 9:00-21:00），您也可以关注公众号「XX官方」点击菜单栏联系在线客服。",
    };
    setMessages((prev) => [...prev, systemMsg]);
  }, []);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const handleTextareaChange = (value: string) => {
    setInput(value);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height =
        Math.min(textareaRef.current.scrollHeight, 150) + "px";
    }
  };

  if (!mounted) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#FAFAF8]">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
      </div>
    );
  }

  const isEmpty = messages.length === 0;

  return (
    <div className="flex h-dvh flex-col bg-[#FAFAF8]">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-[#E5E5E3] bg-white/80 px-4 py-3 backdrop-blur-sm sm:px-6">
        <div className="flex items-center gap-3">
          <div className="relative">
            <Avatar className="h-10 w-10 bg-emerald-500">
              <AvatarFallback className="bg-emerald-500 text-white font-semibold text-sm">
                AI
              </AvatarFallback>
            </Avatar>
            <span
              className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white ${
                transferredToHuman ? "bg-amber-400" : "bg-emerald-400"
              }`}
            />
          </div>
          <div>
            <h1 className="text-base font-semibold text-[#1A1A1A]">
              {transferredToHuman ? "人工客服" : "AI 智能客服"}
            </h1>
            <p
              className={`text-xs ${
                transferredToHuman
                  ? "text-amber-600"
                  : "text-emerald-600"
              }`}
            >
              {transferredToHuman
                ? "转接中 · 请稍候"
                : "在线 · 随时为您服务"}
            </p>
          </div>
        </div>

        {/* Transfer to human button in header */}
        <div className="flex items-center gap-2">
          {!transferredToHuman && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleTransferToHuman}
              className="gap-1.5 rounded-lg border-[#E5E5E3] text-xs text-gray-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700"
            >
              <svg
                className="h-3.5 w-3.5"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={1.5}
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z"
                />
              </svg>
              转人工
            </Button>
          )}
          <Link
            href="/admin"
            className="flex items-center gap-1.5 rounded-lg border border-[#E5E5E3] px-2.5 py-1.5 text-xs text-gray-600 transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
          >
            <svg
              className="h-3.5 w-3.5"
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
            知识库
          </Link>
        </div>
      </header>

      {/* Messages Area */}
      <ScrollArea ref={scrollRef} className="flex-1 px-4 py-6 sm:px-6">
        {isEmpty ? (
          <div className="flex h-full flex-col items-center justify-center gap-6 py-12">
            {/* Welcome */}
            <div className="flex flex-col items-center gap-3">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50">
                <svg
                  className="h-8 w-8 text-emerald-500"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.5}
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z"
                  />
                </svg>
              </div>
              <h2 className="text-lg font-semibold text-[#1A1A1A]">
                您好，有什么可以帮您？
              </h2>
              <p className="text-sm text-gray-500">
                我是AI智能客服，基于知识库为您提供准确解答
              </p>
            </div>

            {/* Suggestions */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 w-full max-w-lg">
              {SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion.text}
                  onClick={() => sendMessage(suggestion.text)}
                  className="flex items-center gap-2.5 rounded-xl border border-[#E5E5E3] bg-white px-4 py-3 text-left text-sm text-[#1A1A1A] transition-all hover:border-emerald-300 hover:bg-emerald-50 hover:shadow-sm active:scale-[0.98]"
                >
                  <span className="text-base">{suggestion.icon}</span>
                  <span>{suggestion.text}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-5">
            {messages.map((message) => (
              <div key={message.id}>
                {/* System message - transfer notification */}
                {message.role === "system" ? (
                  <div className="mx-auto max-w-md rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-center text-sm text-amber-800">
                    <div className="flex items-center justify-center gap-2 mb-1">
                      <svg
                        className="h-4 w-4 text-amber-500"
                        fill="none"
                        viewBox="0 0 24 24"
                        strokeWidth={1.5}
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 0 1 1.037-.443 48.282 48.282 0 0 0 5.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z"
                        />
                      </svg>
                      <span className="font-medium">转接通知</span>
                    </div>
                    <p>{message.content}</p>
                  </div>
                ) : (
                  <div
                    className={`flex gap-3 ${
                      message.role === "user"
                        ? "flex-row-reverse"
                        : "flex-row"
                    }`}
                  >
                    {/* Avatar */}
                    {message.role === "assistant" ? (
                      <Avatar className="mt-1 h-8 w-8 shrink-0 bg-emerald-500">
                        <AvatarFallback className="bg-emerald-500 text-white text-xs font-semibold">
                          AI
                        </AvatarFallback>
                      </Avatar>
                    ) : (
                      <Avatar className="mt-1 h-8 w-8 shrink-0 bg-[#1A1A1A]">
                        <AvatarFallback className="bg-[#1A1A1A] text-white text-xs font-semibold">
                          我
                        </AvatarFallback>
                      </Avatar>
                    )}

                    {/* Bubble */}
                    <div className="max-w-[75%]">
                      <div
                        className={`rounded-2xl px-4 py-3 text-[15px] leading-[1.7] ${
                          message.role === "user"
                            ? "bg-[#1A1A1A] text-white"
                            : "bg-[#F0FDF4] text-[#1A1A1A]"
                        }`}
                      >
                        {message.content || (
                          <span className="inline-flex items-center gap-1">
                            <span className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:0ms]" />
                            <span className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:150ms]" />
                            <span className="inline-block h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:300ms]" />
                          </span>
                        )}
                      </div>

                      {/* Knowledge source tag */}
                      {message.role === "assistant" &&
                        message.content &&
                        message.knowledgeFound && (
                          <div className="mt-1.5 flex items-center gap-1 pl-1">
                            <svg
                              className="h-3 w-3 text-emerald-500"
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
                            <span className="text-[11px] text-emerald-600/70">
                              基于知识库检索
                            </span>
                          </div>
                        )}

                      {/* Transfer to human suggestion */}
                      {message.role === "assistant" &&
                        message.needHuman &&
                        message.content &&
                        !transferredToHuman && (
                          <div className="mt-2 pl-1">
                            <Button
                              size="sm"
                              onClick={handleTransferToHuman}
                              className="gap-1.5 rounded-lg bg-amber-500 px-3 text-xs text-white hover:bg-amber-600"
                            >
                              <svg
                                className="h-3.5 w-3.5"
                                fill="none"
                                viewBox="0 0 24 24"
                                strokeWidth={1.5}
                                stroke="currentColor"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z"
                                />
                              </svg>
                              转接人工客服
                            </Button>
                          </div>
                        )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </ScrollArea>

      {/* Input Area */}
      <div className="border-t border-[#E5E5E3] bg-white/80 px-4 py-3 backdrop-blur-sm sm:px-6">
        <div className="mx-auto flex max-w-3xl items-end gap-3">
          <div className="relative flex-1">
            <Textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => handleTextareaChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                transferredToHuman
                  ? "等待人工客服接入..."
                  : "输入您的问题..."
              }
              className="min-h-[44px] max-h-[150px] resize-none rounded-xl border-[#E5E5E3] bg-white py-3 pr-4 pl-4 text-[15px] leading-[1.5] placeholder:text-gray-400 focus:border-emerald-400 focus:ring-emerald-400/20"
              rows={1}
              disabled={isLoading || transferredToHuman}
            />
          </div>
          <Button
            onClick={() => sendMessage(input)}
            disabled={!input.trim() || isLoading || transferredToHuman}
            className="h-[44px] shrink-0 rounded-xl bg-emerald-500 px-5 text-white hover:bg-emerald-600 disabled:opacity-40 disabled:hover:bg-emerald-500 transition-all active:scale-95"
          >
            {isLoading ? (
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              <svg
                className="h-5 w-5"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth={2}
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6 12 3.269 3.125A59.769 59.769 0 0 1 21.485 12 59.768 59.768 0 0 1 3.27 20.875L5.999 12Zm0 0h7.5"
                />
              </svg>
            )}
          </Button>
        </div>
        <p className="mx-auto mt-2 max-w-3xl text-center text-xs text-gray-400">
          回复基于知识库检索 + AI 生成，重要事项请以官方信息为准
        </p>
      </div>
    </div>
  );
}
