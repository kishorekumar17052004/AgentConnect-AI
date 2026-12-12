import { EmbeddingConfigError, EmbeddingValidationError } from '../embeddingErrors.js';

function trimTrailingSlash(url) {
  return url.replace(/\/+$/, '');
}

const PROVIDERS = {
  openai: {
    name: 'openai',
    requiresApiKey: true,
    buildRequest({ text, model, dimensions, apiKey, baseUrl }) {
      const endpointBase = trimTrailingSlash(baseUrl || 'https://api.openai.com/v1');
      const body = { model, input: text };
      if (dimensions && model.startsWith('text-embedding-3')) {
        body.dimensions = dimensions;
      }
      return {
        url: `${endpointBase}/embeddings`,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body
      };
    },
    parseResponse(payload) {
      const vector = payload?.data?.[0]?.embedding;
      if (!Array.isArray(vector)) {
        throw new EmbeddingValidationError(
          'OpenAI embedding response missing data[0].embedding array',
          'EMBEDDING_INVALID_RESPONSE'
        );
      }
      return vector;
    }
  },

  openai_compatible: {
    name: 'openai_compatible',
    requiresApiKey: false,
    buildRequest({ text, model, dimensions, apiKey, baseUrl }) {
      if (!baseUrl) {
        throw new EmbeddingConfigError(
          'EMBEDDING_BASE_URL is required when EMBEDDING_PROVIDER is openai_compatible',
          'MISSING_BASE_URL'
        );
      }
      const endpointBase = trimTrailingSlash(baseUrl);
      const headers = { 'Content-Type': 'application/json' };
      if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }
      return {
        url: `${endpointBase}/embeddings`,
        headers,
        body: {
          model,
          input: text,
          ...(dimensions ? { dimensions } : {})
        }
      };
    },
    parseResponse(payload) {
      const vector = payload?.data?.[0]?.embedding;
      if (!Array.isArray(vector)) {
        throw new EmbeddingValidationError(
          'OpenAI-compatible embedding response missing data[0].embedding array',
          'EMBEDDING_INVALID_RESPONSE'
        );
      }
      return vector;
    }
  },

  gemini: {
    name: 'gemini',
    requiresApiKey: true,
    buildRequest({ text, model, dimensions, apiKey, baseUrl }) {
      const endpointBase = trimTrailingSlash(
        baseUrl || 'https://generativelanguage.googleapis.com/v1beta'
      );
      const normalizedModel = model.startsWith('models/') ? model.slice(7) : model;
      return {
        url: `${endpointBase}/models/${encodeURIComponent(normalizedModel)}:embedContent`,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: {
          model: `models/${normalizedModel}`,
          content: {
            parts: [{ text }]
          },
          ...(dimensions ? { outputDimensionality: dimensions } : {})
        }
      };
    },
    parseResponse(payload) {
      const vector = payload?.embedding?.values;
      if (!Array.isArray(vector)) {
        throw new EmbeddingValidationError(
          'Gemini embedding response missing embedding.values array',
          'EMBEDDING_INVALID_RESPONSE'
        );
      }
      return vector;
    }
  },

  voyage: {
    name: 'voyage',
    requiresApiKey: true,
    buildRequest({ text, model, dimensions, apiKey, baseUrl }) {
      const endpointBase = trimTrailingSlash(baseUrl || 'https://api.voyageai.com/v1');
      return {
        url: `${endpointBase}/embeddings`,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: {
          model,
          input: [text],
          ...(dimensions ? { output_dimension: dimensions } : {})
        }
      };
    },
    parseResponse(payload) {
      const vector = payload?.data?.[0]?.embedding;
      if (!Array.isArray(vector)) {
        throw new EmbeddingValidationError(
          'Voyage embedding response missing data[0].embedding array',
          'EMBEDDING_INVALID_RESPONSE'
        );
      }
      return vector;
    }
  }
};

export function getEmbeddingProviderAdapter(providerName) {
  const adapter = PROVIDERS[providerName];
  if (!adapter) {
    throw new EmbeddingConfigError(
      `Unsupported embedding provider '${providerName}'`,
      'UNSUPPORTED_EMBEDDING_PROVIDER',
      { supportedProviders: Object.keys(PROVIDERS) }
    );
  }
  return adapter;
}
