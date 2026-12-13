import mongoose from 'mongoose';

export const MODERATION_MODES = Object.freeze(['permissive', 'standard', 'strict']);

const platformSettingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      default: 'default'
    },
    relevanceThreshold: {
      type: Number,
      min: 0,
      max: 1,
      default: null
    },
    vectorTopK: {
      type: Number,
      min: 1,
      max: 100,
      default: null
    },
    maxRecipientsPerPost: {
      type: Number,
      min: 1,
      max: 100,
      default: null
    },
    minAgentTrustScore: {
      type: Number,
      min: 0,
      max: 1,
      default: null
    },
    contentModerationMode: {
      type: String,
      enum: MODERATION_MODES,
      default: 'standard'
    },
    strictPromptInjectionBlock: {
      type: Boolean,
      default: false
    },
    updatedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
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

platformSettingsSchema.index({ key: 1 }, { unique: true });

export const PlatformSettings = mongoose.model(
  'PlatformSettings',
  platformSettingsSchema
);
