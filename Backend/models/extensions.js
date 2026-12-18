import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const owner = { type: Schema.Types.ObjectId, ref: 'User', required: true };
const mixed = Schema.Types.Mixed;
const options = { timestamps: true, minimize: false };
function collection(name, fields, unique) {
  const schema = new Schema({ userId: owner, ...fields }, options);
  schema.index({ userId: 1, ...unique }, { unique: true });
  return model(name, schema);
}
export const Skill = collection(
  'Skill',
  {
    slug: String,
    data: mixed,
    versions: [mixed],
  },
  { slug: 1 },
);

const fields = {
  name: String,
  kind: String,
  provider: String,
  config: mixed,
  enabled: Boolean,
  policy: String,
  disabledTools: [String],
  catalog: mixed,
  encrypted: { type: String, select: false },
  refreshUntil: { type: Date, select: false },
  revision: { type: Number, default: 1 },
  hasSecret: Boolean,
  status: String,
  lastSyncedAt: Date,
};
export const Connector = collection('Connector', fields, { name: 1 });
export const McpServer = collection(
  'McpServer',
  {
    ...fields,
    tokenHash: { type: String, select: false },
    exposed: Boolean,
  },
  { name: 1 },
);

const temporary = {
  userId: owner,
  payload: { type: String, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
};
export const PendingToolApproval = model(
  'PendingToolApproval',
  new Schema({
    ...temporary,
    chatId: { type: Schema.Types.ObjectId, required: true },
  }),
);
export const OAuthAttempt = model(
  'OAuthAttempt',
  new Schema({
    ...temporary,
    state: { type: String, unique: true },
  }),
);
const log = new Schema({
  userId: owner,
  chatId: Schema.Types.ObjectId,
  sourceName: String,
  toolName: String,
  status: String,
  durationMs: Number,
  createdAt: { type: Date, default: Date.now, expires: 604800 },
});
log.index({ userId: 1, createdAt: -1 });
export const ToolExecutionLog = model('ToolExecutionLog', log);
