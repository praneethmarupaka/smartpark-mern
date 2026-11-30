import { body, param, query } from 'express-validator';

export const conversationIdValidator = [param('id').isMongoId().withMessage('Conversation id is invalid')];

export const createConversationValidator = [
  body('title').optional().trim().isLength({ min: 1, max: 120 }).withMessage('Title must be 1-120 characters')
];

export const renameConversationValidator = [
  ...conversationIdValidator,
  body('title').trim().isLength({ min: 1, max: 120 }).withMessage('Title must be 1-120 characters')
];

export const questionValidator = [
  ...conversationIdValidator,
  body('message').trim().notEmpty().isLength({ max: 12000 }).withMessage('Message is required and must be at most 12000 characters')
];

export const listConversationValidator = [
  query('page').optional().isInt({ min: 1, max: 100000 }),
  query('limit').optional().isInt({ min: 1, max: 50 }),
  query('search').optional().trim().isLength({ max: 100 })
];
