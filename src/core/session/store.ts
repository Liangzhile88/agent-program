import type { LlmMessage } from "../llm/types.js";
import type { ResearchScope } from "../scope/index.js";
import type {
  ResearchSession,
  ResearchSessionStatus,
} from "./types.js";

export class InMemorySessionStore {
  readonly #sessions = new Map<string, ResearchSession>();

  create(id: string, scope: ResearchScope): ResearchSession {
    if (this.#sessions.has(id)) {
      throw new Error(`Session 已存在：${id}`);
    }

    const now = new Date().toISOString();
    const session: ResearchSession = {
      id,
      scope,
      messages: [],
      status: "idle",
      createdAt: now,
      updatedAt: now,
    };
    this.#sessions.set(id, session);
    return session;
  }

  get(id: string): ResearchSession {
    const session = this.#sessions.get(id);

    if (session === undefined) {
      throw new Error(`未知 Session：${id}`);
    }

    return session;
  }

  append(id: string, message: LlmMessage): ResearchSession {
    const current = this.get(id);
    const updated: ResearchSession = {
      ...current,
      messages: [...current.messages, message],
      updatedAt: new Date().toISOString(),
    };
    this.#sessions.set(id, updated);
    return updated;
  }

  setStatus(
    id: string,
    status: ResearchSessionStatus,
  ): ResearchSession {
    const current = this.get(id);
    const updated: ResearchSession = {
      ...current,
      status,
      updatedAt: new Date().toISOString(),
    };
    this.#sessions.set(id, updated);
    return updated;
  }
}
