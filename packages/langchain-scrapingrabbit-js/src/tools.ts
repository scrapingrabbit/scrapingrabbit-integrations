import { StructuredTool } from "@langchain/core/tools";
import { z } from "zod";

import { ScrapingRabbitClient, ScrapingRabbitError, findEndpoint, type ScrapingRabbitClientOptions } from "./client.js";
import { ENDPOINTS, type Endpoint } from "./endpoints.generated.js";

/** Long answers (a full transcript) are cut here so one call cannot flood the model's context. */
export const MAX_TOOL_OUTPUT_CHARS = 60_000;

function schemaFor(endpoint: Endpoint) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const param of endpoint.params) {
    let field = z.string().min(1).describe(param.description);
    if (param.maxLength) field = field.max(param.maxLength);
    shape[param.name] = param.required ? field : field.optional();
  }
  return z.object(shape);
}

export interface ScrapingRabbitToolOptions extends ScrapingRabbitClientOptions {
  /** Endpoint name ("youtube_transcript") or path ("/youtube/transcript"). */
  endpoint: string;
  /** Share one client across tools. */
  client?: ScrapingRabbitClient;
}

/**
 * One ScrapingRabbit endpoint as a LangChain tool. API refusals (no credits, not found) come back as text the model can
 * read rather than thrown, so an agent can recover; failed calls are not charged.
 */
export class ScrapingRabbitTool extends StructuredTool {
  static lc_name() {
    return "ScrapingRabbitTool";
  }

  name: string;
  description: string;
  schema;
  readonly endpoint: Endpoint;
  private readonly client: ScrapingRabbitClient;

  constructor(options: ScrapingRabbitToolOptions) {
    super();
    this.endpoint = findEndpoint(options.endpoint);
    this.name = `scrapingrabbit_${this.endpoint.name}`;
    this.description = `${this.endpoint.title}. ${this.endpoint.description}`;
    this.schema = schemaFor(this.endpoint);
    this.client = options.client ?? new ScrapingRabbitClient(options);
  }

  protected async _call(input: Record<string, unknown>): Promise<string> {
    try {
      const data = await this.client.call(this.endpoint.name, input);
      const text = JSON.stringify(data);
      return text.length > MAX_TOOL_OUTPUT_CHARS ? `${text.slice(0, MAX_TOOL_OUTPUT_CHARS)}\n[cut at ${MAX_TOOL_OUTPUT_CHARS} characters]` : text;
    } catch (error) {
      if (error instanceof ScrapingRabbitError) return `Error: ${error.message} (failed calls are not charged)`;
      throw error;
    }
  }
}

export interface GetToolsOptions extends ScrapingRabbitClientOptions {
  /** Only these endpoints (names or paths). Default: all. */
  include?: string[];
  /** Only endpoints in these groups, e.g. ["YouTube", "SEO"]. */
  groups?: string[];
}

/** Every API endpoint (or a filtered set) as tools, sharing one client. The account balance endpoint is left out. */
export function getScrapingRabbitTools(options: GetToolsOptions = {}): ScrapingRabbitTool[] {
  const client = new ScrapingRabbitClient(options);
  const include = options.include?.map((name) => findEndpoint(name).name);
  return ENDPOINTS.filter((e) => e.path !== "/account/credits")
    .filter((e) => !include || include.includes(e.name))
    .filter((e) => !options.groups || options.groups.includes(e.group))
    .map((e) => new ScrapingRabbitTool({ endpoint: e.name, client }));
}
