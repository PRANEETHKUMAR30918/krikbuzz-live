import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, originalHex] = storedHash.split(':');
  const candidate = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (candidate.length !== original.length) return false;
  return crypto.timingSafeEqual(candidate, original);
}

export function sanitizeUser(userRow) {
  if (!userRow) return null;
  return {
    id: userRow.id,
    email: userRow.email,
    name: userRow.name,
    role: userRow.role,
    createdAt: userRow.created_at,
  };
}

export function signToken(user, config) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn, algorithm: 'HS256' }
  );
}

export function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

export function createAuthMiddleware({ db, config }) {
  function resolveUser(req) {
    const token = extractBearerToken(req);
    if (!token) return null;
    try {
      const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
      const user = db.getUserById(payload.sub);
      if (!user) return null;
      return sanitizeUser(user);
    } catch {
      return null;
    }
  }

  function optionalAuth(req, _res, next) {
    req.user = resolveUser(req);
    next();
  }

  function requireAuth(req, res, next) {
    const user = resolveUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    req.user = user;
    next();
  }

  function requireRole(role) {
    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }
      if (req.user.role !== role) {
        return res.status(403).json({ error: `Forbidden: requires ${role} role` });
      }
      next();
    };
  }

  return { optionalAuth, requireAuth, requireRole };
}
