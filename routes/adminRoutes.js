const express = require('express');
const multer = require('multer');
const fs = require('fs');
const router = express.Router();
const auth = require('../middleware/auth');
const Org = require('../models/Org');
const Drive = require('../models/Drive');
const Application = require('../models/Application');
const Scorecard = require('../models/Scorecard');
const User = require('../models/User');
const OrgEvent = require('../models/OrgEvent');
const Announcement = require('../models/Announcement');
const bgQueue = require('../services/backgroundQueue');
const aiService = require('../services/aiService');
const { sendEmail, templates } = require('../services/emailService');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (!fs.existsSync('uploads/')) fs.mkdirSync('uploads/', { recursive: true });
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/\s+/g, '_'))
});
const upload = multer({ storage });
const adminAuth = auth(['admin']);

// ─── ORG ───────────────────────────────────────────────

router.post('/org', adminAuth, async (req, res) => {
  try {
    const existing = await Org.findOne({ adminId: req.user._id });
    if (existing) return res.status(400).json({ error: 'Org already exists. Update it instead.' });
    const org = new Org({ ...req.body, adminId: req.user._id });
    await org.save();
    await User.findByIdAndUpdate(req.user._id, { orgId: org._id });
    res.status(201).json(org);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/org', adminAuth, async (req, res) => {
  try {
    const org = await Org.findOne({ adminId: req.user._id });
    if (!org) return res.status(404).json({ error: 'No org found' });
    res.json(org);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.put('/org', adminAuth, async (req, res) => {
  try {
    const org = await Org.findOneAndUpdate({ adminId: req.user._id }, req.body, { new: true });
    if (!org) return res.status(404).json({ error: 'No org found' });
    res.json(org);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ─── DRIVES ────────────────────────────────────────────

router.post('/drives', adminAuth, async (req, res) => {
  try {
    const org = await Org.findOne({ adminId: req.user._id });
    if (!org) return res.status(400).json({ error: 'Create your org profile first' });
    const { weightages } = req.body;
    if (!weightages || Math.abs((weightages.cv || 0) + (weightages.aiRound || 0) + (weightages.piRound || 0) - 100) > 0.01) {
      return res.status(400).json({ error: 'Weightages must sum to 100' });
    }
    const drive = new Drive({ ...req.body, orgId: org._id });
    await drive.save();
    res.status(201).json(drive);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/drives', adminAuth, async (req, res) => {
  try {
    const org = await Org.findOne({ adminId: req.user._id });
    if (!org) return res.json([]);
    const drives = await Drive.find({ orgId: org._id }).sort({ createdAt: -1 });
    res.json(drives);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/drives/:id', adminAuth, async (req, res) => {
  try {
    const drive = await Drive.findById(req.params.id).populate('assignedInterviewers.interviewerId', 'name email');
    if (!drive) return res.status(404).json({ error: 'Drive not found' });
    res.json(drive);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.put('/drives/:id', adminAuth, async (req, res) => {
  try {
    const drive = await Drive.findByIdAndUpdate(req.params.id, req.body, { new: true });
    res.json(drive);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Trigger AI Screening — responds immediately, runs in background
router.post('/drives/:id/trigger-ai', adminAuth, async (req, res) => {
  try {
    const drive = await Drive.findById(req.params.id);
    if (!drive) return res.status(404).json({ error: 'Drive not found' });
    drive.status = 'ai_screening';
    await drive.save();
    res.json({ message: 'AI screening started in background. Check applications for progress.' });
    bgQueue.add(() => aiService.processAllApplicationsForDrive(drive._id.toString()));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Get all applications for a drive
router.get('/drives/:id/applications', adminAuth, async (req, res) => {
  try {
    const apps = await Application.find({ driveId: req.params.id })
      .populate('applicantId', 'name email')
      .sort({ finalScore: -1, createdAt: 1 });
    res.json(apps);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Assign interviewers
router.post('/drives/:id/assign-interviewers', adminAuth, async (req, res) => {
  try {
    const { assignments } = req.body;
    const drive = await Drive.findById(req.params.id);
    if (!drive) return res.status(404).json({ error: 'Drive not found' });
    drive.assignedInterviewers = assignments;
    await drive.save();
    for (const a of assignments) {
      await User.findByIdAndUpdate(a.interviewerId, { orgId: drive.orgId });
    }
    res.json({ message: 'Interviewers assigned' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Advance to PI round
router.post('/drives/:id/advance-pi', adminAuth, async (req, res) => {
  try {
    const drive = await Drive.findById(req.params.id);
    if (!drive) return res.status(404).json({ error: 'Drive not found' });
    drive.status = 'pi_round';
    await drive.save();
    await Application.updateMany(
      { driveId: drive._id, status: 'ai_round_completed' },
      { status: 'pi_pending' }
    );
    res.json({ message: 'Drive advanced to PI Round' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Score matrix with live weightage calculation
router.get('/drives/:id/matrix', adminAuth, async (req, res) => {
  try {
    const drive = await Drive.findById(req.params.id);
    if (!drive) return res.status(404).json({ error: 'Drive not found' });
    const apps = await Application.find({ driveId: req.params.id });
    const cvW = drive.weightages.cv / 100;
    const aiW = drive.weightages.aiRound / 100;
    const piW = drive.weightages.piRound / 100;

    const matrix = apps.map(a => ({
      applicationId: a._id,
      name: a.name,
      email: a.email,
      branch: a.branch,
      year: a.year,
      cvUrl: a.cvUrl,
      cvScore: a.cvScore,
      aiRoundScore: a.aiRoundScore,
      piScore: a.piScore,
      finalScore: parseFloat((((a.cvScore || 0) * cvW) + ((a.aiRoundScore || 0) * aiW) + ((a.piScore || 0) * piW)).toFixed(2)),
      selectionStatus: a.selectionStatus,
      status: a.status
    })).sort((a, b) => b.finalScore - a.finalScore);

    res.json({ matrix, weightages: drive.weightages });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Update weightages — recomputes all scores
router.put('/drives/:id/weightages', adminAuth, async (req, res) => {
  try {
    const { cv, aiRound, piRound } = req.body;
    if (Math.abs(cv + aiRound + piRound - 100) > 0.01) {
      return res.status(400).json({ error: 'Weightages must sum to 100' });
    }
    const drive = await Drive.findByIdAndUpdate(req.params.id, { weightages: { cv, aiRound, piRound } }, { new: true });
    const apps = await Application.find({ driveId: req.params.id });
    for (const a of apps) {
      a.finalScore = parseFloat((((a.cvScore || 0) * cv / 100) + ((a.aiRoundScore || 0) * aiRound / 100) + ((a.piScore || 0) * piRound / 100)).toFixed(2));
      await a.save();
    }
    res.json({ message: 'Weightages updated and scores recomputed', drive });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Update selection statuses
router.put('/applications/bulk-status', adminAuth, async (req, res) => {
  try {
    const { updates } = req.body;
    for (const u of updates) {
      await Application.findByIdAndUpdate(u.applicationId, { selectionStatus: u.status });
    }
    res.json({ message: 'Statuses updated' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Dispatch result emails
router.post('/drives/:id/dispatch-emails', adminAuth, async (req, res) => {
  try {
    const drive = await Drive.findById(req.params.id);
    const org = await Org.findById(drive.orgId);
    const apps = await Application.find({ driveId: req.params.id, selectionStatus: { $ne: 'pending' } });
    res.json({ message: 'Dispatching emails...', count: apps.length });
    bgQueue.add(async () => {
      for (const app of apps) {
        if (app.emailSent) continue;
        const tpl = templates[app.selectionStatus]?.(app.name, org.name, drive.roleName);
        if (!tpl) continue;
        const result = await sendEmail({ to: app.email, ...tpl });
        app.emailSent = result.success;
        app.emailStatus = result.success ? 'sent' : `failed: ${result.error}`;
        await app.save();
      }
      drive.status = 'completed';
      await drive.save();
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/drives/:id/email-report', adminAuth, async (req, res) => {
  try {
    const apps = await Application.find({ driveId: req.params.id })
      .select('name email selectionStatus emailSent emailStatus');
    res.json(apps);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/interviewers', adminAuth, async (req, res) => {
  try {
    const list = await User.find({ role: 'interviewer' }).select('name email');
    res.json(list);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Events & Announcements
router.post('/events', adminAuth, async (req, res) => {
  try {
    const org = await Org.findOne({ adminId: req.user._id });
    if (!org) return res.status(400).json({ error: 'Create your org first' });
    const event = new OrgEvent({ ...req.body, orgId: org._id });
    await event.save();
    res.status(201).json(event);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/events', adminAuth, async (req, res) => {
  try {
    const org = await Org.findOne({ adminId: req.user._id });
    if (!org) return res.json([]);
    res.json(await OrgEvent.find({ orgId: org._id }).sort({ date: 1 }));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/announcements', adminAuth, async (req, res) => {
  try {
    const org = await Org.findOne({ adminId: req.user._id });
    if (!org) return res.status(400).json({ error: 'Create your org first' });
    const ann = new Announcement({ ...req.body, orgId: org._id });
    await ann.save();
    res.status(201).json(ann);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/applications/:id', adminAuth, async (req, res) => {
  try {
    const app = await Application.findById(req.params.id).populate('applicantId', 'name email');
    if (!app) return res.status(404).json({ error: 'Not found' });
    const scorecard = await Scorecard.findOne({ applicationId: app._id }).populate('interviewerId', 'name');
    res.json({ application: app, scorecard });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;