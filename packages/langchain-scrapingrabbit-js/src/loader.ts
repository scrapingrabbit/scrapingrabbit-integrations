import { Document } from "@langchain/core/documents";
import { BaseDocumentLoader } from "@langchain/core/document_loaders/base";

import { ScrapingRabbitClient, findEndpoint, type ScrapingRabbitClientOptions } from "./client.js";

export interface ScrapingRabbitLoaderOptions extends ScrapingRabbitClientOptions {
  /** Endpoint name or path, e.g. "youtube_transcript". */
  endpoint: string;
  /** Query parameters for the endpoint, e.g. { url: "https://youtu.be/..." }. */
  params: Record<string, string>;
  client?: ScrapingRabbitClient;
}

interface TranscriptLine {
  text?: unknown;
}

/** Plain text for transcript endpoints (the joined lines), JSON for everything else. */
function pageContentOf(data: unknown): string {
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (typeof record.text === "string" && record.text) return record.text;
    if (Array.isArray(record.transcript)) {
      return (record.transcript as TranscriptLine[])
        .map((line) => (typeof line?.text === "string" ? line.text : ""))
        .filter(Boolean)
        .join(" ");
    }
  }
  return typeof data === "string" ? data : JSON.stringify(data);
}

/** Top-level scalar fields (videoId, language, author...) become metadata; arrays and objects stay in the content. */
function metadataOf(data: unknown): Record<string, string | number | boolean> {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  return Object.fromEntries(Object.entries(data as Record<string, unknown>).filter(([, v]) => ["string", "number", "boolean"].includes(typeof v) && v !== "")) as Record<string, string | number | boolean>;
}

/**
 * Loads one ScrapingRabbit result as a Document. Best with the transcript endpoints (youtube_transcript,
 * tiktok_transcript, x_video_transcript), where the content is the spoken text; any other endpoint gives its JSON.
 */
export class ScrapingRabbitLoader extends BaseDocumentLoader {
  private readonly endpointName: string;
  private readonly params: Record<string, string>;
  private readonly client: ScrapingRabbitClient;

  constructor(options: ScrapingRabbitLoaderOptions) {
    super();
    this.endpointName = findEndpoint(options.endpoint).name;
    this.params = options.params;
    this.client = options.client ?? new ScrapingRabbitClient(options);
  }

  async load(): Promise<Document[]> {
    const data = await this.client.call(this.endpointName, this.params);
    const source = Object.values(this.params)[0] ?? "";
    return [new Document({ pageContent: pageContentOf(data), metadata: { ...metadataOf(data), source, endpoint: this.endpointName } })];
  }
}
