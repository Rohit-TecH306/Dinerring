import app from './app.js';
import { config } from './config/env.js';
import {
  connectDatabase,
  disconnectDatabase,
} from './config/prisma.js';

async function startServer() {
  try {
    await connectDatabase();
  } catch (error) {
    console.error('Failed to connect to the PostgreSQL database.');

    try {
      await disconnectDatabase();
    } catch (disconnectError) {
      console.error('Failed to close the database connection.');
    }

    process.exitCode = 1;
    return;
  }

  // Start the Express application after the database is connected.
  const server = app.listen(config.port, function () {
    console.log(`http://localhost:${config.port}`);
  });

  // Graceful shutdown: close HTTP and database connections.
  let isShuttingDown = false;

  async function shutdown(signal) {
    if (isShuttingDown) {
      return;
    }

    isShuttingDown = true;
    console.log(`Received ${signal}; shutting down.`);

    server.close(async function (error) {
      if (error) {
        console.error('Failed to close HTTP server:', error.message);
        process.exitCode = 1;
      }

      try {
        await disconnectDatabase();
      } catch (disconnectError) {
        console.error('Failed to close the database connection.');
        process.exitCode = 1;
      }
    });
  }

  process.once('SIGINT', function () {
    shutdown('SIGINT');
  });
  process.once('SIGTERM', function () {
    shutdown('SIGTERM');
  });

  // Handle startup errors, such as when the port is already in use.
  server.on('error', function (error) {
    console.error('HTTP server error:', error.message);
    process.exitCode = 1;
  });
}

startServer().catch(function () {
  console.error('Failed to start the backend.');
  process.exitCode = 1;
});
