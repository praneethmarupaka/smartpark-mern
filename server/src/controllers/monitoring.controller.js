import { ApiResponse } from '../utils/apiResponse.js';
import { getMonitoringOverview, getMonitoringSummary, listSnapshots, updateAlertStatus } from '../services/monitoring.service.js';

export const getMonitoring = async (req, res, next) => {
  try {
    return ApiResponse.success(res, { overview: await getMonitoringOverview() });
  } catch (error) {
    return next(error);
  }
};

export const getMonitoringSummaryController = async (req, res, next) => {
  try {
    return ApiResponse.success(res, { summary: await getMonitoringSummary() });
  } catch (error) {
    return next(error);
  }
};

export const getMonitoringSnapshots = async (req, res, next) => {
  try {
    return ApiResponse.success(res, { snapshots: await listSnapshots(Number(req.query.limit || 30)) });
  } catch (error) {
    return next(error);
  }
};

export const patchAlertStatus = async (req, res, next) => {
  try {
    const alert = await updateAlertStatus({ id: req.params.id, status: req.body.status, userId: req.user._id });
    if (!alert) return ApiResponse.error(res, 'Alert not found', 404);
    return ApiResponse.success(res, { alert }, 'Alert status updated');
  } catch (error) {
    return next(error);
  }
};
