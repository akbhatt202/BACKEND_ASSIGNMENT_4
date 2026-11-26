const bcrypt = require('bcrypt');
const { loadEnv } = require('../config/env');
const { connectDatabase, closeDatabase, getUsersCollection } = require('../config/database');

const BCRYPT_SALT_ROUNDS = 10;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const [key, inlineVal] = arg.slice(2).split('=');
      if (inlineVal !== undefined) {
        args[key] = inlineVal;
      } else if (argv[i + 1] && !argv[i + 1].startsWith('--')) {
        args[key] = argv[i + 1];
        i += 1;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

/**
 * Safe development-only CLI script to promote an existing user to admin
 * or create a new admin account without exposing a public admin signup route.
 *
 * Usage:
 *   node src/scripts/seedAdmin.js --promote victor@example.com
 *   node src/scripts/seedAdmin.js --username admin --email admin@example.com --password StrongPassword123
 */
async function run() {
  const args = parseArgs(process.argv.slice(2));
  const config = loadEnv();

  await connectDatabase(config.mongodbUri);
  const users = getUsersCollection();

  try {
    if (args.promote && typeof args.promote === 'string') {
      const targetEmail = args.promote.trim().toLowerCase();
      const updated = await users.findOneAndUpdate(
        { email: targetEmail },
        { $set: { role: 'admin', updatedAt: new Date() } },
        { returnDocument: 'after', projection: { passwordHash: 0 } }
      );

      if (!updated) {
        console.error(`[SeedAdmin] No user found with email: ${targetEmail}`);
        process.exitCode = 1;
        return;
      }

      console.log(`[SeedAdmin] Promoted "${updated.email}" to role "admin".`);
      return;
    }

    const email = (args.email || process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const username = (args.username || process.env.ADMIN_USERNAME || '').trim();
    const password = args.password || process.env.ADMIN_PASSWORD || '';

    if (!email || !username || !password) {
      console.error(
        'Missing required arguments.\n' +
          'Option 1 (promote existing user): node src/scripts/seedAdmin.js --promote user@example.com\n' +
          'Option 2 (create new admin):     node src/scripts/seedAdmin.js --username admin --email admin@example.com --password YourPassword'
      );
      process.exitCode = 1;
      return;
    }

    if (password.length < 6) {
      console.error('[SeedAdmin] Password must be at least 6 characters long.');
      process.exitCode = 1;
      return;
    }

    const existing = await users.findOne({ email });
    if (existing) {
      await users.updateOne(
        { _id: existing._id },
        { $set: { role: 'admin', updatedAt: new Date() } }
      );
      console.log(`[SeedAdmin] Existing user "${email}" updated to role "admin".`);
      return;
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
    const now = new Date();
    const result = await users.insertOne({
      username,
      email,
      passwordHash,
      role: 'admin',
      createdAt: now,
      updatedAt: now,
    });

    console.log(`[SeedAdmin] Created admin user "${email}" (id=${result.insertedId}).`);
  } finally {
    await closeDatabase();
  }
}

run().catch((err) => {
  console.error('[SeedAdmin] Failed:', err.message);
  process.exit(1);
});
