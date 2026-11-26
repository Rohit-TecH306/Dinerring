import { createHash, randomBytes, randomUUID } from 'node:crypto';

export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Generate a high-entropy random refresh token string.
 * @returns {string}
 */
export function generateRefreshToken() {
  return randomBytes(64).toString('hex');
}

/**
 * Hash a raw refresh token with SHA-256 (64-char hex) for database storage.
 * @param {string} rawToken
 * @returns {string}
 */
export function hashRefreshToken(rawToken) {
  return createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Generate a UUID for a new refresh-token family.
 * @returns {string}
 */
export function generateTokenFamilyId() {
  return randomUUID();
}

/**
 * Compute the expiration Date for a new refresh token (7 days from now).
 * @returns {Date}
 */
export function getRefreshTokenExpiry() {
  return new Date(Date.now() + REFRESH_TOKEN_TTL_MS);
}
