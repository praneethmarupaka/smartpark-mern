import { Router } from 'express';
import {
  getAdminDashboard,
  getPendingParkings,
  updateVerification,
  updateStatus,
  getReports,
  updateReport,
  getCoverageStats,
  getAuditLogs,
  getUsers,
  toggleUserStatus
} from '../controllers/admin.controller.js';
import {
  previewImport,
  commitImport,
  getImportHistory
} from '../controllers/import.controller.js';
import { getParkings } from '../controllers/parking.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requireRole } from '../middleware/role.middleware.js';
import { apiLimiter } from '../middleware/rateLimiter.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  listConversations,
  createConversation,
  getConversation,
  renameConversation,
  deleteConversation,
  askQuestion
} from '../controllers/adminAssistant.controller.js';
import {
  conversationIdValidator,
  createConversationValidator,
  renameConversationValidator,
  questionValidator,
  listConversationValidator
} from '../validators/adminAssistant.validator.js';
import { getMonitoring, getMonitoringSummaryController, getMonitoringSnapshots, patchAlertStatus } from '../controllers/monitoring.controller.js';
import { alertStatusValidator, monitoringQueryValidator } from '../validators/monitoring.validator.js';

const router = Router();

// Protect all admin endpoints with strict authentication and role check
router.use(authenticate, requireRole('ADMIN'));

router.get('/dashboard', getAdminDashboard);
router.get('/parking', getParkings);
router.get('/parking/pending', getPendingParkings);
router.patch('/parking/:id/verification', updateVerification);
router.patch('/parking/:id/status', updateStatus);

router.get('/reports', getReports);
router.patch('/reports/:id', updateReport);

router.post('/import/preview', previewImport);
router.post('/import/commit', commitImport);
router.get('/imports', getImportHistory);

router.get('/coverage', getCoverageStats);
router.get('/audit-logs', getAuditLogs);

router.get('/users', getUsers);
router.patch('/users/:id/status', toggleUserStatus);

router.get('/assistant/conversations', apiLimiter, listConversationValidator, validate, listConversations);
router.post('/assistant/conversations', apiLimiter, createConversationValidator, validate, createConversation);
router.get('/assistant/conversations/:id', apiLimiter, conversationIdValidator, validate, getConversation);
router.patch('/assistant/conversations/:id', apiLimiter, renameConversationValidator, validate, renameConversation);
router.delete('/assistant/conversations/:id', apiLimiter, conversationIdValidator, validate, deleteConversation);
router.post('/assistant/conversations/:id/messages', apiLimiter, questionValidator, validate, askQuestion);
router.get('/monitoring', apiLimiter, getMonitoring);
router.get('/monitoring/summary', apiLimiter, getMonitoringSummaryController);
router.get('/monitoring/snapshots', apiLimiter, monitoringQueryValidator, validate, getMonitoringSnapshots);
router.patch('/monitoring/alerts/:id', apiLimiter, alertStatusValidator, validate, patchAlertStatus);

export default router;
