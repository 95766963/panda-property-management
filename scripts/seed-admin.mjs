import "dotenv/config";
import bcrypt from "bcryptjs";
import process from "node:process";
import pg from "pg";

const { Client } = pg;
const required = ["DATABASE_URL", "ADMIN_EMAIL", "ADMIN_PASSWORD"];
const missing = required.filter((name) => !process.env[name]);

if (missing.length > 0) {
  throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
}

if (process.env.ADMIN_PASSWORD.length < 12) {
  throw new Error("ADMIN_PASSWORD must contain at least 12 characters.");
}

const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

try {
  const email = process.env.ADMIN_EMAIL.trim().toLowerCase();
  const existing = await client.query(
    "SELECT id FROM users WHERE lower(email) = $1",
    [email],
  );

  if (existing.rowCount > 0) {
    console.log(`Admin already exists: ${email}`);
  } else {
    const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
    await client.query(
      `INSERT INTO users
        (email, password_hash, role, first_name, last_name)
       VALUES ($1, $2, 'ADMIN', $3, $4)`,
      [
        email,
        passwordHash,
        process.env.ADMIN_FIRST_NAME?.trim() || "System",
        process.env.ADMIN_LAST_NAME?.trim() || "Administrator",
      ],
    );
    console.log(`Created admin: ${email}`);
  }
} finally {
  await client.end();
}

