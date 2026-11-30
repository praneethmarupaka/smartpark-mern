import mongoose from 'mongoose';

const monitoringSnapshotSchema = new mongoose.Schema(
  {
    capturedAt: { type: Date, required: true },
    requestCount: { type: Number, required: true, min: 0 },
    errorCount: { type: Number, required: true, min: 0 },
    serverErrorCount: { type: Number, required: true, min: 0 },
    timeoutCount: { type: Number, required: true, min: 0 },
    latency: {
      p50Ms: { type: Number, default: null },
      p95Ms: { type: Number, default: null },
      p99Ms: { type: Number, default: null }
    },
    memory: {
      rssBytes: { type: Number, required: true },
      heapUsedBytes: { type: Number, required: true },
      heapTotalBytes: { type: Number, required: true }
    },
    cpu: {
      userMicros: { type: Number, required: true },
      systemMicros: { type: Number, required: true },
      utilizationPercent: { type: Number, default: null }
    },
    database: {
      status: { type: String, enum: ['UP', 'DOWN', 'UNKNOWN'], required: true },
      pingMs: { type: Number, default: null }
    },
    coverage: { type: String, enum: ['MEASURED', 'PARTIAL', 'UNKNOWN'], required: true },
    coverageReason: { type: String, required: true }
  },
  { timestamps: true }
);

monitoringSnapshotSchema.index({ capturedAt: -1 });
monitoringSnapshotSchema.index({ capturedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });

export const MonitoringSnapshot = mongoose.model('MonitoringSnapshot', monitoringSnapshotSchema);
