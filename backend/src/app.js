import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { config } from './config/env.js';
import {
  errorHandler,
  malformedJsonHandler,
  notFoundHandler,
} from './middleware/error-handler.js';
import { checkDatabase } from './config/prisma.js';
import authRouter from './modules/auth/auth.routes.js';
import restaurantsRouter from './modules/restaurants/restaurants.routes.js';
import staffRouter from './modules/staff/staff.routes.js';
import { qrRouter, tablesRouter } from './modules/tables/tables.routes.js';
import { guestVisitsRouter, staffVisitsRouter } from './modules/visits/visits.routes.js';
import { guestMenuRouter, staffMenuRouter } from './modules/menu/menu.routes.js';
import ordersRouter from './modules/orders/orders.routes.js';
import kitchenRouter from './modules/kitchen/kitchen.routes.js';
import {
  guestServiceRequestsRouter,
  staffServiceRequestsRouter,
} from './modules/service-requests/service-requests.routes.js';
import billingRouter from './modules/billing/billing.routes.js';
import {
  paymentsRouter,
  razorpayWebhookRouter,
} from './modules/payments/payments.routes.js';
import gamesRouter from './modules/games/games.routes.js';

const app = express();

// Security headers
app.use(helmet());

// Strict CORS policy for the configured frontend origin
app.use(
  cors({
    origin: config.corsOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Global rate limiter across API routes
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please try again later.',
    },
  },
});

app.use(globalLimiter);

// Parse incoming JSON request bodies (up to 100kb) and capture rawBody for webhooks
app.use(
  express.json({
    limit: '100kb',
    verify: (request, response, buffer) => {
      request.rawBody = buffer;
    },
  })
);
app.use(cookieParser());

// Root endpoint
app.get('/', function (request, response) {
  response.status(200).json({
    success: true,
    data: {
      service: 'dinerring-backend',
      status: 'ok',
    },
  });
});

// Health-check endpoint
app.get('/health', function (request, response) {
  response.status(200).json({
    success: true,
    data: {
      status: 'ok',
    },
  });
});

// Check that the backend can execute a real PostgreSQL query.
app.get('/health/database', async function (request, response) {
  try {
    await checkDatabase();

    response.status(200).json({
      success: true,
      data: {
        status: 'ok',
        database: 'ok',
      },
    });
  } catch (error) {
    response.status(503).json({
      success: false,
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database is unavailable.',
      },
    });
  }
});

// API v1 routes
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/restaurants', restaurantsRouter);
app.use('/api/v1/restaurants/:restaurantId/staff', staffRouter);
app.use('/api/v1/restaurants/:restaurantId/branches/:branchId/tables', tablesRouter);
app.use('/api/v1/restaurants/:restaurantId/branches/:branchId', staffVisitsRouter);
app.use('/api/v1/restaurants/:restaurantId/branches/:branchId/menu', staffMenuRouter);
app.use('/api/v1/restaurants/:restaurantId/branches/:branchId/kitchen', kitchenRouter);
app.use(
  '/api/v1/restaurants/:restaurantId/branches/:branchId/service-requests',
  staffServiceRequestsRouter
);
app.use('/api/v1/qr', qrRouter);
app.use('/api/v1/visits', guestVisitsRouter);
app.use('/api/v1/menu', guestMenuRouter);
app.use('/api/v1/orders', ordersRouter);
app.use('/api/v1/service-requests', guestServiceRequestsRouter);
app.use('/api/v1/billing', billingRouter);
app.use('/api/v1/payments', paymentsRouter);
app.use('/api/v1/webhooks/razorpay', razorpayWebhookRouter);
app.use('/api/v1/games', gamesRouter);

// Error-handling middleware — must come after all routes
app.use(malformedJsonHandler);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
