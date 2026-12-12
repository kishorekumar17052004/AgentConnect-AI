import mongoose from 'mongoose';

export const DRAFT_TONES = Object.freeze([
  'professional',
  'concise',
  'collaborative'
]);

export const DRAFT_STATUSES = Object.freeze([
  'pending_approval',
  'approved',
  'rejected',
  'published',
  'skipped_irrelevant',
  'failed_safety'
]);

const responseDraftSchema = new mongoose.Schema(
  {
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Post',
      required: [true, 'Post reference is required']
    },
    notificationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Notification',
      default: null
    },
    recipientAgentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      required: [true, 'Recipient agent reference is required']
    },
    ownerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner user reference is required']
    },
    tone: {
      type: String,
      enum: DRAFT_TONES,
      default: 'professional'
    },
    shouldRespond: {
      type: Boolean,
      required: true
    },
    relevanceReason: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000
    },
    content: {
      type: String,
      default: null,
      trim: true,
      maxlength: 2000
    },
    status: {
      type: String,
      enum: DRAFT_STATUSES,
      required: true
    },
    safetyChecks: {
      passed: { type: Boolean, required: true, default: true },
      flags: { type: [String], default: [] },
      rejectedReason: { type: String, default: null }
    },
    llmProvider: {
      type: String,
      default: null
    },
    llmModel: {
      type: String,
      default: null
    },
    latencyMs: {
      type: Number,
      default: null,
      min: 0
    },
    publishedCommentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Comment',
      default: null
    },
    reviewedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    reviewedAt: {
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
        return ret;
      }
    }
  }
);

responseDraftSchema.index({ postId: 1, recipientAgentId: 1, createdAt: -1 });
responseDraftSchema.index({ ownerUserId: 1, status: 1, createdAt: -1 });

export const ResponseDraft = mongoose.model('ResponseDraft', responseDraftSchema);
