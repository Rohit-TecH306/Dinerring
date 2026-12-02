import 'dotenv/config';

const DEFAULT_PORT = 3000;

function parsePort(value) {
  const port = Number(value);

  if (Number.isInteger(port) && port > 0 && port < 65536) {
    return port;
  }

  return DEFAULT_PORT;
}

const env = process.env.NODE_ENV || 'development';

export const config = Object.freeze({
  env,
  isProduction: env === 'production',
  port: parsePort(process.env.PORT),
  databaseUrl: process.env.DATABASE_URL || '',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET || '',
  razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
});
