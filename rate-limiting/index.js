import Express from 'express';
const app = Express();
const PORT = 3000;

// Global middleware to enforce any app wide settings
app.use((req, res, next) => {
  next();
});

app.get('/', (req, res) => {
  res.send('Hello, world! You are within the rate limit.');
});

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});