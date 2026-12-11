const express = require('express');
const router = express.Router();
const multer = require('multer');
const QuizQuestion = require('../models/QuizQuestion');
const QuizResult = require('../models/QuizResult');

// Vercel serverless ke liye memoryStorage (Max 4MB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
});

// Admin PIN check karne ka helper (Environment Variable se aayega)
const verifyAdmin = (req, res, next) => {
  const adminPin = process.env.QUIZ_ADMIN_PIN || '1234';
  const providedPin = req.headers['x-admin-pin'] || req.body.adminPin;

  if (providedPin !== adminPin) {
    return res.status(403).json({ success: false, message: 'Invalid Admin PIN' });
  }
  next();
};

// 1. BULK UPLOAD QUESTIONS (Admin Only — JSON se)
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

// 1B. DIRECT PDF UPLOAD (Admin Only — Gemini API se auto JSON + MongoDB save)
router.post('/upload-pdf', upload.single('pdf'), verifyAdmin, async (req, res) => {
  try {
    const { subject, topic } = req.body;

    if (!req.file || !subject || !topic) {
      return res.status(400).json({
        success: false,
        message: 'PDF file, Subject, aur Topic sab zaroori hain.',
      });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        success: false,
        message: 'GEMINI_API_KEY environment variable set nahi hai.',
      });
    }

    const base64Pdf = req.file.buffer.toString('base64');

    const prompt = `
Extract all MCQ questions from this PDF and return a JSON array.
Every item MUST strictly follow this schema:
[
  {
    "subject": "${subject}",
    "topic": "${topic}",
    "correctIndex": 0,
    "en": {
      "question": "Question in English",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "explanation": "Short clear explanation in English"
    },
    "hi": {
      "question": "सवाल हिंदी में",
      "options": ["विकल्प A", "विकल्प B", "विकल्प C", "विकल्प D"],
      "explanation": "हिंदी में संक्षिप्त व्याख्या"
    }
  }
]
Rules:
- If the PDF is only in Hindi or only in English, translate accurately so BOTH "en" and "hi" are filled.
- "correctIndex" must be 0, 1, 2, or 3.
- Always provide exactly 4 options.
`;

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`;

    const aiRes = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: base64Pdf,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
    });

    const aiData = await aiRes.json();
    if (!aiRes.ok) {
      return res.status(500).json({
        success: false,
        message: aiData.error?.message || 'Gemini API error',
      });
    }

    const rawText = aiData.candidates?.[0]?.content?.parts?.[0]?.text;
    const questions = JSON.parse(rawText);

    if (!Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'PDF mein koi valid MCQ nahi mila.',
      });
    }

    const inserted = await QuizQuestion.insertMany(questions, { ordered: false });

    res.status(201).json({
      success: true,
      message: `${inserted.length} questions PDF se successfully upload ho gaye!`,
      count: inserted.length,
    });
  } catch (err) {
    console.error('PDF Upload Error:', err);
    res.status(500).json({ success: false, message: 'PDF upload failed', error: err.message });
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