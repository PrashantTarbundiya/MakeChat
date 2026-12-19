import { chatPreferences } from '../services/chatPreferences.js';
import {projectFor} from '../models/workspace.js';
import express from 'express';
import crypto from 'crypto';
import { historyPage, historyResult, historyOrder } from '../utils/chatHistory.js';
import Chat from '../models/Chat.js';
import { authenticate } from '../middleware/auth.js';
import { deleteFromCloudinary } from '../utils/uploadToCloudinary.js';

const router = express.Router();

// Persist only this user's pins when creating a conversation. Never inherit tool grants or variable values.
function initialPreferences(req, res, next) {
  try {
    if (req.body?.extensions !== undefined) res.locals.pins = chatPreferences(req.body.extensions);
    next();
  } catch {
    res.status(400).json({ error: 'Invalid chat preferences' });
  }
}

router.get('/history', authenticate, async (req, res) => {
  try {
    const page = historyPage(req.userId, req.query);
    if (!page) return res.status(400).json({ error: 'Invalid history query' });
    const query = Chat.find(page.filter).sort(historyOrder).select('title createdAt updatedAt projectId pinned').lean();
    // Older clients expect the complete array when no pagination parameters are sent.
    if (!Object.keys(req.query).length) return res.json(await query);
    const rows = await query.limit(page.size + 1);
    res.json(historyResult(rows, page.size));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/:chatId', authenticate, async (req, res) => {
  try {
    const chat = await Chat.findOne({ _id: req.params.chatId, userId: req.userId }).lean();
    if (!chat) {
      return res.status(404).json({ error: 'Chat not found' });
    }
    res.json(chat);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/save', authenticate, initialPreferences, async (req, res) => {
  try {
    const { chatId, messages, title, uploadedFile } = req.body;
    
    if (chatId && (typeof chatId !== 'string' || !/^[a-f0-9]{24}$/.test(chatId))) return res.sendStatus(400);
    if (chatId) {
      const updateData = { $set: { messages, updatedAt: new Date() } };
      if (title !== undefined) updateData.$set.title = title;
      if (uploadedFile) {
        updateData.$push = { uploadedFiles: uploadedFile };
      }
      const query = Chat.findOneAndUpdate(
        { _id: chatId, userId: req.userId },
        updateData,
        { new: true }
      );
      if (req.query.summary === '1') query.select('title createdAt updatedAt');
      const chat = await query.lean();
      if (!chat) return res.status(404).json({ error: 'Chat not found' });
      return res.json(chat);
    }
    
    const { projectId, parentId } = req.body;
    if (projectId && (!/^[a-f0-9]{24}$/.test(projectId) || typeof projectId!=='string' || !await projectFor(projectId,req.userId))) return res.sendStatus(404);
    if (parentId && (typeof parentId!=='string' || !/^[a-f0-9]{24}$/.test(parentId) || !await Chat.exists({_id:parentId,userId:req.userId}))) return res.sendStatus(404);
    const chat = new Chat({
      ...res.locals.pins,
      projectId:projectId||null,parentId:parentId||undefined,
      userId: req.userId,
      messages,
      title: title || messages[0]?.content.slice(0, 50) || 'New Chat',
      uploadedFiles: uploadedFile ? [uploadedFile] : []
    });
    await chat.save();
    if (req.query.summary === '1') {
      const { _id, title, createdAt, updatedAt } = chat;
      return res.json({ _id, title, createdAt, updatedAt });
    }
    res.json(chat);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update organization independently of streamed message saves. Do not bump recency.
router.put('/:chatId/organization', authenticate, async (req, res) => {
  try {
    const { chatId } = req.params;
    const { pinned, projectId } = req.body || {};
    const validId = value => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);
    if (!validId(chatId) || (pinned === undefined) === (projectId === undefined)) {
      return res.status(400).json({ error: 'Choose one chat action.' });
    }
    let update;
    if (pinned !== undefined) {
      if (typeof pinned !== 'boolean') return res.sendStatus(400);
      update = pinned ? { $set: { pinned: true } } : { $unset: { pinned: 1 } };
    } else {
      if (projectId !== null) {
        if (!validId(projectId)) return res.sendStatus(400);
        if (!await projectFor(projectId, req.userId)) return res.sendStatus(404);
      }
      update = { $set: { projectId } };
    }
    const chat = await Chat.findOneAndUpdate(
      { _id: chatId, userId: req.userId }, update, { new: true },
    ).select('projectId pinned').lean();
    if (!chat) return res.sendStatus(404);
    res.json({ _id: chat._id, pinned: !!chat.pinned, projectId: chat.projectId ?? null });
  } catch {
    res.status(500).json({ error: 'Could not update this chat.' });
  }
});

router.put('/:chatId/rename', authenticate, async (req, res) => {
  try {
    const chat = await Chat.findOneAndUpdate(
      { _id: req.params.chatId, userId: req.userId },
      { title: req.body.title },
      { new: true }
    ).select('title createdAt updatedAt').lean();
    if (!chat) return res.status(404).json({ error: 'Chat not found' });
    res.json(chat);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/:chatId/share', authenticate, async (req, res) => {
  try {
    const chat = await Chat.findOne({ _id: req.params.chatId, userId: req.userId });
    if (!chat) return res.status(404).json({ error: 'Chat not found' });
    
    if (!chat.shareToken) {
      chat.shareToken = crypto.randomBytes(16).toString('hex');
      await chat.save();
    }
    res.json({ shareToken: chat.shareToken });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/shared/:shareToken', async (req, res) => {
  try {
    const chat = await Chat.findOne({ shareToken: req.params.shareToken }).select('title messages.role messages.content messages.mode messages.model messages.thinking messages.versions messages.currentVersion messages.timestamp createdAt updatedAt').lean();
    if (!chat) return res.status(404).json({ error: 'Chat not found' });
    res.json(chat);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/shared/:shareToken/fork', authenticate, initialPreferences, async (req, res) => {
  try {
    const originalChat = await Chat.findOne({ shareToken: req.params.shareToken });
    if (!originalChat) return res.status(404).json({ error: 'Chat not found' });
    
    const newChat = new Chat({
      ...res.locals.pins,
      userId: req.userId,
      title: originalChat.title + ' (Copy)',
      messages: originalChat.messages.map(({ role,content,mode,thinking,versions,currentVersion,model,timestamp }) =>
        ({ role,content,mode,thinking,versions,currentVersion,model,timestamp })),
      uploadedFiles: originalChat.uploadedFiles
    });
    await newChat.save();
    res.json(newChat);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/:chatId', authenticate, async (req, res) => {
  try {
    const chat = await Chat.findOne({ _id: req.params.chatId, userId: req.userId });
    if (chat) {
      // Delete files from uploadedFiles array
      if (chat.uploadedFiles) {
        for (const file of chat.uploadedFiles) {
          try {
            await deleteFromCloudinary(file.publicId);
          } catch (e) {
            console.error('Failed to delete file:', e);
          }
        }
      }
      // Extract and delete files from message content
      if (chat.messages) {
        for (const msg of chat.messages) {
            // Check for image markdown specifically
            const imgMatch = msg.content.match(/!\[.*?\]\((https:\/\/res\.cloudinary\.com\/[^)]+)\)/);
            if (imgMatch) {
              const publicId = imgMatch[1].split('/').slice(-2).join('/').split('.')[0];
              try {
                await deleteFromCloudinary(publicId, 'image');
              } catch (e) {
                console.error('Failed to delete image:', e);
              }
            }
            
            // Check for generated document downloads
            const jsonRegex = /\[FILE_DOWNLOAD:\s*(\{.*?\})\s*\]/g;
            let fileMatch;
            while ((fileMatch = jsonRegex.exec(msg.content)) !== null) {
              try {
                const parsed = JSON.parse(fileMatch[1]);
                if (parsed.url && parsed.url.includes('res.cloudinary.com')) {
                  const urlParts = parsed.url.split('/upload/');
                  if (urlParts.length > 1) {
                    const postVersion = urlParts[1];
                    const publicId = postVersion.split('/').slice(1).join('/');
                    await deleteFromCloudinary(publicId, 'raw');
                  }
                }
              } catch (e) {
                console.error('Failed to parse or delete generated file:', e);
              }
            }
        }
      }
    }
    await Chat.findOneAndDelete({ _id: req.params.chatId, userId: req.userId });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
