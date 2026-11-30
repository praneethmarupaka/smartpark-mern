import mongoose from 'mongoose';

const systemAlertSchema = new mongoose.Schema(
  {
    fingerprint: { type: String, required: true },
    severity: { type: String, enum: ['WARNING', 'CRITICAL'], required: true },
    status: { type: String, enum: ['NEW', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED'], default: 'NEW' },
    component: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    evidence: { type: mongoose.Schema.Types.Mixed, default: {} },
    recommendation: { type: String, required: true },
    confidence: { type: Number, min: 0, max: 1, required: true },
    firstSeenAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    resolvedAt: { type: Date, default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  { timestamps: true }
);

systemAlertSchema.index({ status: 1, severity: 1, lastSeenAt: -1 });
systemAlertSchema.index({ fingerprint: 1, status: 1 });
systemAlertSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

export const SystemAlert = mongoose.model('SystemAlert', systemAlertSchema);
