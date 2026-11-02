import express from 'express';
import {
  errorHandler,
  malformedJsonHandler,
  notFoundHandler,
} from './middleware/error-handler.js';
import { checkDatabase } from './config/prisma.js';

const app = express();

// Parse incoming JSON request bodies (up to 100kb)
app.use(express.json({ limit: '100kb' }));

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

// Error-handling middleware — must come after all routes
app.use(malformedJsonHandler);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
