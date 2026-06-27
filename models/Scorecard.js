const mongoose = require('mongoose');

const scorecardSchema = new mongoose.Schema({
  applicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Application', required: true, unique: true },
  interviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  driveId: { type: mongoose.Schema.Types.ObjectId, ref: 'Drive' },
  criteria: [{
    name: { type: String, required: true },
    score: { type: Number, min: 0, max: 10, required: true },
    remarks: { type: String, default: '' }
  }],
  overallRemarks: { type: String, default: '' },
  piScore: { type: Number, required: true, min: 0, max: 100 },
  submittedAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Scorecard', scorecardSchema);