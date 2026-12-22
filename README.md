# RentFlow — Equipment Rental Management SaaS

Multi-tenant Equipment Rental SaaS with **Owner Mobile App** (React Native + Expo), **Super Admin Web Portal** (React + Vite + MUI), and **Node.js + Fastify + MongoDB** backend.

## Project Structure

- `backend/` — Fastify REST API (`/api/v1`), Mongoose models, strict `businessId` tenant isolation, custom RBAC, conflict-safe booking engine, and seed script.
- `owner-mobile/` — React Native (Expo) Mobile App for Rental Owners (bottom-tab navigation, 20-second booking modal, WhatsApp share, Tamil & English UI, dispatch/return inspection, equipment & customers, maintenance, reports, support).
- `admin-app/` — Responsive Super Admin Web Portal (Platform dashboard & graphs, business verification/suspension, universal category engine, subscription plans, users, support tickets, audit logs).

## Quick Start

1. **Start MongoDB & Redis** (or use local `mongod`):
   ```bash
   docker compose up -d
   ```
2. **Seed demo data**:
   ```bash
   npm run seed
   ```
3. **Run Backend, Owner Mobile App, and Super Admin Portal**:
   ```bash
   # Terminal 1 - Backend API
   npm run dev:backend   # http://localhost:4000

   # Terminal 2 - Owner Mobile App (Expo Go / Android / iOS)
   cd owner-mobile && npx expo start

   # Terminal 3 - Super Admin Web Portal
   npm run dev:admin     # http://localhost:5174
   ```

## Demo Credentials (after `npm run seed`)
- **Owner Mobile App (`owner-mobile/`):** `9876543210` / `Owner@123`
- **Super Admin Web Portal (`http://localhost:5174`):** `9000000000` / `Admin@123`

