import { WebFetchInputError } from "../shared/errors.js";
import type { FetchProvider } from "./types.js";

export class FetchProviderRegistry {
  readonly #providers = new Map<string, FetchProvider>();
  #defaultProviderId: string | undefined;

  constructor(
    providers: readonly FetchProvider[] = [],
    defaultProviderId?: string,
  ) {
    for (const provider of providers) {
      this.register(provider);
    }

    if (defaultProviderId !== undefined) {
      this.#defaultProviderId = defaultProviderId;
    }
  }

  register(provider: FetchProvider): void {
    if (this.#providers.has(provider.id)) {
      throw new WebFetchInputError(
        `Fetch Provider 已注册：${provider.id}`,
      );
    }

    this.#providers.set(provider.id, provider);
    this.#defaultProviderId ??= provider.id;
  }

  get(id: string): FetchProvider {
    const provider = this.#providers.get(id);

    if (provider === undefined) {
      throw new WebFetchInputError(`未知 Fetch Provider：${id}`);
    }

    return provider;
  }

  getDefault(): FetchProvider {
    if (this.#defaultProviderId === undefined) {
      throw new WebFetchInputError("没有可用的 Fetch Provider。");
    }

    return this.get(this.#defaultProviderId);
  }

  list(): FetchProvider[] {
    return [...this.#providers.values()];
  }
}
