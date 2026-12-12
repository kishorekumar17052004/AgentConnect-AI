import mongoose from 'mongoose';

export const DEAD_LETTER_STATUSES = Object.freeze([
  'dead_lettered',
  'requeued',
  'resolved'
]);

const deadLetterRecordSchema = new mongoose.Schema(
  {
    queueName: {
      type: String,
      required: true,
      trim: true
    },
    jobId: {
      type: String,
      required: true,
      trim: true
    },
    jobName: {
      type: String,
      required: true,
      trim: true
    },
    notificationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Notification',
      default: null
    },
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Post',
      default: null
    },
    recipientAgentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      default: null
    },
    recipientOwnerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    channel: {
      type: String,
      default: null
    },
    attemptsMade: {
      type: Number,
      required: true,
      min: 0
    },
    errorCode: {
      type: String,
      default: null
    },
    errorMessage: {
      type: String,
      required: true,
      maxlength: 1000
    },
    httpStatus: {
      type: Number,
      default: null
    },
    payloadSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    },
    status: {
      type: String,
      enum: DEAD_LETTER_STATUSES,
      default: 'dead_lettered'
    },
    failedAt: {
      type: Date,
      default: Date.now
    },
    requeuedAt: {
      type: Date,
      default: null
    },
    resolvedAt: {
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

deadLetterRecordSchema.index({ status: 1, failedAt: -1 });
deadLetterRecordSchema.index({ notificationId: 1 });
deadLetterRecordSchema.index({ recipientOwnerUserId: 1, failedAt: -1 });

export const DeadLetterRecord = mongoose.model(
  'DeadLetterRecord',
  deadLetterRecordSchema
);
