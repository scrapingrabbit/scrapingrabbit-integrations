// Shared by the Zapier and Make generators: reads spec/public-actions.json (the task-based actions, hand-written) and
// resolves every route against the OpenAPI file (path, credits, sample answer, list field), so both apps are built from
// one list and nothing about an endpoint is hand-copied.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const snapshot = join(root, 'spec', 'openapi.json');

/** Source, in order: SCRAPINGRABBIT_SPEC (a path or URL), the repo snapshot, then the live spec. */
export async function loadSpec(from = process.env.SCRAPINGRABBIT_SPEC ?? (existsSync(snapshot) ? snapshot : 'https://scrapingrabbit.com/openapi.json')) {
	if (!/^https?:/.test(from)) return JSON.parse(readFileSync(from, 'utf8'));
	const response = await fetch(from, { signal: AbortSignal.timeout(30_000) });
	if (!response.ok) throw new Error(`Could not read ${from}: HTTP ${response.status}`);
	return response.json();
}

export function loadPublicActions() {
	return JSON.parse(readFileSync(join(root, 'spec', 'public-actions.json'), 'utf8'));
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/**
 * A case-insensitive pattern that matches a whole link whose host is one of `hosts` or a subdomain of one
 * (www., m., music. ...). It matches the full string so Make can test it with replace() as well.
 */
export function hostPattern(hosts) {
	return String.raw`^\s*(?:https?:\/\/)?(?:[^\/?#@\s]+\.)?(?:${hosts.map(escape).join('|')})(?:[\/?#:][^\s]*)?\s*$`;
}

function creditsSentence(routeBy, credits) {
	const total = routeBy === 'all' ? [credits.reduce((a, b) => a + b, 0)] : [...new Set(credits)].sort((a, b) => a - b);
	const word = (n) => `${n} ${n === 1 ? 'credit' : 'credits'}`;
	const amount = total.length === 1 ? word(total[0]) : `${total[0]} to ${word(total[total.length - 1])}`;
	const depends = total.length === 1 ? '' : routeBy === 'type' ? ', depending on the result type' : ', depending on the link';
	return `Costs ${amount} per successful call${depends}. Failed calls are not charged.`;
}

/** The first array field of an answer, e.g. `news_results` or `reviews`, for list-shaped results. */
const firstListKey = (data) => (data && typeof data === 'object' && !Array.isArray(data) ? Object.keys(data).find((k) => Array.isArray(data[k])) : undefined);

export function resolvePublicActions(spec, config = loadPublicActions()) {
	const byId = new Map(Object.entries(spec.paths).filter(([, item]) => item.get).map(([path, item]) => [item.get.operationId, { path, op: item.get }]));
	return config.actions.map((action) => {
		// The dropdown's default is written by hand, so reordering or adding routes cannot change what an existing step does.
		if (action.typeField && !action.routes.some((route) => route.value === action.typeField.default)) throw new Error(`${action.key}: typeField.default must be one of its route values`);
		const routes = action.routes.map((route) => {
			const found = byId.get(route.operationId);
			if (!found) throw new Error(`${action.key}: ${route.operationId} is not in the spec any more`);
			const { path, op } = found;
			const params = (op.parameters ?? []).filter((p) => p.in === 'query');
			if (!params.some((p) => p.name === route.param)) throw new Error(`${action.key}: ${path} has no "${route.param}" parameter`);
			const extra = params.filter((p) => p.required && p.name !== route.param);
			if (extra.length) throw new Error(`${action.key}: ${path} also needs ${extra.map((p) => p.name).join(', ')}`);
			const sample = op.responses?.['200']?.content?.['application/json']?.example?.data;
			const listKey = route.listKey ?? (action.routeBy === 'type' ? firstListKey(sample) : undefined);
			if ((action.routeBy === 'type' || route.listKey) && !Array.isArray(sample?.[listKey])) throw new Error(`${action.key}: ${path} has no list field "${listKey}"`);
			return {
				...route,
				...(route.hosts ? { pattern: hostPattern(route.hosts) } : {}),
				...(listKey ? { listKey } : {}),
				path,
				credits: op['x-credits'] ?? 0,
				sample: sample ?? {},
			};
		});
		return {
			...action,
			description: `${action.description} ${creditsSentence(action.routeBy, routes.map((r) => r.credits))}`,
			routes,
		};
	});
}
