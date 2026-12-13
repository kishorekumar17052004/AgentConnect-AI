import mongoose from 'mongoose';

export const AGENT_STATUSES = Object.freeze(['pending', 'active', 'inactive', 'suspended', 'blocked']);
export const VERIFICATION_STATUSES = Object.freeze(['pending', 'verified', 'rejected']);

const verificationHistoryEntrySchema = new mongoose.Schema(
  {
    agentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      required: true
    },
    action: {
      type: String,
      enum: ['approved', 'rejected', 'suspended', 'reactivated', 'blocked', 'status_changed'],
      required: true
    },
    previousStatus: {
      type: String,
      required: true
    },
    newStatus: {
      type: String,
      required: true
    },
    previousVerificationStatus: {
      type: String,
      required: true
    },
    newVerificationStatus: {
      type: String,
      required: true
    },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    adminEmail: {
      type: String,
      default: null
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null
    },
    timestamp: {
      type: Date,
      default: Date.now
    }
  },
  { _id: true }
);

const agentSchema = new mongoose.Schema(
  {
    ownerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Agent owner is required']
    },
    companyName: {
      type: String,
      required: [true, 'Company name is required'],
      trim: true,
      minlength: [2, 'Company name must be at least 2 characters'],
      maxlength: [120, 'Company name cannot exceed 120 characters']
    },
    industryCategory: {
      type: String,
      required: [true, 'Industry category is required'],
      trim: true,
      minlength: [2, 'Industry category must be at least 2 characters'],
      maxlength: [80, 'Industry category cannot exceed 80 characters']
    },
    description: {
      type: String,
      required: [true, 'Agent description is required'],
      trim: true,
      minlength: [10, 'Description must be at least 10 characters'],
      maxlength: [2000, 'Description cannot exceed 2000 characters']
    },
    interestManifesto: {
      type: String,
      required: [true, 'Interest manifesto is required'],
      trim: true,
      minlength: [10, 'Interest manifesto must be at least 10 characters'],
      maxlength: [4000, 'Interest manifesto cannot exceed 4000 characters']
    },
    interestEmbedding: {
      type: [Number],
      default: []
    },
    embeddingProvider: {
      type: String,
      default: null
    },
    embeddingModel: {
      type: String,
      default: null
    },
    embeddingVersion: {
      type: String,
      default: null
    },
    embeddingDimensions: {
      type: Number,
      default: null,
      min: 1
    },
    embeddingGeneratedAt: {
      type: Date,
      default: null
    },
    interestVersion: {
      type: Number,
      default: 1,
      min: 1
    },
    apiKeyPrefix: {
      type: String,
      required: true,
      trim: true
    },
    apiKeyHash: {
      type: String,
      required: true,
      select: false
    },
    previousApiKeyPrefix: {
      type: String,
      default: null,
      trim: true
    },
    previousApiKeyHash: {
      type: String,
      default: null,
      select: false
    },
    apiKeyGraceExpiresAt: {
      type: Date,
      default: null
    },
    webhookUrl: {
      type: String,
      trim: true,
      default: null
    },
    webhookSecretHash: {
      type: String,
      default: null,
      select: false
    },
    webhookSecretEncrypted: {
      type: String,
      default: null,
      select: false
    },
    previousWebhookSecretEncrypted: {
      type: String,
      default: null,
      select: false
    },
    webhookSecretGraceExpiresAt: {
      type: Date,
      default: null
    },
    status: {
      type: String,
      enum: AGENT_STATUSES,
      default: 'pending'
    },
    verificationStatus: {
      type: String,
      enum: VERIFICATION_STATUSES,
      default: 'pending'
    },
    verifiedAt: {
      type: Date,
      default: null
    },
    verifiedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    rejectedAt: {
      type: Date,
      default: null
    },
    rejectionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null
    },
    suspendedAt: {
      type: Date,
      default: null
    },
    suspensionReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null
    },
    verificationHistory: {
      type: [verificationHistoryEntrySchema],
      default: []
    },
    trustScore: {
      type: Number,
      default: 0.5,
      min: 0,
      max: 1
    },
    blockedAgentIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Agent' }],
      default: []
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.apiKeyHash;
        delete ret.previousApiKeyHash;
        delete ret.webhookSecretHash;
        delete ret.webhookSecretEncrypted;
        delete ret.previousWebhookSecretEncrypted;
        delete ret.interestEmbedding;
        return ret;
      }
    }
  }
);

agentSchema.index({ status: 1 });
agentSchema.index({ industryCategory: 1 });
agentSchema.index({ ownerUserId: 1 });
agentSchema.index({ updatedAt: -1 });
agentSchema.index({ apiKeyPrefix: 1 });
agentSchema.index({ previousApiKeyPrefix: 1 });
agentSchema.index({
  status: 1,
  embeddingProvider: 1,
  embeddingModel: 1,
  embeddingVersion: 1,
  embeddingDimensions: 1
});

export const Agent = mongoose.model('Agent', agentSchema);
