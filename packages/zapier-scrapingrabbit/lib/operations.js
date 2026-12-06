const { API_BASE } = require('./api');
const operations = require('./operations.generated.json');

// Transcript endpoints return lines; add the joined text so it can be mapped in one field.
const withText = (data) => {
  if (data && Array.isArray(data.transcript) && typeof data.text !== 'string') {
    return { ...data, text: data.transcript.map((line) => line && line.text).filter(Boolean).join(' ') };
  }
  return data;
};

function definition(op) {
  const perform = async (z, bundle) => {
    const params = {};
    for (const field of op.inputFields) {
      const value = bundle.inputData[field.key];
      if (value !== undefined && value !== null && value !== '') params[field.key] = String(value);
    }
    const response = await z.request({ url: `${API_BASE}${op.path}`, method: 'GET', params });
    const raw = response.data.data;
    // Searches must return a list; a lookup that finds nothing returns an empty one.
    if (op.kind === 'search') return Array.isArray(raw) ? raw.map(withText) : raw ? [withText(raw)] : [];
    // An action returns one object: a list answer becomes its first row plus the full list under `results`.
    if (Array.isArray(raw)) return { ...(raw[0] || {}), results: raw };
    return withText(raw);
  };

  return {
    key: op.key,
    noun: op.noun,
    display: { label: op.label, description: op.description },
    operation: {
      inputFields: op.inputFields,
      perform,
      sample: withText(op.sample),
    },
  };
}

const byKind = (kind) => Object.fromEntries(operations.filter((op) => op.kind === kind).map((op) => [op.key, definition(op)]));

module.exports = { creates: byKind('create'), searches: byKind('search') };
