const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const Drive = require('../models/Drive');
const Application = require('../models/Application');
const Scorecard = require('../models/Scorecard');

const iAuth = auth(['interviewer']);

// My assigned candidates
router.get('/assignments', iAuth, async (req, res) => {
  try {
    const drives = await Drive.find({ 'assignedInterviewers.interviewerId': req.user._id });
    const driveIds = drives.map(d => d._id);
    const apps = await Application.find({ driveId: { $in: driveIds } })
      .populate('driveId', 'roleName weightages')
      .populate('orgId', 'name')
      .sort({ createdAt: -1 });
    res.json(apps);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Candidate details
router.get('/candidates/:appId', iAuth, async (req, res) => {
  try {
    const app = await Application.findById(req.params.appId)
      .populate('driveId', 'roleName description weightages assignedInterviewers')
      .populate('orgId', 'name');
    if (!app) return res.status(404).json({ error: 'Not found' });

    const isAssigned = app.driveId.assignedInterviewers.some(
      a => a.interviewerId.toString() === req.user._id.toString()
    );
    if (!isAssigned) return res.status(403).json({ error: 'Not assigned to this drive' });

    const scorecard = await Scorecard.findOne({ applicationId: app._id });
    res.json({ application: app, scorecard });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Submit scorecard (locked once submitted)
router.post('/scorecard/:appId', iAuth, async (req, res) => {
  try {
    const { criteria, overallRemarks, piScore } = req.body;
    const app = await Application.findById(req.params.appId).populate('driveId');
    if (!app) return res.status(404).json({ error: 'Application not found' });

    const isAssigned = app.driveId.assignedInterviewers.some(
      a => a.interviewerId.toString() === req.user._id.toString()
    );
    if (!isAssigned) return res.status(403).json({ error: 'Not authorized' });

    const existing = await Scorecard.findOne({ applicationId: app._id });
    if (existing) return res.status(400).json({ error: 'Scorecard already submitted and locked' });

    const scorecard = new Scorecard({
      applicationId: app._id,
      interviewerId: req.user._id,
      driveId: app.driveId._id,
      criteria, overallRemarks, piScore
    });
    await scorecard.save();

    app.piScore = piScore;
    app.status = 'pi_completed';
    const drive = app.driveId;
    const cvW = drive.weightages.cv / 100;
    const aiW = drive.weightages.aiRound / 100;
    const piW = drive.weightages.piRound / 100;
    app.finalScore = parseFloat(
      (((app.cvScore || 0) * cvW) + ((app.aiRoundScore || 0) * aiW) + (piScore * piW)).toFixed(2)
    );
    await app.save();

    res.json({ message: 'Scorecard submitted and locked.', scorecard });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;