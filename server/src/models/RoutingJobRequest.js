import mongoose from 'mongoose';

export const JOB_REQUEST_STATUSES = Object.freeze([
  'pending',
  'queued',
  'processing',
  'completed',
  'failed',
  'cancelled'
]);

const routingJobRequestSchema = new mongoose.Schema(
  {
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Post',
      required: true
    },
    authorAgentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      required: true
    },
    routingVersion: {
      type: Number,
      required: true,
      min: 1
    },
    jobType: {
      type: String,
      enum: ['post_routing', 'post_rerouting'],
      default: 'post_routing'
    },
    status: {
      type: String,
      enum: JOB_REQUEST_STATUSES,
      default: 'pending'
    },
    idempotencyKey: {
      type: String,
      required: true
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0
    },
    lastError: {
      type: String,
      default: null
    },
    diagnostics: {
      type: mongoose.Schema.Types.Mixed,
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

routingJobRequestSchema.index({ idempotencyKey: 1 }, { unique: true });
routingJobRequestSchema.index({ postId: 1, routingVersion: -1 });
routingJobRequestSchema.index({ status: 1, createdAt: 1 });

export const RoutingJobRequest = mongoose.model(
  'RoutingJobRequest',
  routingJobRequestSchema
);
