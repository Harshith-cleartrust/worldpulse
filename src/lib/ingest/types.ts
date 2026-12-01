export type Provider = "gdelt" | "rss" | "newsapi";

/** One item as returned by a provider, before classification. */
export interface RawArticle {
  url: string;
  title: string;
  description?: string;
  imageUrl?: string;
  language?: string;
  publishedAt: Date;
  sourceUpdated?: Date;
  sourceName: string;
  sourceDomain: string;
  provider: Provider;
  providerId?: string;
}

export interface LeaderRule { id: string; slug: string; countryCode: string; keywords: string[]; contextTerms?: string[] }
export interface CountryRule { code: string; aliases: string[] }
export interface CategoryRule { slug: string; keywords: string[] }

export interface ProviderResult { items: RawArticle[]; errors: { provider: Provider; source: string; message: string }[] }

/** Result of fetching one provider key once. notModified = HTTP 304 (nothing new, counts as success). */
export interface FetchOutcome { items: RawArticle[]; notModified?: boolean; etag?: string | null; lastModified?: string | null; warning?: string }
