import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { ZodError } from 'zod';
import { env } from './config/env.js';
import { AppError } from './utils/errors.js';
import { authRoutes } from './routes/auth.routes.js';
import { ownerDashboardRoutes } from './routes/owner.dashboard.routes.js';
import { equipmentRoutes } from './routes/equipment.routes.js';
import { customerRoutes } from './routes/customer.routes.js';
import { bookingRoutes } from './routes/booking.routes.js';
import { financeRoutes } from './routes/finance.routes.js';
import { teamRoutes } from './routes/team.routes.js';
import { adminRoutes } from './routes/admin.routes.js';
import { maintenanceRoutes } from './routes/maintenance.routes.js';
import { branchRoutes } from './routes/branch.routes.js';
import { reportsRoutes } from './routes/reports.routes.js';

export async function buildApp() {
  const app = Fastify({ logger: env.nodeEnv !== 'test' });

  await app.register(cors, {
    origin: env.corsOrigins,
    credentials: true,
  });
  await app.register(helmet);
  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
  });

  app.get('/', async () => ({ status: 'ok', service: 'rental-saas-api' }));
  app.get('/health', async () => ({ status: 'ok', service: 'rental-saas-api' }));

  app.register(
    async function apiV1(v1) {
      await v1.register(authRoutes);
      await v1.register(ownerDashboardRoutes);
      await v1.register(equipmentRoutes);
      await v1.register(customerRoutes);
      await v1.register(bookingRoutes);
      await v1.register(financeRoutes);
      await v1.register(teamRoutes);
      await v1.register(maintenanceRoutes);
      await v1.register(branchRoutes);
      await v1.register(reportsRoutes);
      await v1.register(adminRoutes);
    },
    { prefix: '/api/v1' }
  );

  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: 'Validation failed',
        code: 'VALIDATION_ERROR',
        details: error.issues,
      });
    }
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({
        error: error.message,
        code: error.code,
      });
    }
    if (error?.code === 11000) {
      return reply.code(409).send({
        error: 'Duplicate record already exists',
        code: 'DUPLICATE_KEY',
      });
    }
    app.log.error(error);
    return reply.code(500).send({
      error: 'Internal server error',
      code: 'INTERNAL_ERROR',
    });
  });

  return app;
}

