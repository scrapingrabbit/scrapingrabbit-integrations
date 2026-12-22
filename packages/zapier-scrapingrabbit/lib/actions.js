const { API_BASE } = require('./api');
const generated = require('./actions.generated.json');

const { actions, unsupportedLinkMessage, universalPathPattern } = generated;

// Transcript answers come as timed lines; add the joined text so it can be mapped in one field.
const withText = (data) => {
  if (data && Array.isArray(data.transcript) && typeof data.text !== 'string') {
    return { ...data, text: data.transcript.map((line) => line && line.text).filter(Boolean).join(' ') };
  }
  return data;
};

/** Picks the endpoint for this input: by the link's host, by the chosen result type, or the only one. */
function pickRoute(z, action, inputData) {
  if (action.routeBy === 'direct') return action.routes[0];
  if (action.routeBy === 'type') {
    const route = action.routes.find((r) => r.value === inputData[action.typeField.key]);
    if (!route) throw new z.errors.Error(`Choose a ${action.typeField.label}.`, 'INVALID_PARAMETERS', 400);
    return route;
  }
  const link = String(inputData[action.input.key] || '').trim();
  const route = action.routes.find((r) => new RegExp(r.pattern, 'i').test(link));
  if (!route) throw new z.errors.Error(unsupportedLinkMessage, 'UNSUPPORTED_LINK', 400);
  return route;
}

/** The value sent to the endpoint: the input as typed, or the part a route extracts (e.g. a username from a link). */
function paramValue(route, raw) {
  const value = String(raw).trim();
  if (!route.extract) return value;
  const match = value.match(new RegExp(route.extract, 'i'));
  return match ? match[1] : value;
}

async function callRoute(z, route, raw) {
  const response = await z.request({ url: `${API_BASE}${route.path}`, method: 'GET', params: { [route.param]: paramValue(route, raw) } });
  return response.data.data;
}

/** One object per call. List answers (one row per domain) become the first row plus the full list under `results`. */
function shapeOne(data) {
  if (Array.isArray(data)) return { ...(data[0] || {}), results: data };
  return withText(data);
}

/** A typed search answer becomes its first result plus the whole list, so a Zap can use either. */
function shapeList(data, listKey) {
  const list = (data && Array.isArray(data[listKey]) && data[listKey]) || [];
  return { ...(list[0] || {}), results: list, result_count: list.length };
}

function shapeProfiles(username, rows) {
  return { username, profiles: rows, found_count: rows.filter((row) => row.taken).length };
}

function definition(action) {
  const perform = async (z, bundle) => {
    const raw = bundle.inputData[action.input.key];
    let result;
    if (action.routeBy === 'all') {
      const rows = await Promise.all(action.routes.map(async (route) => ({ network: route.network, ...(await callRoute(z, route, raw)) })));
      result = shapeProfiles(String(raw).trim().replace(/^@/, ''), rows);
    } else {
      const route = pickRoute(z, action, bundle.inputData);
      const data = await callRoute(z, route, raw);
      result = action.routeBy === 'type' ? shapeList(data, route.listKey) : shapeOne(data);
      // A search with no results returns an empty list, which Zapier shows as "nothing found".
      if (action.zapierKind === 'search' && result.result_count === 0) return [];
    }
    return action.zapierKind === 'search' ? [result] : result;
  };

  const first = action.routes[0];
  const sample =
    action.routeBy === 'all'
      ? shapeProfiles('sample', action.routes.map((route) => ({ network: route.network, ...route.sample })))
      : action.routeBy === 'type'
        ? shapeList(first.sample, first.listKey)
        : shapeOne(first.sample);

  const inputFields = [];
  if (action.typeField) {
    inputFields.push({
      key: action.typeField.key,
      label: action.typeField.label,
      helpText: action.typeField.help,
      required: true,
      choices: action.routes.map((r) => ({ value: r.value, label: r.label, sample: r.value })),
      default: action.typeField.default,
    });
  }
  inputFields.push({ key: action.input.key, label: action.input.label, helpText: action.input.help, required: true, type: 'string' });

  return {
    key: action.key,
    noun: action.noun,
    display: { label: action.label, description: action.description },
    operation: { inputFields, perform, sample },
  };
}

/** Strips a leading slash, /v1 or the full API URL, so any of those forms gives exactly one slash after /v1. */
const normalizePath = (path) => String(path || '').replace(new RegExp(universalPathPattern, 'i'), '');

const makeApiCall = {
  key: 'make_api_call',
  noun: 'API Call',
  display: {
    label: 'Make an API Call',
    description:
      'Sends a GET request to any ScrapingRabbit API endpoint with this connection, for endpoints that have no action yet. Costs what that endpoint costs; failed calls are not charged.',
  },
  operation: {
    inputFields: [
      {
        key: 'path',
        label: 'Path',
        required: true,
        type: 'string',
        helpText: 'The endpoint path relative to `https://api.scrapingrabbit.com/v1`, for example `/account/credits`. A leading `/v1` also works. All endpoints: https://scrapingrabbit.com/docs',
      },
      { key: 'query', label: 'Query Parameters', dict: true, required: false, helpText: 'Query parameters for the endpoint, one name and value per row.' },
    ],
    perform: async (z, bundle) => {
      const response = await z.request({ url: `${API_BASE}/${normalizePath(bundle.inputData.path)}`, method: 'GET', params: bundle.inputData.query || {} });
      return response.data;
    },
    sample: { success: true, data: { credits: 94 } },
  },
};

const byKind = (kind) => Object.fromEntries(actions.filter((a) => a.zapierKind === kind).map((a) => [a.key, definition(a)]));

module.exports = {
  creates: { ...byKind('create'), [makeApiCall.key]: makeApiCall },
  searches: byKind('search'),
  normalizePath,
};
