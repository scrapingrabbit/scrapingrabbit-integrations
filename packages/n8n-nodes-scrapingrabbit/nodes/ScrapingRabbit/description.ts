import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';

import { throwOnApiError } from './errors';
import { defaultOperations, defaultResource, operations, type GeneratedOperation } from './operations.generated';

/**
 * Turns the generated operation list into n8n node properties: one Resource picker (one option per API group), one
 * Operation picker per resource, and one field per query parameter. Each operation routes to its own GET path; each
 * field sends its value as a query parameter, so nothing here hand-copies the endpoint list.
 */
function groupByResource(list: GeneratedOperation[]): Map<string, GeneratedOperation[]> {
	const groups = new Map<string, GeneratedOperation[]>();
	for (const op of list) groups.set(op.resource, [...(groups.get(op.resource) ?? []), op]);
	return groups;
}

// The node's own pickers use these names; an API parameter with the same name (Idealista's `operation`, sale or rent)
// would be read as the picker. Such a field gets another property name and still sends the API's name.
const PICKER_NAMES = new Set(['resource', 'operation']);
const fieldName = (paramName: string) => (PICKER_NAMES.has(paramName) ? `${paramName}Param` : paramName);

export function buildProperties(list: GeneratedOperation[] = operations): INodeProperties[] {
	const groups = groupByResource(list);

	const resourceOptions: INodePropertyOptions[] = [...groups.values()]
		.map((ops) => ({ name: ops[0].resourceName, value: ops[0].resource }))
		.sort((a, b) => a.name.localeCompare(b.name));

	const resource: INodeProperties = {
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		options: resourceOptions,
		default: defaultResource,
	};

	const operationPickers: INodeProperties[] = [...groups.entries()].map(([resourceValue, ops]) => {
		const options = ops
			.map((op) => ({
				name: op.name,
				value: op.value,
				action: op.action,
				description: `${op.summary}. Costs ${op.credits} ${op.credits === 1 ? 'credit' : 'credits'} per successful call.`,
				routing: {
					// n8n would replace a 429's message with its own; throwOnApiError keeps the API's code and message instead.
					request: { method: 'GET' as const, url: op.path, ignoreHttpStatusErrors: true },
					output: {
						// Every success comes in { success, data, meta }; output the data so it maps straight into the next node.
						postReceive: [throwOnApiError, { type: 'rootProperty' as const, properties: { property: 'data' } }],
					},
				},
			}))
			.sort((a, b) => a.name.localeCompare(b.name));
		// Fixed per resource, not the first in the list: n8n leaves a default out of saved workflows, so it must not move.
		const defaultOperation = defaultOperations[resourceValue];
		return {
			displayName: 'Operation',
			name: 'operation',
			type: 'options',
			noDataExpression: true,
			displayOptions: { show: { resource: [resourceValue] } },
			options,
			default: defaultOperation,
		};
	});

	const fields: INodeProperties[] = list.flatMap((op) =>
		op.params.map((param) => ({
			displayName: param.displayName,
			name: fieldName(param.name),
			type: 'string' as const,
			required: param.required,
			default: '',
			placeholder: param.example ? `e.g. ${param.example}` : undefined,
			description: param.description,
			displayOptions: { show: { resource: [op.resource], operation: [op.value] } },
			routing: {
				send: { type: 'query' as const, property: param.name, value: '={{ $value || undefined }}' },
			},
		})),
	);

	return [resource, ...operationPickers, ...fields];
}
