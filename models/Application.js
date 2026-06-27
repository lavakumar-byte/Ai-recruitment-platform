const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
  question: { type: String, default: '' },
  answer: { type: String, default: '' },
  score: { type: Number, default: null },
  feedback: { type: String, default: '' }
}, { _id: false });

const applicationSchema = new mongoose.Schema({
  driveId: { type: mongoose.Schema.Types.ObjectId, ref: 'Drive', required: true },
  orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Org', required: true },
  applicantId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

  name: { type: String, required: true },
  email: { type: String, required: true },
  year: { type: String, required: true },
  branch: { type: String, required: true },
  cvUrl: { type: String, required: true },
  cvFileName: { type: String, default: '' },

  cvScore: { type: Number, default: null },
  cvSummary: { type: String, default: '' },
  cvStrengths: { type: [String], default: [] },
  cvGaps: { type: [String], default: [] },

  aiQuestions: { type: [questionSchema], default: [] },
  aiRoundScore: { type: Number, default: null },
  aiRoundStarted: { type: Boolean, default: false },
  aiRoundCompleted: { type: Boolean, default: false },
  aiRoundDeadline: { type: Date, default: null },

  piScore: { type: Number, default: null },
  finalScore: { type: Number, default: null },

  status: {
    type: String,
    enum: ['applied', 'ai_processing', 'ai_questions_ready', 'ai_round_completed', 'pi_pending', 'pi_completed'],
    default: 'applied'
  },
  selectionStatus: {
    type: String,
    enum: ['pending', 'selected', 'waitlisted', 'rejected'],
    default: 'pending'
  },

  emailSent: { type: Boolean, default: false },
  emailStatus: { type: String, default: '' },
  aiProcessingError: { type: String, default: '' },

  createdAt: { type: Date, default: Date.now }
});

applicationSchema.index({ driveId: 1, applicantId: 1 }, { unique: true });

module.exports = mongoose.model('Application', applicationSchema);