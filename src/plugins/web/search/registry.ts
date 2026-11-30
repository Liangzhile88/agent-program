import { WebSearchConfigurationError } from "../shared/errors.js";
import type { SearchProvider } from "./types.js";

export class SearchProviderRegistry {
  readonly #providers = new Map<string, SearchProvider>();
  #defaultProviderId: string | undefined;

  constructor(
    providers: readonly SearchProvider[] = [],
    defaultProviderId?: string,
  ) {
    for (const provider of providers) {
      this.register(provider);
    }

    if (defaultProviderId !== undefined) {
      this.#defaultProviderId = defaultProviderId;
    }
  }

  register(provider: SearchProvider): void {
    if (this.#providers.has(provider.id)) {
      throw new WebSearchConfigurationError(
        `Search Provider 已注册：${provider.id}`,
      );
    }

    this.#providers.set(provider.id, provider);
    this.#defaultProviderId ??= provider.id;
  }

  get(id: string): SearchProvider {
    const provider = this.#providers.get(id);

    if (provider === undefined) {
      throw new WebSearchConfigurationError(`未知 Search Provider：${id}`);
    }

    return provider;
  }

  getDefault(): SearchProvider {
    if (this.#defaultProviderId === undefined) {
      throw new WebSearchConfigurationError("没有可用的 Search Provider。");
    }

    return this.get(this.#defaultProviderId);
  }

  list(): SearchProvider[] {
    return [...this.#providers.values()];
  }
}
