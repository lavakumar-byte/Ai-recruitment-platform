const mongoose = require('mongoose');

const driveSchema = new mongoose.Schema({
  orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Org', required: true },
  roleName: { type: String, required: true },
  description: { type: String, default: '' },
  eligibility: { type: String, default: '' },
  deadline: { type: Date, required: true },
  domains: { type: [String], default: [] },
  weightages: {
    cv: { type: Number, required: true, min: 0, max: 100 },
    aiRound: { type: Number, required: true, min: 0, max: 100 },
    piRound: { type: Number, required: true, min: 0, max: 100 }
  },
  status: {
    type: String,
    enum: ['open', 'ai_screening', 'pi_round', 'completed'],
    default: 'open'
  },
  assignedInterviewers: [{
    interviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    domain: { type: String, default: '' }
  }],
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Drive', driveSchema);