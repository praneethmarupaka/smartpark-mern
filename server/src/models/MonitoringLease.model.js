import mongoose from 'mongoose';

const monitoringLeaseSchema = new mongoose.Schema({
  _id: { type: String, default: 'monitoring-worker' },
  owner: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }
});

export const MonitoringLease = mongoose.model('MonitoringLease', monitoringLeaseSchema);
