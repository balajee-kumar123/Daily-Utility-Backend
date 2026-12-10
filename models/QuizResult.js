const mongoose = require('mongoose');

const quizResultSchema = new mongoose.Schema(
  {
    studentName: { type: String, required: true, trim: true },
    subject: { type: String, default: 'All' },
    topic: { type: String, default: 'All' },
    totalQuestions: { type: Number, required: true },
    correct: { type: Number, required: true },
    wrong: { type: Number, required: true },
    unattempted: { type: Number, required: true },
    score: { type: Number, required: true }, // SSC Marking: +2 / -0.5
    timeTakenSeconds: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('QuizResult', quizResultSchema);