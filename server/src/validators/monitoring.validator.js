import { body, param, query } from 'express-validator';

export const monitoringQueryValidator = [
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be between 1 and 100')
];

export const alertStatusValidator = [
  param('id').isMongoId().withMessage('Alert id is invalid'),
  body('status').isIn(['ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED']).withMessage('Invalid alert status')
];
