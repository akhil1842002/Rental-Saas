import 'dotenv/config';

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/rental_saas',
  jwtSecret: process.env.JWT_SECRET || 'dev_jwt_secret_change_in_production_min_32_chars',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret_change_in_production_min_32_chars',
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:5174')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};

