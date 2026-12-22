import mongoose from 'mongoose';

const chatSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  projectId: {type:mongoose.Schema.Types.ObjectId, default:null},
  parentId: mongoose.Schema.Types.ObjectId,
  // Unpinned rows omit this field, including existing chats.
  pinned: Boolean,
  title: { type: String, default: 'New Chat' },
  activeSkills: [String],
  enabledMcpIds: [String],
  enabledConnectorIds: [String],
  alwaysAllowedTools: [String],
  toolsEnabled: { type: Boolean, default: false },
  messages: [{
    toolCalls: [{ _id:false, source:String, toolName:String, status:String, approvalId:String, args:String, expiresAt:Date, isWrite:Boolean }],

    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
    mode: { type: String, default: 'normal' },
    webSearch: Boolean,
    thinking: { type: String },
    retryConnector: Boolean,
    thinkingMs: { type: Number, min: 0 },
    model: { type: String },
    usage: { type: new mongoose.Schema({ used:Number, limit:Number, window:Number, reply:Number, model:String, recalled:Number, summarized:Boolean },{_id:false}), default:undefined },
    filePublicId: { type: String },
    versions: [{ type: String }],
    currentVersion: { type: Number, default: 0 },
    timestamp: { type: Date, default: Date.now }
  }],
  uploadedFiles: [{
    publicId: String,
    url: String,
    type: String
  }],
  shareToken: { type: String, unique: true, sparse: true },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

chatSchema.index({userId:1,projectId:1,updatedAt:-1});
chatSchema.index({ userId: 1, updatedAt: -1, _id: -1 });
chatSchema.index({ userId: 1, pinned: -1, updatedAt: -1, _id: -1 });

export default mongoose.model('Chat', chatSchema);
