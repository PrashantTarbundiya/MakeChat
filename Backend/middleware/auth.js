import 'dotenv/config';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

// Both the login routes and protected routes use this module, independent
// of the order in which the server mounts routers.
export function signSession(userId) {
  return jwt.sign({ userId: String(userId) }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '30d',
  });
}

export async function authenticate(req, res, next) {
  const token = req.headers.authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token || token.split('.').length !== 3) return res.status(401).json({ error: 'Invalid session' });
  if (!process.env.JWT_SECRET) return res.status(503).json({ error: 'Sign-in is unavailable' });

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
  if (typeof decoded.userId !== 'string' || !/^[a-f0-9]{24}$/.test(decoded.userId) || !Number.isFinite(decoded.iat))
    return res.status(401).json({ error: 'Invalid session' });

  let user;
  try {
    user = await User.findById(decoded.userId).select('passwordChangedAt').lean();
  } catch {
    // A database outage is temporary. Clients clear credentials on 401.
    res.set('X-MakeChat-Retry','before-handler');
    return res.status(503).json({ error: 'Could not check the session. Please retry.' });
  }
  if (!user || (user.passwordChangedAt && decoded.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)))
    return res.status(401).json({ error: 'Please sign in again' });

  req.userId = decoded.userId;
  next();
}
