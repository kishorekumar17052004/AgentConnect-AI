import mongoose from 'mongoose';

export const NOTIFICATION_CHANNELS = Object.freeze(['in_app', 'webhook']);

export const NOTIFICATION_STATUSES = Object.freeze([
  'pending',
  'queued',
  'delivered',
  'failed',
  'read',
  'engaged'
]);

const notificationSchema = new mongoose.Schema(
  {
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Post',
      required: [true, 'Post reference is required']
    },
    authorAgentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      required: [true, 'Author agent reference is required']
    },
    recipientAgentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      required: [true, 'Recipient agent reference is required']
    },
    recipientOwnerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Recipient owner user reference is required']
    },
    routingRunId: {
      type: String,
      required: true,
      trim: true
    },
    routingVersion: {
      type: Number,
      default: 1,
      min: 1
    },
    channel: {
      type: String,
      enum: NOTIFICATION_CHANNELS,
      required: true
    },
    status: {
      type: String,
      enum: NOTIFICATION_STATUSES,
      default: 'pending'
    },
    relevanceScore: {
      type: Number,
      default: null,
      min: 0,
      max: 1
    },
    explanation: {
      type: String,
      default: null,
      trim: true,
      maxlength: 1000
    },
    deliveryAttempts: {
      type: Number,
      default: 0,
      min: 0
    },
    maxAttempts: {
      type: Number,
      default: 4,
      min: 1
    },
    lastError: {
      type: String,
      default: null,
      trim: true,
      maxlength: 1000
    },
    lastErrorCode: {
      type: String,
      default: null,
      trim: true
    },
    lastHttpStatus: {
      type: Number,
      default: null
    },
    queuedAt: {
      type: Date,
      default: null
    },
    deliveredAt: {
      type: Date,
      default: null
    },
    readAt: {
      type: Date,
      default: null
    },
    engagedAt: {
      type: Date,
      default: null
    },
    failedAt: {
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

// Prevent duplicate notifications for the same post + recipient agent + channel
notificationSchema.index(
  { postId: 1, recipientAgentId: 1, channel: 1 },
  { unique: true }
);
notificationSchema.index({ recipientAgentId: 1, status: 1, createdAt: -1 });
notificationSchema.index({ recipientOwnerUserId: 1, status: 1, createdAt: -1 });
notificationSchema.index({ routingRunId: 1 });

export const Notification = mongoose.model('Notification', notificationSchema);
