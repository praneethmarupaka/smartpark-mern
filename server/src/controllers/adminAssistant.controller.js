import { AdminConversation } from '../models/AdminConversation.model.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { answerAdminQuestion, compactConversation, sanitizeMemoryText } from '../services/adminAssistant.service.js';
import { env } from '../config/env.js';

const retentionDate = () => new Date(Date.now() + env.AI_HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000);
const owned = (id, owner) => AdminConversation.findOne({ _id: id, owner });

export const listConversations = async (req, res, next) => {
  try {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    const filter = { owner: req.user._id };
    if (req.query.search) filter.$text = { $search: req.query.search };
    const [items, total] = await Promise.all([
      AdminConversation.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit)
        .select('title summary messages updatedAt createdAt').lean(),
      AdminConversation.countDocuments(filter)
    ]);
    return ApiResponse.paginated(res, { conversations: items.map((item) => ({ ...item, recentMessages: item.messages.slice(-3), messages: undefined })) }, { page, limit, total });
  } catch (error) { return next(error); }
};

export const createConversation = async (req, res, next) => {
  try {
    const title = sanitizeMemoryText(req.body.title || 'New administrator conversation').slice(0, 120);
    const conversation = await AdminConversation.create({ owner: req.user._id, title, expiresAt: retentionDate() });
    return ApiResponse.created(res, { conversation }, 'Conversation created');
  } catch (error) { return next(error); }
};

export const getConversation = async (req, res, next) => {
  try {
    const conversation = await owned(req.params.id, req.user._id).lean();
    if (!conversation) return ApiResponse.error(res, 'Conversation not found', 404);
    return ApiResponse.success(res, { conversation });
  } catch (error) { return next(error); }
};

export const renameConversation = async (req, res, next) => {
  try {
    const conversation = await owned(req.params.id, req.user._id);
    if (!conversation) return ApiResponse.error(res, 'Conversation not found', 404);
    conversation.title = sanitizeMemoryText(req.body.title).slice(0, 120);
    await conversation.save();
    return ApiResponse.success(res, { conversation }, 'Conversation renamed');
  } catch (error) { return next(error); }
};

export const deleteConversation = async (req, res, next) => {
  try {
    const result = await AdminConversation.deleteOne({ _id: req.params.id, owner: req.user._id });
    if (!result.deletedCount) return ApiResponse.error(res, 'Conversation not found', 404);
    return ApiResponse.success(res, {}, 'Conversation deleted');
  } catch (error) { return next(error); }
};

export const askQuestion = async (req, res, next) => {
  try {
    const conversation = await owned(req.params.id, req.user._id);
    if (!conversation) return ApiResponse.error(res, 'Conversation not found', 404);
    const result = await answerAdminQuestion({ conversation, question: req.body.message });
    conversation.messages.push({ role: 'user', content: result.question });
    conversation.messages.push({ role: 'assistant', content: result.answer.content, sources: result.answer.sources });
    await compactConversation(conversation);
    conversation.expiresAt = retentionDate();
    await conversation.save();
    return ApiResponse.success(res, { conversation, answer: result.answer }, 'Question processed');
  } catch (error) { return next(error); }
};
