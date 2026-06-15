import { appConfig } from "@/config/env";
import { apiClient } from "@/services/apiClient";
import { mapKnowledgeResponseToResult } from "@/services/backendMappers";
import { mockRuntime } from "@/services/mockRuntime";
import type { BackendKnowledgeResponse } from "@/types/backend";

const recentQueriesState = ["覆冰异物处理", "鸟巢隐患判断", "绝缘子裂纹复核"];

const buildAnswer = (query: string, references: ReturnType<typeof mapKnowledgeResponseToResult>[]) => {
  if (!query.trim()) {
    return "输入设备、隐患或处置动作关键词后，系统会结合知识库结果整理出适合现场执行的摘要建议。";
  }

  if (!references.length) {
    return `暂未检索到与“${query}”直接匹配的条目，建议换一个设备、隐患类型或处置动作关键词再试。`;
  }

  const leadingReferences = references.slice(0, 3);
  return `围绕“${query}”共找到 ${references.length} 条相关资料，优先查看 ${leadingReferences
    .map((item) => `《${item.title}》`)
    .join("、")}，可先按摘要建议进行现场复核。`;
};

export const knowledgeService = {
  async search(query: string) {
    if (appConfig.MOCK_ENABLED) {
      return mockRuntime.searchKnowledge(query);
    }

    const references = (
      await apiClient.request<BackendKnowledgeResponse[]>({
        path: "/knowledge",
        query: {
          q: query.trim() || undefined,
          is_active: true,
          limit: 20,
        },
      })
    ).map((entry) => mapKnowledgeResponseToResult(entry));

    if (query.trim().length > 0) {
      const normalizedQuery = query.trim();
      const nextQueries = [normalizedQuery, ...recentQueriesState.filter((item) => item !== normalizedQuery)].slice(0, 5);
      recentQueriesState.splice(0, recentQueriesState.length, ...nextQueries);
    }

    return {
      query,
      answer: buildAnswer(query, references),
      references: references.slice(0, 4),
      recentQueries: [...recentQueriesState],
    };
  },
};
