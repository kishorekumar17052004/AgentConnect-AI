import 'dotenv/config';
import { loadConfig } from '../config/env.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { createLogger } from '../shared/logger.js';
import { ensureBootstrapAdmin } from '../modules/auth/adminBootstrap.js';

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--promote') {
      args.promoteOnly = true;
    } else if (token.startsWith('--email=')) {
      args.email = token.slice(8);
    } else if (token === '--email' && argv[i + 1]) {
      args.email = argv[i + 1];
      i += 1;
    } else if (token.startsWith('--password=')) {
      args.password = token.slice(11);
    } else if (token === '--password' && argv[i + 1]) {
      args.password = argv[i + 1];
      i += 1;
    } else if (token.startsWith('--name=')) {
      args.name = token.slice(7);
    } else if (token === '--name' && argv[i + 1]) {
      args.name = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

async function run() {
  const config = loadConfig(process.env);
  const logger = createLogger({ level: config.logLevel, nodeEnv: config.nodeEnv });
  const cli = parseCliArgs(process.argv.slice(2));

  const email = (cli.email || config.adminBootstrapEmail || '').trim().toLowerCase();
  const password = cli.password || config.adminBootstrapPassword || '';
  const name = cli.name || config.adminBootstrapName || 'Platform Administrator';

  if (!email) {
    throw new Error(
      'Administrator email is required. Provide --email <email> or set ADMIN_BOOTSTRAP_EMAIL in server/.env.'
    );
  }

  if (!cli.promoteOnly && (!password || password.length < 8)) {
    throw new Error(
      'A password of at least 8 characters is required when creating an admin (use --password <pw>, ADMIN_BOOTSTRAP_PASSWORD, or --promote for an existing user).'
    );
  }

  await connectDatabase(config.mongodbUri, logger);
  try {
    const result = await ensureBootstrapAdmin(config, logger, {
      email,
      password,
      name,
      promoteOnly: Boolean(cli.promoteOnly),
      resetPassword: Boolean(cli.password)
    });

    console.log(
      JSON.stringify(
        {
          provisioned: result.provisioned,
          mode: result.mode || null,
          reason: result.reason || null,
          user: result.user || null
        },
        null,
        2
      )
    );
  } finally {
    await disconnectDatabase(logger);
  }
}

run().catch((err) => {
  console.error('Failed to provision administrator:', err.message);
  process.exit(1);
});
