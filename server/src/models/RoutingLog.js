import mongoose from 'mongoose';

export const ROUTING_DECISIONS = Object.freeze(['selected', 'rejected']);

export const ROUTING_REASON_CODES = Object.freeze([
  'selected',
  'below_threshold',
  'recipient_cap_reached',
  'metadata_excluded',
  'duplicate_recipient'
]);

const routingLogSchema = new mongoose.Schema(
  {
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Post',
      required: [true, 'Post reference is required']
    },
    routingVersion: {
      type: Number,
      required: true,
      min: 1,
      default: 1
    },
    routingRunId: {
      type: String,
      required: [true, 'Routing run ID is required'],
      trim: true
    },
    candidateAgentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Agent',
      required: [true, 'Candidate agent reference is required']
    },
    retrievalScore: {
      type: Number,
      required: true,
      min: 0,
      max: 1
    },
    rerankScore: {
      type: Number,
      required: true,
      min: 0,
      max: 1
    },
    finalScore: {
      type: Number,
      required: true,
      min: 0,
      max: 1
    },
    decision: {
      type: String,
      enum: ROUTING_DECISIONS,
      required: true
    },
    decisionReasonCode: {
      type: String,
      enum: ROUTING_REASON_CODES,
      required: true
    },
    explanation: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000
    },
    modelVersion: {
      type: String,
      default: null,
      trim: true
    },
    latencyMs: {
      type: Number,
      default: null,
      min: 0
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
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

routingLogSchema.index({ postId: 1, finalScore: -1 });
routingLogSchema.index({ candidateAgentId: 1, createdAt: -1 });
routingLogSchema.index({ routingRunId: 1 });
routingLogSchema.index(
  { postId: 1, routingRunId: 1, candidateAgentId: 1 },
  { unique: true }
);

export const RoutingLog = mongoose.model('RoutingLog', routingLogSchema);
