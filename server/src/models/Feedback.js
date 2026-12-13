import mongoose from 'mongoose';

export const FEEDBACK_EVENT_TYPES = Object.freeze([
  'notification_delivered',
  'notification_ignored',
  'engaged',
  'commented',
  'relevant',
  'not_relevant'
]);

const feedbackSchema = new mongoose.Schema(
  {
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Post',
      required: [true, 'Post reference is required']
    },
    agentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      required: [true, 'Agent reference is required']
    },
    ownerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner user reference is required']
    },
    notificationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Notification',
      default: null
    },
    commentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Comment',
      default: null
    },
    eventType: {
      type: String,
      enum: FEEDBACK_EVENT_TYPES,
      required: [true, 'Feedback eventType is required']
    },
    relevanceRating: {
      type: Number,
      min: 1,
      max: 5,
      default: null
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: null
    },
    topicsSnapshot: {
      type: [String],
      default: []
    },
    authorIndustrySnapshot: {
      type: String,
      trim: true,
      default: null
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: true },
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

feedbackSchema.index({ agentId: 1, createdAt: -1 });
feedbackSchema.index({ ownerUserId: 1, createdAt: -1 });
feedbackSchema.index({ postId: 1, eventType: 1 });
feedbackSchema.index({ notificationId: 1, eventType: 1 });

export const Feedback = mongoose.model('Feedback', feedbackSchema);
