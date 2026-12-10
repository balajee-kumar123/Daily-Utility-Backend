const express = require('express');
const router = express.Router();
const QuizQuestion = require('../models/QuizQuestion');
const QuizResult = require('../models/QuizResult');

// Admin PIN check karne ka helper (Render Environment Variable se aayega)
const verifyAdmin = (req, res, next) => {
  const adminPin = process.env.QUIZ_ADMIN_PIN || '1234';
  const providedPin = req.headers['x-admin-pin'] || req.body.adminPin;

  if (providedPin !== adminPin) {
    return res.status(403).json({ success: false, message: 'Invalid Admin PIN' });
  }
  next();
};

// 1. BULK UPLOAD QUESTIONS (Admin Only — 25/50/100 questions ek sath upload karein)
router.post('/bulk-upload', verifyAdmin, async (req, res) => {
  try {
    const { questions } = req.body;
    if (!Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({ success: false, message: 'Questions array is required' });
    }

    const inserted = await QuizQuestion.insertMany(questions, { ordered: false });
    res.status(201).json({
      success: true,
      message: `${inserted.length} questions uploaded successfully!`,
      count: inserted.length,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Upload failed', error: err.message });
  }
});

// 2. GET AVAILABLE TOPICS & QUESTION COUNTS (Lobby Screen ke liye)
router.get('/topics', async (req, res) => {
  try {
    const topics = await QuizQuestion.aggregate([
      {
        $group: {
          _id: { subject: '$subject', topic: '$topic' },
          count: { $sum: 1 },
        },
      },
      {
        $project: {
          _id: 0,
          subject: '$_id.subject',
          topic: '$_id.topic',
          count: 1,
        },
      },
      { $sort: { subject: 1, topic: 1 } },
    ]);

    res.json({ success: true, topics });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 3. FETCH RANDOM QUESTIONS FOR EXAM (Topic + Limit ke hisab se)
// Example: GET /api/quiz/questions?topic=Parliament&limit=100
router.get('/questions', async (req, res) => {
  try {
    const { subject, topic, limit = 20 } = req.query;
    const matchFilter = {};

    if (subject && subject !== 'All') matchFilter.subject = subject;
    if (topic && topic !== 'All') matchFilter.topic = topic;

    const sampleSize = Math.min(parseInt(limit, 10) || 20, 100);

    const questions = await QuizQuestion.aggregate([
      { $match: matchFilter },
      { $sample: { size: sampleSize } },
    ]);

    res.json({ success: true, count: questions.length, questions });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 4. SUBMIT EXAM & SAVE STUDENT NAME + SCORE
router.post('/submit', async (req, res) => {
  try {
    const {
      studentName,
      subject,
      topic,
      totalQuestions,
      correct,
      wrong,
      unattempted,
      score,
      timeTakenSeconds,
    } = req.body;

    if (!studentName || totalQuestions == null) {
      return res.status(400).json({ success: false, message: 'Student name and stats required' });
    }

    const result = await QuizResult.create({
      studentName,
      subject: subject || 'All',
      topic: topic || 'All',
      totalQuestions,
      correct,
      wrong,
      unattempted,
      score,
      timeTakenSeconds: timeTakenSeconds || 0,
    });

    res.status(201).json({ success: true, message: 'Result saved', result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 5. GET ALL STUDENT SCORES (Admin Panel ya Leaderboard ke liye)
router.get('/results', async (req, res) => {
  try {
    const { topic } = req.query;
    const filter = topic && topic !== 'All' ? { topic } : {};

    const results = await QuizResult.find(filter)
      .sort({ score: -1, createdAt: -1 })
      .limit(100);

    res.json({ success: true, results });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;