import express from "express";
// import { config } from "dotenv";
import { Pool } from "pg";
import { createClient } from "redis";
// config();

const app = express();
const port = 3000;

const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD
});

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
    const client = createClient({
      url: 'redis://redis:6379'
    });
    await client.connect();
    await client.ping();
    await client.quit();
    res.json({ status: 'ok', redis: 'connected' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});
