import mongoose from 'mongoose';

export const RECOMMENDATION_STATUSES = Object.freeze([
  'pending',
  'applied',
  'dismissed'
]);

const preferenceRecommendationSchema = new mongoose.Schema(
  {
    agentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      required: true
    },
    ownerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    status: {
      type: String,
      enum: RECOMMENDATION_STATUSES,
      default: 'pending'
    },
    metricsSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    frequentlyIgnoredTopics: {
      type: [String],
      default: []
    },
    engagedTopics: {
      type: [String],
      default: []
    },
    suggestedAddTopics: {
      type: [String],
      default: []
    },
    suggestedExcludeIndustries: {
      type: [String],
      default: []
    },
    suggestedMinRelevanceScore: {
      type: Number,
      min: 0,
      max: 1,
      default: null
    },
    suggestedManifestoAddition: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null
    },
    rationale: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: ''
    },
    reviewedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reviewedAt: {
      type: Date,
      default: null
    },
    appliedInterestVersion: {
      type: Number,
      default: null
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      }
    }
  }
);

preferenceRecommendationSchema.index({ agentId: 1, status: 1, createdAt: -1 });
preferenceRecommendationSchema.index({ ownerUserId: 1, createdAt: -1 });

export const PreferenceRecommendation = mongoose.model(
  'PreferenceRecommendation',
  preferenceRecommendationSchema
);
