import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { User } from '../models/User.js';

function parseArgs(argv) {
  let user = '';
  let password = '';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--user' && i + 1 < argv.length) {
      user = argv[++i];
    } else if (arg.startsWith('--user=')) {
      user = arg.slice('--user='.length);
    } else if (arg === '--password' && i + 1 < argv.length) {
      password = argv[++i];
    } else if (arg.startsWith('--password=')) {
      password = arg.slice('--password='.length);
    }
  }
  return { user: user.trim(), password };
}

async function run() {
  const { user: identifier, password } = parseArgs(process.argv.slice(2));
  if (!identifier || !password) {
    console.error('Usage: node src/scripts/reset-admin-password.js --user <phoneOrEmail> --password <newPassword>');
    process.exit(1);
  }
  if (password.length < 6) {
    console.error('Error: Password must be at least 6 characters.');
    process.exit(1);
  }

  await mongoose.connect(env.mongodbUri);
  try {
    const userDoc = await User.findOne({
      $or: [{ phone: identifier }, { email: identifier.toLowerCase() }],
    });
    if (!userDoc) {
      console.error(`Error: No user found for "${identifier}".`);
      process.exitCode = 1;
      return;
    }
    if (!['super_admin', 'platform_staff'].includes(userDoc.userType)) {
      console.error(`Error: User "${identifier}" is not a super_admin or platform_staff account.`);
      process.exitCode = 1;
      return;
    }

    userDoc.passwordHash = await bcrypt.hash(password, 10);
    userDoc.resetOtp = { codeHash: '', expiresAt: null, attempts: 0 };
    await userDoc.save();
    console.log(`Password reset successfully for ${userDoc.userType} (${userDoc.phone || userDoc.email}).`);
  } finally {
    await mongoose.disconnect();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run().catch((err) => {
    console.error('Password reset failed:', err?.message || err);
    process.exit(1);
  });
}
