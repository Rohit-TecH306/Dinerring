import { config } from '../../config/env.js';
import { REFRESH_TOKEN_TTL_MS } from '../../utils/refresh-token.js';
import {
  loginStaff,
  logoutStaff,
  rotateRefreshToken,
} from './auth.service.js';

const REFRESH_COOKIE_NAME = 'dinerring_refresh_token';

function getRefreshCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/api/v1/auth',
    maxAge: REFRESH_TOKEN_TTL_MS,
  };
}

function clearRefreshCookie(response) {
  response.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    path: '/api/v1/auth',
  });
}

export async function login(request, response) {
  const { accessToken, refreshToken, user } = await loginStaff(request.body);

  response.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());

  return response.status(200).json({
    success: true,
    data: {
      accessToken,
      user,
    },
  });
}

export async function refresh(request, response, next) {
  const rawRefreshToken = request.cookies?.[REFRESH_COOKIE_NAME];

  try {
    const { accessToken, refreshToken, user } =
      await rotateRefreshToken(rawRefreshToken);

    response.cookie(
      REFRESH_COOKIE_NAME,
      refreshToken,
      getRefreshCookieOptions()
    );

    return response.status(200).json({
      success: true,
      data: {
        accessToken,
        user,
      },
    });
  } catch (error) {
    clearRefreshCookie(response);
    return next(error);
  }
}

export async function logout(request, response) {
  const rawRefreshToken = request.cookies?.[REFRESH_COOKIE_NAME];

  await logoutStaff(rawRefreshToken);
  clearRefreshCookie(response);

  return response.status(200).json({
    success: true,
    data: {
      message: 'Logged out successfully.',
    },
  });
}

export function me(request, response) {
  return response.status(200).json({
    success: true,
    data: {
      user: request.auth,
    },
  });
}
