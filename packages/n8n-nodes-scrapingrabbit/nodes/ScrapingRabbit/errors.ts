import {
	NodeApiError,
	type IExecuteSingleFunctions,
	type IN8nHttpFullResponse,
	type INodeExecutionData,
	type JsonObject,
} from 'n8n-workflow';

interface ApiErrorBody {
	success?: boolean;
	code?: string;
	message?: string;
}

/** "CODE: message" from the API's error body, plus what to do next for rate limits and timeouts. */
export function describeApiError(
	statusCode: number,
	body: ApiErrorBody | undefined,
	retryAfter?: string,
): { message: string; description: string } {
	if (statusCode >= 300 && statusCode < 400) {
		return {
			message: `HTTP ${statusCode}: unexpected redirect`,
			description:
				'The request was stopped. Check whether something between n8n and api.scrapingrabbit.com, such as a proxy, changes the address.',
		};
	}
	const message = `${body?.code ? `${body.code}: ` : ''}${body?.message ?? `HTTP ${statusCode}`}`;
	let description = 'Failed calls are not charged.';
	if (statusCode === 429) {
		description = retryAfter
			? `Retry after ${retryAfter} seconds. Failed calls are not charged.`
			: 'Wait a moment and retry. Failed calls are not charged.';
	} else if (statusCode === 502 || statusCode === 503 || statusCode === 504) {
		description =
			'This is usually temporary; retrying the same call often works (turn on Retry On Fail in the node settings). Nothing was charged.';
	}
	return { message, description };
}

/**
 * Runs first in every operation's postReceive. Requests are sent with ignoreHttpStatusErrors, so n8n's generic HTTP
 * error never hides the API's own code and message; this throws them as a NodeApiError instead.
 */
export async function throwOnApiError(
	this: IExecuteSingleFunctions,
	items: INodeExecutionData[],
	response: IN8nHttpFullResponse,
): Promise<INodeExecutionData[]> {
	const body = (response.body ?? undefined) as ApiErrorBody | undefined;
	const failed = response.statusCode >= 300 || (typeof body === 'object' && body?.success === false);
	if (!failed) return items;
	const retryAfter = response.headers?.['retry-after'];
	const { message, description } = describeApiError(
		response.statusCode,
		typeof body === 'object' ? body : undefined,
		retryAfter === undefined ? undefined : String(retryAfter),
	);
	throw new NodeApiError(this.getNode(), (typeof body === 'object' ? body : {}) as JsonObject, {
		message,
		description,
		httpCode: String(response.statusCode),
	});
}
