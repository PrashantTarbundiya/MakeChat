import { authenticate } from './auth.js';

export function optionalAuthenticate(req, res, next) {
  if (req.headers.authorization === undefined) return next();
  return authenticate(req, res, next);
}
