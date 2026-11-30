import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true, trim: true, maxlength: 12000 },
    sources: [
      {
        type: { type: String, enum: ['conversation', 'audit-log', 'system'], required: true },
        label: { type: String, required: true, maxlength: 200 },
        detail: { type: String, required: true, maxlength: 1000 }
      }
    ]
  },
  { timestamps: true, _id: true }
);

const adminConversationSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    summary: { type: String, default: '', maxlength: 4000 },
    messages: { type: [messageSchema], default: [] },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);

adminConversationSchema.index({ owner: 1, updatedAt: -1 });
adminConversationSchema.index({ owner: 1, expiresAt: 1 }, { expireAfterSeconds: 0 });
adminConversationSchema.index({ title: 'text', summary: 'text', 'messages.content': 'text' });

export const AdminConversation = mongoose.model('AdminConversation', adminConversationSchema);
