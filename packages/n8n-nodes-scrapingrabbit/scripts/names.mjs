// The short names n8n shows. Both come from the spec by rule, so a new endpoint needs no text written by hand. Only
// names: values, parameter names and defaults never pass through here, and the full text is each item's description.
export const MAX_LABEL = 40;
export const MAX_ACTION = 60;

// Parameter words that are abbreviations. Any other word gets a capital letter.
const LABEL_WORDS = { asin: 'ASIN', chars: 'Characters', dups: 'Duplicates', id: 'ID', ids: 'IDs', num: 'Number of Results', sp: 'Filter Code', uid: 'User ID', url: 'URL' };
const SMALL_WORDS = new Set(['in', 'of', 'on']);
// "Check In" is one verb, so its "In" is not a small word.
const isSmall = (word, before) => SMALL_WORDS.has(word) && before !== undefined && before !== 'check';
const capital = (word) => word[0].toUpperCase() + word.slice(1);

/** "listing_id" -> "Listing ID" */
export const labelFor = (paramName) =>
	paramName
		.split('_')
		.map((word, i, words) => LABEL_WORDS[word] ?? (isSmall(word, words[i - 1]) ? word : capital(word)))
		.join(' ');

// Product names that keep their capitals. One that is missing here is only written in lower case.
const PRODUCTS = ['Ad Library', 'Ads Transparency', 'App Store', 'Finance', 'Flights', 'Hotels', 'Maps', 'Marketplace', 'News', 'Patents', 'Play', 'Scholar', 'Spotlight', 'Trends'];
// A brand has a capital in every word; "Research papers" and "Link in bio" are plain words.
const isBrand = (group) => group.split(' ').every((word) => !/^[a-z]/.test(word));
// "YouTube", "ID", "LIVE", "X": capitals that are not just the start of a word.
const hasOwnCapitals = (word) => /^.+[A-Z]/.test(word) || /^[A-Z]$/.test(word);

/** Lower case, except brands, product names and abbreviations: "Google Maps Search" -> "Google Maps search" */
function sentenceCase(name, group) {
	const kept = [...(isBrand(group) ? [group] : []), ...PRODUCTS].sort((a, b) => b.length - a.length);
	const words = name.split(' ');
	const out = [];
	while (words.length) {
		const phrase = kept.find((k) => `${words.join(' ')} `.startsWith(`${k} `) && !out.includes(k));
		if (phrase) words.splice(0, phrase.split(' ').length);
		out.push(phrase ?? (hasOwnCapitals(words[0]) ? words.shift() : words.shift().toLowerCase()));
	}
	return out.join(' ');
}

// Endpoint titles for which the rule would say something wrong or odd.
export const EXCEPTIONS = {
	'Email Verification': 'Verify email address',
	'Google Link Resolver': 'Resolve Google link',
	// It takes any LinkedIn link and returns that page's data, not a link.
	'LinkedIn URL': 'Get LinkedIn page by URL',
	// These say whether a visible account uses a name, not whether the name is free.
	'Instagram Username Availability': 'Check Instagram username',
	'TikTok Username Availability': 'Check TikTok username',
	// This searches the videos inside one channel, not for channels.
	'YouTube Channel Search': 'Search YouTube channel videos',
};

const plural = (text) => (/(^|\s)[a-z]*[a-rt-z]$/.test(text) ? `${text}s` : text);

/** "Airbnb Listing" -> "Get Airbnb listing", "TikTok User Search" -> "Search TikTok users" */
export function actionFor(name, group) {
	if (Object.hasOwn(EXCEPTIONS, name)) return EXCEPTIONS[name];
	const search = / Search$/.test(name);
	const object = sentenceCase(name.replace(/ Search$/, ''), group);
	return search ? `Search ${plural(object)}` : `Get ${object}`;
}
