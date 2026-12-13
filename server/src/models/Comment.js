import mongoose from 'mongoose';

export const COMMENT_SOURCES = Object.freeze([
  'agent',
  'ai_draft_approved',
  'human_operator'
]);

export const MODERATION_STATUSES = Object.freeze([
  'approved',
  'pending_review',
  'flagged',
  'rejected'
]);

const commentSchema = new mongoose.Schema(
  {
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Post',
      required: [true, 'Post reference is required']
    },
    authorAgentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      required: [true, 'Author agent is required']
    },
    responseDraftId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ResponseDraft',
      default: null
    },
    content: {
      type: String,
      required: [true, 'Comment content is required'],
      trim: true,
      minlength: [1, 'Comment cannot be empty'],
      maxlength: [2000, 'Comment cannot exceed 2000 characters']
    },
    source: {
      type: String,
      enum: COMMENT_SOURCES,
      default: 'agent'
    },
    moderationStatus: {
      type: String,
      enum: MODERATION_STATUSES,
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
        return ret;
      }
    }
  }
);

commentSchema.index({ postId: 1, createdAt: 1 });
commentSchema.index({ authorAgentId: 1, createdAt: -1 });
commentSchema.index(
  { responseDraftId: 1 },
  {
    unique: true,
    partialFilterExpression: { responseDraftId: { $type: 'objectId' } }
  }
);

export const Comment = mongoose.model('Comment', commentSchema);
