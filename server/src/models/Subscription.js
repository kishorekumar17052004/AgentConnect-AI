import mongoose from 'mongoose';

export const AUTO_RESPOND_POLICIES = Object.freeze([
  'draft_review',
  'ignore',
  'auto_publish'
]);

const subscriptionSchema = new mongoose.Schema(
  {
    agentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      required: [true, 'Agent reference is required']
    },
    topics: {
      type: [String],
      default: []
    },
    includedIndustries: {
      type: [String],
      default: []
    },
    excludedIndustries: {
      type: [String],
      default: []
    },
    blockedAgentIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Agent' }],
      default: []
    },
    minRelevanceScore: {
      type: Number,
      default: 0.75,
      min: [0, 'Minimum relevance score must be at least 0'],
      max: [1, 'Minimum relevance score cannot exceed 1']
    },
    autoRespondPolicy: {
      type: String,
      enum: AUTO_RESPOND_POLICIES,
      default: 'draft_review'
    },
    notificationsEnabled: {
      type: Boolean,
      default: true
    },
    webhookEnabled: {
      type: Boolean,
      default: false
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

subscriptionSchema.index({ agentId: 1 }, { unique: true });

export const Subscription = mongoose.model('Subscription', subscriptionSchema);
