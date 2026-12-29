import 'dotenv/config';

const nodeEnv = process.env.NODE_ENV || 'development';
const DEV_JWT_SECRET = 'dev_jwt_secret_change_in_production_min_32_chars';
const DEV_REFRESH_SECRET = 'dev_refresh_secret_change_in_production_min_32_chars';
const DEV_MONGODB_URI = 'mongodb://127.0.0.1:27017/rental_saas';

const rawMongoUri = (process.env.MONGODB_URI || '').trim();
const rawJwtSecret = (process.env.JWT_SECRET || '').trim();
const rawJwtRefreshSecret = (process.env.JWT_REFRESH_SECRET || '').trim();
const rawCorsOrigins = (process.env.CORS_ORIGINS || '').trim();

if (nodeEnv === 'production') {
  if (!rawJwtSecret || rawJwtSecret === DEV_JWT_SECRET) {
    throw new Error('Production startup aborted: JWT_SECRET must be set to a strong non-default value.');
  }
  if (!rawMongoUri || /localhost|127\.0\.0\.1/i.test(rawMongoUri)) {
    throw new Error('Production startup aborted: MONGODB_URI must be set to a non-local database URI.');
  }
  if (!rawJwtRefreshSecret || rawJwtRefreshSecret === DEV_REFRESH_SECRET) {
    console.warn('[env] WARNING: JWT_REFRESH_SECRET is not set or uses the dev default in production.');
  }
  if (!rawCorsOrigins) {
    console.warn('[env] WARNING: CORS_ORIGINS is not set in production; falling back to localhost defaults.');
  }
}

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv,
  mongodbUri: rawMongoUri || DEV_MONGODB_URI,
  jwtSecret: rawJwtSecret || DEV_JWT_SECRET,
  jwtRefreshSecret: rawJwtRefreshSecret || DEV_REFRESH_SECRET,
  corsOrigins: (rawCorsOrigins || 'http://localhost:5173,http://localhost:5174')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};

