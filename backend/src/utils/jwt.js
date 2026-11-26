import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

const JWT_ALGORITHM = 'HS256';
const ACCESS_TOKEN_EXPIRY = '15m';
const JWT_ISSUER = 'dinerring-api';
const JWT_AUDIENCE = 'dinerring-staff';

function getJwtSecret() {
  if (!config.jwtSecret) {
    throw new Error('JWT_SECRET is not configured.');
  }

  return config.jwtSecret;
}

/**
 * Sign a short-lived HS256 access JWT for an authenticated staff user.
 * @param {{ userId: string, email: string }} payload
 * @returns {string}
 */
export function signAccessToken({ userId, email }) {
  return jwt.sign({ email }, getJwtSecret(), {
    algorithm: JWT_ALGORITHM,
    subject: userId,
    expiresIn: ACCESS_TOKEN_EXPIRY,
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
}

/**
 * Verify an access JWT and return its decoded claims.
 * @param {string} token
 * @returns {import('jsonwebtoken').JwtPayload}
 */
export function verifyAccessToken(token) {
  return jwt.verify(token, getJwtSecret(), {
    algorithms: [JWT_ALGORITHM],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });
}
