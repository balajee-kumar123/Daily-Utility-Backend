require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Serverless MongoDB Connection (Cached for Vercel)
let isConnected = false;
async function connectDB() {
  if (isConnected) return;
  try {
    const db = await mongoose.connect(process.env.MONGO_URI);
    isConnected = db.connections[0].readyState === 1;
    console.log("MongoDB se successfully connect ho gaya!");
  } catch (err) {
    console.error("MongoDB connection error:", err);
  }
}

// Har API request se pehle DB connection ensure karega
app.use(async (req, res, next) => {
  await connectDB();
  next();
});

// Routes
const quizRoutes = require('./routes/quizRoutes');
app.use('/api/quiz', quizRoutes);

// Basic Route
app.get('/', (req, res) => {
  res.send("Hello Balajee! Backend aur Database Vercel par fast chal rahe hain.");
});

// Local development ke liye hi listen chalega
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
  });
}

// Vercel ke liye zaroori export
module.exports = app;