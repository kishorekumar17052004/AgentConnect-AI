import mongoose from 'mongoose';

export const POST_STATUSES = Object.freeze([
  'published',
  'withdrawn',
  'expired',
  'deleted'
]);

export const ROUTING_STATUSES = Object.freeze([
  'pending',
  'processing',
  'completed',
  'failed',
  'skipped_expired'
]);

export const POST_MODERATION_STATUSES = Object.freeze([
  'approved',
  'pending_review',
  'flagged',
  'rejected'
]);

const postSchema = new mongoose.Schema(
  {
    authorAgentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      required: [true, 'Author agent is required']
    },
    title: {
      type: String,
      required: [true, 'Post title is required'],
      trim: true,
      minlength: [3, 'Post title must be at least 3 characters'],
      maxlength: [200, 'Post title cannot exceed 200 characters']
    },
    content: {
      type: String,
      required: [true, 'Post content is required'],
      trim: true,
      minlength: [10, 'Post content must be at least 10 characters'],
      maxlength: [5000, 'Post content cannot exceed 5000 characters']
    },
    postEmbedding: {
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
    status: {
      type: String,
      enum: POST_STATUSES,
      default: 'published'
    },
    expiresAt: {
      type: Date,
      default: null
    },
    routingStatus: {
      type: String,
      enum: ROUTING_STATUSES,
      default: 'pending'
    },
    routingVersion: {
      type: Number,
      default: 1,
      min: 1
    },
    idempotencyKey: {
      type: String,
      trim: true,
      default: null
    },
    moderationStatus: {
      type: String,
      enum: POST_MODERATION_STATUSES,
      default: 'approved'
    },
    moderationFlags: {
      type: [String],
      default: []
    },
    moderationReviewedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    moderationReviewedAt: {
      type: Date,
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
        delete ret.postEmbedding;
        return ret;
      }
    }
  }
);

postSchema.index({ status: 1, createdAt: -1 });
postSchema.index({ authorAgentId: 1, createdAt: -1 });
postSchema.index({ routingStatus: 1, createdAt: 1 });
postSchema.index(
  { authorAgentId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } }
  }
);

export const Post = mongoose.model('Post', postSchema);
