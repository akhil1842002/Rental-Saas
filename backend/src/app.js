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
import { attendanceRoutes } from './routes/attendance.routes.js';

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

  app.get('/privacy-policy', async (_req, reply) => {
    reply.type('text/html; charset=utf-8').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Privacy Policy — RentFlow Owner</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 760px; margin: 40px auto; padding: 0 20px; color: #0F172A; line-height: 1.65; }
    h1 { color: #4F46E5; margin-bottom: 4px; }
    h2 { margin-top: 28px; color: #1E293B; }
    .muted { color: #64748B; font-size: 14px; }
  </style>
</head>
<body>
  <h1>Privacy Policy</h1>
  <p class="muted">RentFlow Owner • Effective Date: December 2026</p>
  <p>RentFlow ("we", "our", "us") provides equipment rental management software for rental business owners and their staff.</p>
  <h2>1. Information We Collect</h2>
  <ul>
    <li><strong>Account &amp; Business Details:</strong> Name, phone number, email address (optional), business name, branch locations, and staff roles.</li>
    <li><strong>Operational Records:</strong> Equipment inventory, customer contact details entered by you, rental bookings, invoices, payments, and maintenance logs.</li>
    <li><strong>Device Permissions:</strong> Push notification tokens (for booking/due reminders) and file/document access when importing CSVs or exporting PDF invoices.</li>
  </ul>
  <h2>2. How We Use Information</h2>
  <p>Your data is used strictly to operate your rental business workspace, sync records across your authorized team members, generate PDF invoices, and deliver operational reminders. We do not sell your personal or customer data to third parties.</p>
  <h2>3. Data Security &amp; Retention</h2>
  <p>All API traffic is encrypted via HTTPS/TLS and isolated per business tenant. Data is retained as long as your account remains active or until you request deletion.</p>
  <h2>4. Account &amp; Data Deletion</h2>
  <p>You may request complete deletion of your account and business data at any time by following our <a href="/account-deletion">Account Deletion instructions</a>.</p>
  <h2>5. Contact</h2>
  <p>For privacy questions, please raise a ticket in the app under <strong>More → Support</strong> or contact the RentFlow support team.</p>
</body>
</html>`);
  });

  app.get('/account-deletion', async (_req, reply) => {
    reply.type('text/html; charset=utf-8').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Account Deletion — RentFlow Owner</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 760px; margin: 40px auto; padding: 0 20px; color: #0F172A; line-height: 1.65; }
    h1 { color: #4F46E5; margin-bottom: 4px; }
    .box { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 12px; padding: 18px; margin-top: 20px; }
  </style>
</head>
<body>
  <h1>Account &amp; Data Deletion</h1>
  <p>RentFlow Owner users can request permanent deletion of their account and associated business records at any time.</p>
  <div class="box">
    <h3>How to Request Deletion</h3>
    <ol>
      <li>Open the <strong>RentFlow Owner</strong> app and log in to your account.</li>
      <li>Go to <strong>More → Support → Raise Support Ticket</strong>.</li>
      <li>Select category <strong>Other</strong> and submit a ticket with subject <strong>"Delete My Account"</strong> and your registered mobile number.</li>
    </ol>
    <p>Once verified, your user account, business profile, equipment, customer records, and booking history will be permanently deleted within 7 business days (excluding records required by law).</p>
  </div>
</body>
</html>`);
  });

  app.get('/terms', async (_req, reply) => {
    reply.type('text/html; charset=utf-8').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Terms &amp; Conditions — RentFlow Owner</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 760px; margin: 40px auto; padding: 0 20px; color: #0F172A; line-height: 1.65; }
    h1 { color: #4F46E5; margin-bottom: 4px; }
    h2 { margin-top: 26px; color: #1E293B; }
    .muted { color: #64748B; font-size: 14px; }
  </style>
</head>
<body>
  <h1>Terms &amp; Conditions</h1>
  <p class="muted">RentFlow Owner • Effective Date: December 2026</p>
  <p>By using RentFlow ("Service"), you agree to these Terms &amp; Conditions.</p>
  <h2>1. Software Service Only</h2>
  <p>RentFlow provides digital management tools for equipment inventory, bookings, invoicing, and team tracking. RentFlow is not a party to rental agreements between you and your customers and is not liable for physical equipment damage, loss, or payment disputes.</p>
  <h2>2. Accounts &amp; Team Access</h2>
  <p>You are responsible for maintaining the confidentiality of your login credentials and managing permissions for staff members added to your business workspace.</p>
  <h2>3. Free Trial &amp; Subscriptions</h2>
  <p>New businesses may receive a limited-time Free Trial. Once a trial or paid plan expires, creating new bookings or adding new resources is paused until you renew or upgrade in <strong>More → Subscription</strong>. Existing records remain accessible.</p>
  <h2>4. Acceptable Use</h2>
  <p>You agree not to misuse, reverse-engineer, or attempt unauthorized access to other businesses' data on the platform.</p>
  <h2>5. Contact</h2>
  <p>For billing, refunds, or support inquiries, please submit a ticket via <strong>More → Support</strong> inside the app.</p>
</body>
</html>`);
  });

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
      await v1.register(attendanceRoutes);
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

