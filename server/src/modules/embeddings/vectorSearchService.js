import mongoose from 'mongoose';
import { Agent } from '../../models/Agent.js';
import { Post } from '../../models/Post.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';
import {
  EmbeddingValidationError,
  VectorIndexUnavailableError
} from './embeddingErrors.js';
import {
  assertCompatibleEmbeddings,
  cosineSimilarity,
  extractEmbeddingMetadata,
  normalizedCosineScore,
  validateVector
} from './vectorMath.js';

export function isAtlasSearchUnavailableError(err) {
  if (!err) return false;
  if (err.code === 40324 || err.code === 59 || err.code === 115) return true;
  if (err.codeName === 'CommandNotFound' || err.codeName === 'CommandNotSupported') {
    return true;
  }
  const msg = String(err.message || '').toLowerCase();
  return (
    msg.includes('$vectorsearch') ||
    msg.includes('search index') ||
    msg.includes('atlas') ||
    msg.includes('mongot') ||
    msg.includes('unrecognized pipeline stage') ||
    msg.includes('command not found')
  );
}

/**
 * Build the MongoDB Atlas Vector Search index definition for Agent interest embeddings.
 * Uses cosine similarity and filter fields to prevent cross-model comparisons.
 */
export function buildAgentVectorIndexDefinition(config) {
  const numDimensions = config.embeddingDimensions;
  if (!Number.isInteger(numDimensions) || numDimensions < 1 || numDimensions > 8192) {
    throw new ValidationError(
      'embeddingDimensions must be an integer between 1 and 8192 for Atlas Vector Search'
    );
  }

  return {
    name: config.vectorSearchIndexName || 'agent_interest_vector_index',
    type: 'vectorSearch',
    definition: {
      fields: [
        {
          type: 'vector',
          path: 'interestEmbedding',
          numDimensions,
          similarity: 'cosine'
        },
        {
          type: 'filter',
          path: '_id'
        },
        {
          type: 'filter',
          path: 'embeddingProvider'
        },
        {
          type: 'filter',
          path: 'embeddingModel'
        },
        {
          type: 'filter',
          path: 'embeddingVersion'
        },
        {
          type: 'filter',
          path: 'embeddingDimensions'
        },
        {
          type: 'filter',
          path: 'status'
        },
        {
          type: 'filter',
          path: 'verificationStatus'
        }
      ]
    }
  };
}

/**
 * Build an Atlas $vectorSearch aggregation pipeline with strict compatibility pre-filtering.
 */
export function buildVectorSearchPipeline({
  queryVector,
  expectedDimensions,
  compatibility,
  indexName,
  topK,
  numCandidates,
  status = 'active',
  verificationStatus = 'verified',
  eligibleAgentIds = null,
  excludeAgentIds = []
}) {
  validateVector(queryVector, expectedDimensions);

  const meta = extractEmbeddingMetadata(compatibility);
  if (
    !meta.embeddingProvider ||
    !meta.embeddingModel ||
    !meta.embeddingVersion ||
    !meta.embeddingDimensions
  ) {
    throw new EmbeddingValidationError(
      'Vector search requires embeddingProvider, embeddingModel, embeddingVersion, and embeddingDimensions',
      'EMBEDDING_METADATA_MISSING'
    );
  }

  if (meta.embeddingDimensions !== queryVector.length) {
    throw new EmbeddingValidationError(
      `Query vector length (${queryVector.length}) does not match declared embeddingDimensions (${meta.embeddingDimensions})`,
      'EMBEDDING_DIMENSION_MISMATCH'
    );
  }

  const limit = Number.isInteger(topK) && topK >= 1 ? Math.min(topK, 100) : 50;
  const excludeIds = (excludeAgentIds || [])
    .filter(Boolean)
    .map((id) => (typeof id === 'string' && mongoose.Types.ObjectId.isValid(id)
      ? new mongoose.Types.ObjectId(id)
      : id));

  const searchLimit = Math.min(100, limit + excludeIds.length);
  const candidatesCount = Math.min(
    10000,
    Math.max(numCandidates || searchLimit * 10, searchLimit)
  );

  const filter = {
    embeddingProvider: meta.embeddingProvider,
    embeddingModel: meta.embeddingModel,
    embeddingVersion: meta.embeddingVersion,
    embeddingDimensions: meta.embeddingDimensions
  };
  if (Array.isArray(eligibleAgentIds)) {
    filter._id = {
      $in: eligibleAgentIds.map((id) =>
        typeof id === 'string' && mongoose.Types.ObjectId.isValid(id)
          ? new mongoose.Types.ObjectId(id)
          : id
      )
    };
  }
  if (status) {
    filter.status = status;
  }
  if (verificationStatus) {
    filter.verificationStatus = verificationStatus;
  }

  const pipeline = [
    {
      $vectorSearch: {
        index: indexName,
        path: 'interestEmbedding',
        queryVector,
        numCandidates: candidatesCount,
        limit: searchLimit,
        filter
      }
    },
    {
      $project: {
        _id: 1,
        companyName: 1,
        industryCategory: 1,
        interestManifesto: 1,
        interestVersion: 1,
        embeddingProvider: 1,
        embeddingModel: 1,
        embeddingVersion: 1,
        embeddingDimensions: 1,
        status: 1,
        verificationStatus: 1,
        score: { $meta: 'vectorSearchScore' }
      }
    }
  ];

  if (excludeIds.length > 0) {
    pipeline.push({ $match: { _id: { $nin: excludeIds } } });
    pipeline.push({ $limit: limit });
  }

  return pipeline;
}

export function createVectorSearchService(config, deps = {}) {
  const agentModel = deps.agentModel || Agent;
  const postModel = deps.postModel || Post;
  const agentCollection = deps.agentCollection || agentModel.collection;
  const logger = deps.logger || null;

  const indexName = config.vectorSearchIndexName || 'agent_interest_vector_index';
  const defaultTopK = config.vectorTopK || config.vectorSearchTopK || 50;
  const defaultNumCandidates = config.vectorSearchNumCandidates || 200;
  const defaultLocalFallback = Boolean(config.vectorSearchLocalFallback);

  async function checkVectorIndexAvailability() {
    if (!agentCollection || typeof agentCollection.listSearchIndexes !== 'function') {
      return {
        available: false,
        reason: 'ATLAS_SEARCH_UNAVAILABLE',
        indexName,
        message: 'MongoDB driver collection does not expose listSearchIndexes'
      };
    }

    let indexes;
    try {
      indexes = await agentCollection.listSearchIndexes(indexName).toArray();
    } catch (err) {
      if (isAtlasSearchUnavailableError(err)) {
        return {
          available: false,
          reason: 'ATLAS_SEARCH_UNAVAILABLE',
          indexName,
          message: err.message
        };
      }
      throw err;
    }

    const match = (indexes || []).find((idx) => idx.name === indexName);
    if (!match) {
      return {
        available: false,
        reason: 'INDEX_NOT_FOUND',
        indexName,
        message: `Atlas Vector Search index '${indexName}' was not found`
      };
    }

    const fields = match.latestDefinition?.fields || match.definition?.fields || [];
    const vectorField = fields.find(
      (f) => f.type === 'vector' && f.path === 'interestEmbedding'
    );

    if (!vectorField) {
      return {
        available: false,
        reason: 'INVALID_INDEX_DEFINITION',
        indexName,
        status: match.status || null
      };
    }

    if (vectorField.numDimensions !== config.embeddingDimensions) {
      return {
        available: false,
        reason: 'DIMENSION_MISMATCH',
        indexName,
        expectedDimensions: config.embeddingDimensions,
        actualDimensions: vectorField.numDimensions,
        status: match.status || null
      };
    }

    if (vectorField.similarity !== 'cosine') {
      return {
        available: false,
        reason: 'SIMILARITY_MISMATCH',
        indexName,
        expectedSimilarity: 'cosine',
        actualSimilarity: vectorField.similarity,
        status: match.status || null
      };
    }

    const status = match.status || (match.queryable ? 'READY' : 'UNKNOWN');
    if (status === 'FAILED' || status === 'STALE') {
      return {
        available: false,
        reason: 'INDEX_FAILED',
        indexName,
        status
      };
    }

    if (!match.queryable && status !== 'READY') {
      return {
        available: false,
        reason: 'INDEX_BUILDING',
        indexName,
        status
      };
    }

    return {
      available: true,
      reason: null,
      indexName,
      status,
      queryable: Boolean(match.queryable ?? true),
      similarity: vectorField.similarity,
      numDimensions: vectorField.numDimensions
    };
  }

  async function ensureAgentVectorIndex() {
    const indexSpec = buildAgentVectorIndexDefinition(config);
    const availability = await checkVectorIndexAvailability();

    if (availability.available) {
      return {
        created: false,
        updated: false,
        alreadyReady: true,
        ...availability,
        definition: indexSpec
      };
    }

    if (availability.reason === 'ATLAS_SEARCH_UNAVAILABLE') {
      return {
        created: false,
        updated: false,
        alreadyReady: false,
        ...availability,
        definition: indexSpec
      };
    }

    if (availability.reason === 'INDEX_NOT_FOUND') {
      await agentCollection.createSearchIndex(indexSpec);
      return {
        created: true,
        updated: false,
        alreadyReady: false,
        available: false,
        reason: 'INDEX_BUILDING',
        indexName: indexSpec.name,
        definition: indexSpec
      };
    }

    if (
      (availability.reason === 'DIMENSION_MISMATCH' ||
        availability.reason === 'SIMILARITY_MISMATCH' ||
        availability.reason === 'INVALID_INDEX_DEFINITION') &&
      typeof agentCollection.updateSearchIndex === 'function'
    ) {
      await agentCollection.updateSearchIndex(indexSpec.name, indexSpec.definition);
      return {
        created: false,
        updated: true,
        alreadyReady: false,
        available: false,
        reason: 'INDEX_BUILDING',
        indexName: indexSpec.name,
        definition: indexSpec
      };
    }

    return {
      created: false,
      updated: false,
      alreadyReady: false,
      ...availability,
      definition: indexSpec
    };
  }

  function formatCandidate(doc, score, rawCosine = null) {
    const item = {
      id: (doc._id || doc.id).toString(),
      companyName: doc.companyName,
      industryCategory: doc.industryCategory,
      interestManifesto: doc.interestManifesto,
      interestVersion: doc.interestVersion,
      embeddingProvider: doc.embeddingProvider,
      embeddingModel: doc.embeddingModel,
      embeddingVersion: doc.embeddingVersion,
      embeddingDimensions: doc.embeddingDimensions,
      status: doc.status,
      verificationStatus: doc.verificationStatus,
      score: Number(score.toFixed(6))
    };
    if (rawCosine !== null) {
      item.cosineSimilarity = Number(rawCosine.toFixed(6));
    }
    return item;
  }

  async function runLocalCosineFallback({
    queryVector,
    compatibility,
    topK,
    status,
    verificationStatus,
    eligibleAgentIds = null,
    excludeAgentIds = []
  }) {
    const queryFilter = {
      embeddingProvider: compatibility.embeddingProvider,
      embeddingModel: compatibility.embeddingModel,
      embeddingVersion: compatibility.embeddingVersion,
      embeddingDimensions: compatibility.embeddingDimensions,
      interestEmbedding: { $exists: true, $ne: [] }
    };
    if (status) queryFilter.status = status;
    if (verificationStatus) queryFilter.verificationStatus = verificationStatus;
    if (Array.isArray(eligibleAgentIds)) {
      queryFilter._id = { $in: eligibleAgentIds };
      if (excludeAgentIds.length > 0) {
        queryFilter._id.$nin = excludeAgentIds;
      }
    } else if (excludeAgentIds.length > 0) {
      queryFilter._id = { $nin: excludeAgentIds };
    }

    const agents = await agentModel
      .find(queryFilter)
      .select(
        'companyName industryCategory interestManifesto interestVersion interestEmbedding embeddingProvider embeddingModel embeddingVersion embeddingDimensions status verificationStatus'
      )
      .lean();

    const scored = [];
    for (const agent of agents) {
      assertCompatibleEmbeddings(compatibility, agent);
      validateVector(agent.interestEmbedding, compatibility.embeddingDimensions);
      const rawCosine = cosineSimilarity(
        queryVector,
        agent.interestEmbedding,
        compatibility,
        agent
      );
      const score = normalizedCosineScore(rawCosine);
      scored.push(formatCandidate(agent, score, rawCosine));
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK);
  }

  async function findSimilarAgentsForVector({
    queryVector,
    embeddingProvider,
    embeddingModel,
    embeddingVersion,
    embeddingDimensions,
    topK = defaultTopK,
    numCandidates = defaultNumCandidates,
    status = 'active',
    verificationStatus = 'verified',
    eligibleAgentIds = null,
    excludeAgentIds = [],
    allowLocalFallback,
    enforceActiveConfigModel = false
  }) {
    const useLocalFallback =
      allowLocalFallback !== undefined ? Boolean(allowLocalFallback) : defaultLocalFallback;

    if (Array.isArray(eligibleAgentIds) && eligibleAgentIds.length === 0) {
      return {
        searchBackend: 'metadata_precheck_empty',
        indexName,
        topK: Math.min(Math.max(1, Number(topK) || defaultTopK), 100),
        latencyMs: 0,
        compatibility: extractEmbeddingMetadata({
          embeddingProvider,
          embeddingModel,
          embeddingVersion,
          embeddingDimensions
        }),
        candidates: []
      };
    }

    const compatibility = extractEmbeddingMetadata({
      embeddingProvider,
      embeddingModel,
      embeddingVersion,
      embeddingDimensions
    });

    if (enforceActiveConfigModel) {
      assertCompatibleEmbeddings(
        {
          embeddingProvider: config.embeddingProvider,
          embeddingModel: config.embeddingModel,
          embeddingVersion: config.embeddingVersion,
          embeddingDimensions: config.embeddingDimensions
        },
        compatibility
      );
    }

    const expectedDims = enforceActiveConfigModel
      ? config.embeddingDimensions
      : compatibility.embeddingDimensions || config.embeddingDimensions;

    const effectiveTopK = Math.min(Math.max(1, Number(topK) || defaultTopK), 100);
    const pipeline = buildVectorSearchPipeline({
      queryVector,
      expectedDimensions: expectedDims,
      compatibility,
      indexName,
      topK: effectiveTopK,
      numCandidates,
      status,
      verificationStatus,
      eligibleAgentIds,
      excludeAgentIds
    });

    const startedAt = Date.now();
    try {
      const results = await agentModel.aggregate(pipeline);
      const candidates = results.map((doc) => {
        assertCompatibleEmbeddings(compatibility, doc);
        return formatCandidate(doc, doc.score);
      });
      return {
        searchBackend: 'atlas_vector_search',
        indexName,
        topK: effectiveTopK,
        latencyMs: Date.now() - startedAt,
        compatibility,
        candidates
      };
    } catch (err) {
      if (!isAtlasSearchUnavailableError(err)) {
        throw err;
      }

      if (!useLocalFallback) {
        throw new VectorIndexUnavailableError(
          `Atlas Vector Search index '${indexName}' is unavailable on the current MongoDB server`,
          { indexName, reason: err.message }
        );
      }

      if (logger) {
        logger.warn(
          { indexName, reason: err.message },
          'Atlas Vector Search unavailable; executing local exact cosine fallback'
        );
      }

      const candidates = await runLocalCosineFallback({
        queryVector,
        compatibility,
        topK: effectiveTopK,
        status,
        verificationStatus,
        eligibleAgentIds,
        excludeAgentIds
      });

      return {
        searchBackend: 'local_cosine_fallback',
        indexName,
        topK: effectiveTopK,
        latencyMs: Date.now() - startedAt,
        compatibility,
        candidates
      };
    }
  }

  async function findSimilarAgentsForPost(postOrId, options = {}) {
    const post =
      typeof postOrId === 'string' || postOrId instanceof mongoose.Types.ObjectId
        ? await postModel.findById(postOrId)
        : postOrId;

    if (!post) {
      throw new NotFoundError('Post not found');
    }

    const compatibility = extractEmbeddingMetadata(post);
    validateVector(
      post.postEmbedding,
      options.enforceActiveConfigModel
        ? config.embeddingDimensions
        : compatibility.embeddingDimensions
    );

    const excludeAgentIds = [...(options.excludeAgentIds || [])];
    if (!options.includeAuthor && post.authorAgentId) {
      excludeAgentIds.push(post.authorAgentId);
    }

    return findSimilarAgentsForVector({
      queryVector: post.postEmbedding,
      ...compatibility,
      topK: options.topK,
      numCandidates: options.numCandidates,
      status: options.status !== undefined ? options.status : 'active',
      verificationStatus:
        options.verificationStatus !== undefined ? options.verificationStatus : 'verified',
      eligibleAgentIds: options.eligibleAgentIds ?? null,
      excludeAgentIds,
      allowLocalFallback: options.allowLocalFallback,
      enforceActiveConfigModel: Boolean(options.enforceActiveConfigModel)
    });
  }

  return {
    checkVectorIndexAvailability,
    ensureAgentVectorIndex,
    findSimilarAgentsForVector,
    findSimilarAgentsForPost
  };
}
