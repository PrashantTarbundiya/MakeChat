import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const id = Schema.Types.ObjectId;
const project = new Schema(
  {
    owner: { type: id, required: true, index: true },
    members: [id],
    name: { type: String, required: true },
    instructions: String,
    reference: String,
    inviteHash: { type: String, select: false },
    inviteExpires: Date,
    version: { type: Number, default: 0 },
  },
  { timestamps: true },
);
project.index({ members: 1 });
export const Project = model('Project', project);
const asset = new Schema(
  {
    owner: { type: id, required: true },
    projectId: { type: id, default: null },
    name: { type: String, required: true },
    kind: { type: String, enum: ['artifact', 'board', 'flow'], required: true },
    language: String,
    content: String,
    version: { type: Number, default: 0 },
  },
  { timestamps: true },
);
asset.index({ projectId: 1, owner: 1, updatedAt: -1 });
export const Asset = model('Asset', asset);
export function permitted(userId) {
  return { $or: [{ owner: userId }, { members: userId }] };
}
export function projectFor(id, userId) {
  return Project.findOne({ _id: id, ...permitted(userId) }).lean();
}
