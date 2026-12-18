import 'dotenv/config';
import {startJobs} from './services/jobs.js';
import workspace from './routes/workspace.js';

import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import extensions from './routes/extensions.js';
import hostedMcp from './routes/hostedMcp.js';
import rateLimit from 'express-rate-limit';
import authRoutes from './routes/auth.js';
import chatRoutes from './routes/chat.js';
import memoryRoutes from './routes/memory.js';
import uploadRoutes from './routes/upload.js';
import usageRoutes from './routes/usage.js';

connectDB().then(startJobs);

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 8000;

const normalizeOrigin = (url) => (url || '').trim().replace(/\/+$/, '');
const envOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'https://make-chat.vercel.app',
  ...envOrigins
]);

const isOriginAllowed = (origin) => {
  if (!origin) return true; // allow non-browser clients / health checks
  const normalized = normalizeOrigin(origin);
  if (allowedOrigins.has(normalized)) return true;
  // Allow Vercel preview deployments for make-chat
  if (/^https:\/\/make-chat(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(normalized)) return true;
  return false;
};

const corsOptions = {
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    console.warn(`[CORS] Blocked origin: ${origin}`);
    return callback(null, false);
  },
  exposedHeaders: ['X-MakeChat-Retry'],
  credentials: true,
  methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  optionsSuccessStatus: 204
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Embedder-Policy', 'unsafe-none');
  next();
});
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

app.get('/health', (req, res) => {
  res.set('Cache-Control','no-store').status(200).json({
    status: mongoose.connection.readyState === 1 ? 'ok' : 'connecting',
    dbConnected: mongoose.connection.readyState === 1,
    uptime: Math.floor(process.uptime())
  });
});

// Safe to retry even for a new chat because no handler has run.
app.use(['/api/chat','/api/extensions','/api/workspace'], (req, res, next) => {
  if (mongoose.connection.readyState === 1) return next();
  res.set('X-MakeChat-Retry','before-handler').set('Retry-After','2')
    .status(503).json({error:'Chat storage is connecting. Please retry shortly.'});
});

const extensionLimit = rateLimit({ windowMs:60000, limit:120, standardHeaders:true, legacyHeaders:false });
app.use('/api/workspace',extensionLimit,workspace);
app.use('/api/extensions', extensionLimit, extensions);
app.use('/api/mcp/hosted', extensionLimit, hostedMcp);
// Avoid blocking health, history and authentication on document and media SDK imports.
app.use('/api/ai', (req, res, next) => {
  import('./routes/ai.js').then(({ default: router }) => router(req, res, next)).catch(next);
});
app.use('/api/auth', authRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/memory', memoryRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/usage', usageRoutes);

app.get('/', (req, res) => {
  res.json({ message: 'AI Backend Server Running' });
});

app.use((err, req, res, next) => {
  console.error('[Server Error]', err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal Server Error'
  });
});

process.on('unhandledRejection', (reason) => {
  console.error('[Unhandled Rejection]', reason);
});

process.on('uncaughtException', (err) => {
  console.error('[Uncaught Exception]', err);
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
}).on('error', error => {
  console.error('Could not start MakeChat on port', PORT, error.code);
  process.exit(1);
});
