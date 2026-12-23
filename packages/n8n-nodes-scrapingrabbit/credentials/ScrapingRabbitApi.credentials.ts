import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class ScrapingRabbitApi implements ICredentialType {
	name = 'scrapingRabbitApi';

	displayName = 'ScrapingRabbit API';

	icon: Icon = { light: 'file:../icons/scrapingrabbit.svg', dark: 'file:../icons/scrapingrabbit.dark.svg' };

	documentationUrl = 'https://scrapingrabbit.com/docs';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description: 'Your ScrapingRabbit API key (starts with sr_live_). Create one at https://scrapingrabbit.com/dashboard/keys.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'x-api-key': '={{$credentials.apiKey}}',
			},
		},
	};

	// The balance endpoint costs no credits, so testing the credential is free.
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.scrapingrabbit.com/v1',
			url: '/account/credits',
			method: 'GET',
			disableFollowRedirect: true,
		},
		rules: [301, 302, 303, 307, 308].map((value) => ({
			type: 'responseCode' as const,
			properties: { value, message: `HTTP ${value}: unexpected redirect` },
		})),
	};
}
