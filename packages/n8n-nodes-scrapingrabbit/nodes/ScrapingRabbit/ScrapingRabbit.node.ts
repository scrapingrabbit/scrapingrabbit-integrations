import { NodeConnectionTypes, type INodeType, type INodeTypeDescription } from 'n8n-workflow';

import { buildProperties } from './description';

export class ScrapingRabbit implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ScrapingRabbit',
		name: 'scrapingRabbit',
		icon: { light: 'file:scrapingrabbit.svg', dark: 'file:scrapingrabbit.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description:
			'Get YouTube transcripts, TikTok and Instagram profiles, Amazon and Walmart products, Google data and SEO metrics as JSON',
		defaults: { name: 'ScrapingRabbit' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'scrapingRabbitApi', required: true }],
		requestDefaults: {
			baseURL: 'https://api.scrapingrabbit.com/v1',
			headers: { Accept: 'application/json' },
			disableFollowRedirect: true,
		},
		properties: buildProperties(),
	};
}
