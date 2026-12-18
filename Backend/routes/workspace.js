import { analytics } from '../services/metrics.js';
import { createHash, randomBytes } from 'node:crypto';
import User from '../models/User.js';
import UserMemory from '../models/UserMemory.js';
import { Job, taskSchema, abortJob } from '../services/jobs.js';
import express from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { Asset, Project, permitted, projectFor } from '../models/workspace.js';
import Chat from '../models/Chat.js';
const router = express.Router();
router.use(authenticate);
const id = z.string().regex(/^[a-f0-9]{24}$/);
const version = z.number().int().nonnegative();
const name = z.string().trim().min(1).max(100);
const projectFields = z.object({
  name,
  instructions: z.string().max(4000).default(''),
  reference: z.string().max(60000).default(''),
});
const assetFields = z.object({
  name,
  kind: z.enum(['artifact', 'board', 'flow']),
  language: z.string().max(32).default('text'),
  content: z.string().max(400000),
});
const route = (fn) => async (req, res) => {
  try {
    const value = await fn(req);
    if (value == null) return res.status(404).json({ error: 'Unavailable or no longer shared.' });
    res.json(value);
  } catch (e) {
    if (e instanceof z.ZodError)
      return res
        .status(400)
        .json({ error: 'Check ' + (e.issues[0].path.join('.') || 'input') + '. ' + e.issues[0].message });
    res.status(e.status || 500).json({ error: e.status ? e.message : 'Workspace request failed.' });
  }
};
function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
async function scope(req, key) {
  if (!key) return { projectId: null, owner: req.userId };
  const project = await projectFor(id.parse(key), req.userId);
  if (!project) fail(404, 'Project unavailable.');
  return { projectId: project._id };
}
async function save(Model, filter, req, fields) {
  const row = await Model.findOneAndUpdate(
    { ...filter, _id: id.parse(req.params.id), version: version.parse(req.body.version) },
    { $set: fields, $inc: { version: 1 } },
    { new: true },
  ).lean();
  if (!row) fail(409, 'This changed elsewhere. Reopen it before saving.');
  return row;
}
router.get(
  '/projects',
  route((req) =>
    Project.find(permitted(req.userId))
      .select('name owner updatedAt')
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean(),
  ),
);
router.post(
  '/projects',
  route((req) => Project.create({ ...projectFields.parse(req.body), owner: req.userId })),
);
router.get(
  '/projects/:id',
  route(async (req) => {
    const project = await projectFor(id.parse(req.params.id), req.userId);
    if (!project) return null;
    const chats = await Chat.find({ projectId: project._id, userId: req.userId })
      .sort({ updatedAt: -1 })
      .limit(100)
      .select('title updatedAt')
      .lean();
    const isOwner = String(project.owner) === String(req.userId);
    const people = isOwner
      ? await User.find({ _id: { $in: project.members } })
          .select('name')
          .lean()
      : [];
    return { ...project, members: undefined, chats, isOwner, people };
  }),
);
router.put(
  '/projects/:id',
  route((req) => save(Project, { owner: req.userId }, req, projectFields.parse(req.body))),
);
// Deleting a project ends collaboration. Keep each person's chats and files in their own library.
router.delete(
  '/projects/:id',
  route(async (req) => {
    const project = await Project.findOneAndDelete({
      _id: id.parse(req.params.id),
      owner: req.userId,
      version: version.parse(req.body?.version),
    }).lean();
    if (!project) fail(409, 'Project unavailable or changed. Refresh and try again.');
    await Promise.all([
      Chat.updateMany({ projectId: project._id }, { $set: { projectId: null } }),
      Asset.updateMany({ projectId: project._id }, { $set: { projectId: null }, $inc: { version: 1 } }),
    ]);
    return { deleted: true };
  }),
);
router.delete(
  '/assets/:id',
  route(async (req) => {
    const filter = await scope(req, req.query.projectId);
    if (filter.projectId && !(await Project.exists({ _id: filter.projectId, owner: req.userId })))
      filter.owner = req.userId;
    const result = await Asset.deleteOne({
      ...filter,
      _id: id.parse(req.params.id),
      version: version.parse(req.body?.version),
    });
    if (!result.deletedCount)
      fail(409, 'You can delete your own files or files in a project you own. Refresh if this file changed.');
    return { deleted: true };
  }),
);
router.get(
  '/assets',
  route(async (req) => {
    const filter = await scope(req, req.query.projectId);
    // Detect legacy HTML and JSON scenes without sending entire files in the library response.
    return Asset.aggregate([
      {
        $match: { ...filter, ...(filter.owner && { owner: Asset.schema.path('owner').cast(filter.owner) }) },
      },
      { $sort: { updatedAt: -1 } },
      { $limit: 100 },
      {
        $project: {
          name: 1,
          kind: 1,
          language: 1,
          version: 1,
          updatedAt: 1,
          mine: { $eq: [{ $toString: '$owner' }, String(req.userId)] },
          scene: {
            $and: [
              { $eq: ['$kind', 'artifact'] },
              {
                $or: [
                  { $in: ['$language', ['3d', 'threejs', 'molecule']] },
                  {
                    $and: [
                      { $in: ['$language', ['json', 'html', 'javascript', 'js', 'markdown', 'text']] },
                      {
                        $regexMatch: {
                          input: { $ifNull: ['$content', ''] },
                          regex:
                            /THREE\.(Scene|PerspectiveCamera)|OrbitControls|"shapes"\s*:\s*\[|"atoms"\s*:\s*\[|```3d/i,
                        },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
    ]);
  }),
);
router.get(
  '/assets/:id',
  route(async (req) =>
    Asset.findOne({ ...(await scope(req, req.query.projectId)), _id: id.parse(req.params.id) }).lean(),
  ),
);
router.post(
  '/assets',
  route(async (req) =>
    Asset.create({
      ...assetFields.parse(req.body),
      owner: req.userId,
      ...(await scope(req, req.body.projectId)),
    }),
  ),
);
router.put(
  '/assets/:id',
  route(async (req) => save(Asset, await scope(req, req.body.projectId), req, assetFields.parse(req.body))),
);
router.delete(
  '/jobs/:id',
  route(async (req) => {
    const job = await Job.findOneAndDelete({ _id: id.parse(req.params.id), owner: req.userId }).lean();
    if (!job) return null;
    if (['running', 'queued'].includes(job.status)) abortJob(job._id);
    return { deleted: true };
  }),
);
router.post(
  '/jobs',
  route(async (req) => {
    const fields = taskSchema.parse(req.body);
    if ((await Job.countDocuments({ owner: req.userId, status: { $in: ['queued', 'running'] } })) >= 3)
      fail(429, 'Wait for a task to finish.');
    return Job.create({ ...fields, owner: req.userId });
  }),
);
router.get(
  '/jobs',
  route((req) =>
    Job.find({ owner: req.userId })
      .select('prompt status activity createdAt error finishedAt')
      .sort({ createdAt: -1 })
      .limit(40)
      .lean(),
  ),
);
router.get(
  '/jobs/:id',
  route((req) =>
    Job.findOne({ _id: id.parse(req.params.id), owner: req.userId })
      .select('-lease')
      .lean(),
  ),
);
router.post(
  '/jobs/:id/cancel',
  route(async (req) => {
    const row = await Job.findOneAndUpdate(
      { _id: id.parse(req.params.id), owner: req.userId, status: { $in: ['queued', 'running'] } },
      { $set: { status: 'cancelled', finishedAt: new Date() } },
      { new: true },
    ).lean();
    if (row) abortJob(row._id);
    return row;
  }),
);
router.get(
  '/brain',
  route(async (req) => {
    const access = await scope(req, req.query.projectId);
    const chats = await Chat.find({ userId: req.userId, projectId: access.projectId })
      .sort({ updatedAt: -1 })
      .limit(24)
      .select({ title: 1, messages: { $slice: -5 } })
      .lean();
    const docs = await Asset.find({ ...access, kind: 'artifact' })
      .sort({ updatedAt: -1 })
      .limit(16)
      .select('name content')
      .lean();
    const memories = access.projectId
      ? null
      : await UserMemory.findOne({ userId: req.userId }, { memories: { $slice: -12 } }).lean();
    return [
      ...chats.map((c) => ({
        _id: c._id,
        kind: 'chat',
        title: c.title,
        text: c.messages
          .filter((m) => m.role === 'user')
          .map((m) => m.content.slice(0, 380))
          .join(' ')
          .slice(0, 900),
      })),
      ...docs.map((d) => ({ _id: d._id, kind: 'artifact', title: d.name, text: d.content.slice(0, 900) })),
      ...(memories?.memories || []).map((m) => ({
        _id: 'memory-' + hash(m),
        kind: 'memory',
        title: m.slice(0, 40),
        text: m.slice(0, 900),
      })),
    ];
  }),
);
const hash = (code) => createHash('sha256').update(code).digest('hex');
router.delete(
  '/memories/:id',
  route(async (req) => {
    const row = await UserMemory.findOne({ userId: req.userId }, { memories: { $slice: -12 } }).lean();
    const memory = row?.memories.find((m) => 'memory-' + hash(m) === req.params.id);
    if (memory === undefined) return null;
    const result = await UserMemory.updateOne(
      { userId: req.userId, memories: memory },
      { $pull: { memories: memory } },
    );
    return result.modifiedCount ? { deleted: true } : null;
  }),
);
router.post(
  '/projects/:id/invite',
  route(async (req) => {
    const code = randomBytes(24).toString('hex');
    const result = await Project.updateOne(
      { _id: id.parse(req.params.id), owner: req.userId },
      req.body.revoke
        ? { $unset: { inviteHash: 1, inviteExpires: 1 } }
        : { $set: { inviteHash: hash(code), inviteExpires: new Date(Date.now() + 86400000) } },
    );
    return result.matchedCount ? { code: req.body.revoke ? '' : code } : null;
  }),
);
router.post(
  '/join',
  route(async (req) => {
    const code = z
      .string()
      .regex(/^[\da-f]{48}$/)
      .parse(req.body.code);
    return Project.findOneAndUpdate(
      {
        inviteHash: hash(code),
        inviteExpires: { $gt: new Date() },
        owner: { $ne: req.userId },
        members: { $ne: req.userId },
      },
      { $addToSet: { members: req.userId }, $unset: { inviteHash: 1, inviteExpires: 1 } },
      { new: true },
    )
      .select('name')
      .lean();
  }),
);
router.post(
  '/projects/:id/remove',
  route(async (req) => {
    const result = await Project.updateOne(
      { _id: id.parse(req.params.id), owner: req.userId },
      { $pull: { members: id.parse(req.body.member) } },
    );
    return result.matchedCount ? { ok: true } : null;
  }),
);
router.get(
  '/analytics',
  route((req) =>
    analytics(
      req.userId,
      z.coerce
        .number()
        .int()
        .min(1)
        .max(90)
        .parse(req.query.days || 30),
    ),
  ),
);
export default router;
