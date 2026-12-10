const mongoose = require('mongoose');

const quizQuestionSchema = new mongoose.Schema(
  {
    exam: { type: String, default: 'SSC', index: true },
    subject: { type: String, required: true, index: true }, // e.g., "Polity", "Maths", "GK"
    topic: { type: String, required: true, index: true },   // e.g., "Parliament"
    en: {
      question: { type: String, required: true },
      options: { type: [String], required: true }, // 4 options
      explanation: { type: String, default: '' },
    },
    hi: {
      question: { type: String, required: true },
      options: { type: [String], required: true }, // 4 options
      explanation: { type: String, default: '' },
    },
    correctIndex: { type: Number, required: true, min: 0, max: 3 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('QuizQuestion', quizQuestionSchema);