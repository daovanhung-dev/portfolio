import { readFile } from 'node:fs/promises';
import { stdin, stdout } from 'node:process';
import matter from 'gray-matter';
import pg from 'pg';

const { Pool } = pg;
const contactSource = await readFile(new URL('../src/content/contact/contact.mdx', import.meta.url), 'utf8');
const adminEmail = matter(contactSource).data.email;
const authBaseUrl = process.env.NEON_AUTH_BASE_URL;
const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
const publicOrigin = 'https://daovanhung-dev.github.io';

if (!authBaseUrl || !connectionString) {
  throw new Error('NEON_AUTH_BASE_URL and DATABASE_URL_UNPOOLED or DATABASE_URL are required.');
}
if (!stdin.isTTY || !stdin.setRawMode) {
  throw new Error('Run this command in an interactive terminal so the password can be entered without echo.');
}

function readSecret(prompt) {
  stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.resume();
  let value = '';
  return new Promise((resolve, reject) => {
    function finish(error) {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
      stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    }
    function onData(chunk) {
      for (const character of chunk.toString('utf8')) {
        if (character === '\u0003') return finish(new Error('Cancelled.'));
        if (character === '\r' || character === '\n') return finish();
        if (character === '\u007f' || character === '\b') value = value.slice(0, -1);
        else value += character;
      }
    }
    stdin.on('data', onData);
  });
}

const password = await readSecret('Enter the admin password (input hidden): ');
if (password.length < 8) throw new Error('Password must contain at least 8 characters.');

const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 15_000 });
try {
  const existing = await pool.query(
    'SELECT id FROM neon_auth."user" WHERE email = $1',
    [adminEmail],
  );
  if (existing.rowCount > 0) {
    throw new Error('An Auth account already exists for the configured admin email. Verify it before changing admin access.');
  }

  const response = await fetch(new URL('sign-up/email', authBaseUrl.endsWith('/') ? authBaseUrl : authBaseUrl + '/'), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: publicOrigin,
    },
    body: JSON.stringify({ email: adminEmail, password, name: 'admin' }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error('Neon Auth could not create the admin account (HTTP ' + response.status + ').');
  }

  const created = await pool.query(
    'SELECT id FROM neon_auth."user" WHERE email = $1',
    [adminEmail],
  );
  if (created.rowCount !== 1) {
    throw new Error('Neon Auth returned success, but the admin identity could not be confirmed.');
  }
  await pool.query(
    'INSERT INTO public.portfolio_admins (auth_user_id) VALUES ($1) ON CONFLICT (auth_user_id) DO NOTHING',
    [created.rows[0].id],
  );
  console.log('Admin identity created and added to the portfolio admin allowlist.');
  console.log('Disable Neon Auth sign-up before publishing the management UI.');
  void payload;
} finally {
  await pool.end();
}
