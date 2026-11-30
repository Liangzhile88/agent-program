declare namespace NodeJS {
  interface ProcessEnv {
    readonly DATA_DIR?: string;
    readonly HTTP_USER_AGENT?: string;
    readonly HTTP_TIMEOUT_MS?: string;
    readonly SNAPSHOT_CONCURRENCY?: string;
    readonly LLM_API_KEY?: string;
    readonly LLM_BASE_URL?: string;
    readonly LLM_MODEL?: string;
    readonly LLM_TIMEOUT_MS?: string;
    readonly DOUBAO_API_KEY?: string;
    readonly DOUBAO_BASE_URL?: string;
    readonly DOUBAO_MODEL?: string;
    readonly DOUBAO_TIMEOUT_MS?: string;
    readonly CHAT_PROVIDER?: "deepseek" | "seed";
    readonly CHAT_SYSTEM_PROMPT?: string;
    readonly DEEPSEEK_API_KEY?: string;
    readonly DEEPSEEK_BASE_URL?: string;
    readonly DEEPSEEK_MODEL?: string;
    readonly DEEPSEEK_TIMEOUT_MS?: string;
    readonly DEEPSEEK_SEARCH_API_KEY?: string;
    readonly DEEPSEEK_SEARCH_BASE_URL?: string;
    readonly DEEPSEEK_SEARCH_TIMEOUT_MS?: string;
    readonly SERPER_API_KEY?: string;
    readonly SERPER_BASE_URL?: string;
    readonly SERPER_TIMEOUT_MS?: string;
    readonly SERPER_GL?: string;
    readonly SERPER_HL?: string;
    readonly TAVILY_API_KEY?: string;
    readonly TAVILY_BASE_URL?: string;
    readonly TAVILY_TIMEOUT_MS?: string;
    readonly TAVILY_SEARCH_DEPTH?: string;
    readonly TAVILY_EXTRACT_DEPTH?: string;
    readonly TAVILY_FETCH_TIMEOUT_MS?: string;
    readonly GITHUB_TOKEN?: string;
    readonly WEB_SEARCH_ENABLED?: string;
    readonly WEB_SEARCH_ALLOWED_DOMAINS?: string;
    readonly WEB_SEARCH_BLOCKED_DOMAINS?: string;
    readonly WEB_FETCH_ENABLED?: string;
    readonly DEEPSEEK_FETCH_API_KEY?: string;
    readonly DEEPSEEK_FETCH_BASE_URL?: string;
    readonly DEEPSEEK_FETCH_TIMEOUT_MS?: string;
  }
}
