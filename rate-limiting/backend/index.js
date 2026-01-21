import express from "express";
// import { config } from "dotenv";
import { Pool } from "pg";
import { createClient } from "redis";
// config();

const app = express();
app.use(express.json());
const port = 3000;
app.set("trust proxy", true);

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD
});

// Redis client setup
const redisClient = createClient({
  url: 'redis://redis:6379'
});

redisClient.on('error', (err) => console.log('Redis Client Error', err));
redisClient.connect();

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", db: "connected" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/", (req, res) => {
  res.send("Hello World!");
});

app.get('/redis-healthy', async (req, res) => {
  try {
    await redisClient.ping();
    res.json({ status: 'ok', redis: 'connected' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/login", async (req, res) => {
  const userDetails = await pool.query("SELECT * FROM users WHERE email = $1", [req.body.email]);

  if (userDetails.rows.length === 0) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  if (userDetails.rows[0].is_locked && new Date(userDetails.rows[0].locked_until) > new Date()) {
    return res.status(403).json({ error: "Account is locked. Try again later." });
  }

  if (userDetails.rows[0].password !== req.body.password) {
    // Update redis to track failed login attempts. If attemmpts exceed threshold, lock the account in Postgres.
    let script = `local count = redis.call("INCR", KEYS[1])

    if count == 1 then
      redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
    end

    if count > tonumber(ARGV[2]) then
      return -1
    end

    return count`;

    const key = `login:fail:${userDetails.rows[0].id}:ip:${req.ip}`;
    // Use the object form so keys and arguments are passed as strings
    const result = await redisClient.eval(script, { keys: [key], arguments: ['60', '5'] });

    if (result === -1) {
      await pool.query("UPDATE users SET is_locked = true, locked_until = NOW() + INTERVAL '15 minutes' WHERE id = $1", [userDetails.rows[0].id]);
      return res.status(403).json({ error: "Account is locked due to multiple failed login attempts. Try again later." });
    }

    return res.status(401).json({ error: "Invalid credentials" });
  }

  // update the lock data for this user
  await pool.query("UPDATE users SET is_locked = false and locked_until = NULL WHERE email = $1", [req.body.email]);

  res.json({ message: "Login successful" });
});

const server = app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});

let shuttingDown = false;

function closeServer(server) {
  return new Promise((resolve, reject) => {
    server.close((err) => {
      if (err) return reject(err);
      resolve();
    });
  });
}

async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}. Shutting down gracefully...`);

  try {
    // Stop accepting new connections
    await closeServer(server);
    console.log('HTTP server closed.');

    // Close Postgres pool
    try {
      await pool.end();
      console.log('Postgres pool has ended.');
    } catch (err) {
      console.error('Error while ending Postgres pool:', err);
    }

    // Close Redis connection
    try {
      if (redisClient) {
        // prefer graceful quit
        await redisClient.quit();
        console.log('Redis client disconnected.');
      }
    } catch (err) {
      console.error('Error while quitting Redis client:', err);
      try {
        // force disconnect if quit fails
        await redisClient.disconnect();
      } catch (e) {
        // ignore
      }
    }

    console.log('Shutdown complete. Exiting process.');
    process.exit(0);
  } catch (err) {
    console.error('Error during graceful shutdown:', err);
    process.exit(1);
  }
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGQUIT', () => gracefulShutdown('SIGQUIT'));
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
  gracefulShutdown('uncaughtException');
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection at:', reason);
  gracefulShutdown('unhandledRejection');
});
