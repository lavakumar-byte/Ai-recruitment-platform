const express = require('express');
const multer = require('multer');
const fs = require('fs');
const router = express.Router();
const auth = require('../middleware/auth');
const Drive = require('../models/Drive');
const Application = require('../models/Application');
const bgQueue = require('../services/backgroundQueue');
const aiService = require('../services/aiService');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (!fs.existsSync('uploads/')) fs.mkdirSync('uploads/', { recursive: true });
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/\s+/g, '_'))
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') cb(null, true);
    else cb(new Error('Only PDF files are accepted'));
  }
});
const appAuth = auth(['applicant']);

// Browse open drives
router.get('/drives', appAuth, async (req, res) => {
  try {
    const drives = await Drive.find({ status: 'open' })
      .populate('orgId', 'name description logo')
      .sort({ deadline: 1 });
    res.json(drives);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/drives/:id', appAuth, async (req, res) => {
  try {
    const drive = await Drive.findById(req.params.id).populate('orgId', 'name description logo socialLinks');
    if (!drive) return res.status(404).json({ error: 'Drive not found' });
    const applied = await Application.findOne({ driveId: drive._id, applicantId: req.user._id });
    res.json({ drive, applied: !!applied, applicationId: applied?._id });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Apply to a drive
router.post('/apply/:driveId', appAuth, upload.single('cv'), async (req, res) => {
  try {
    const drive = await Drive.findById(req.params.driveId);
    if (!drive) return res.status(404).json({ error: 'Drive not found' });
    if (drive.status !== 'open') return res.status(400).json({ error: 'This drive is not accepting applications' });
    if (new Date() > new Date(drive.deadline)) return res.status(400).json({ error: 'Application deadline has passed' });

    const exists = await Application.findOne({ driveId: drive._id, applicantId: req.user._id });
    if (exists) return res.status(400).json({ error: 'Already applied to this drive' });
    if (!req.file) return res.status(400).json({ error: 'CV (PDF) is required' });

    const { name, email, year, branch } = req.body;
    const app = new Application({
      driveId: drive._id,
      orgId: drive.orgId,
      applicantId: req.user._id,
      name, email, year, branch,
      cvUrl: `/uploads/${req.file.filename}`,
      cvFileName: req.file.originalname
    });
    await app.save();
    res.status(201).json({ message: 'Application submitted!', applicationId: app._id });
  } catch (err) {
    if (err.code === 11000) return res.status(400).json({ error: 'Already applied to this drive' });
    res.status(500).json({ error: err.message });
  }
});

// My applications
router.get('/applications', appAuth, async (req, res) => {
  try {
    const apps = await Application.find({ applicantId: req.user._id })
      .populate('driveId', 'roleName deadline status')
      .populate('orgId', 'name logo')
      .sort({ createdAt: -1 });
    res.json(apps);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Start AI round
router.post('/ai-round/:appId/start', appAuth, async (req, res) => {
  try {
    const app = await Application.findOne({ _id: req.params.appId, applicantId: req.user._id });
    if (!app) return res.status(404).json({ error: 'Application not found' });
    if (app.status !== 'ai_questions_ready') return res.status(400).json({ error: 'AI round not available yet. Please wait for screening to complete.' });
    if (app.aiRoundCompleted) return res.status(400).json({ error: 'AI round already completed' });

    if (!app.aiRoundStarted) {
      app.aiRoundStarted = true;
      app.aiRoundDeadline = new Date(Date.now() + 60 * 60 * 1000); // 60 minutes
      await app.save();
    } else {
      if (new Date() > app.aiRoundDeadline) {
        return res.status(400).json({ error: 'AI round time has expired' });
      }
    }

    res.json({
      questions: app.aiQuestions.map((q, i) => ({ index: i, question: q.question })),
      deadline: app.aiRoundDeadline,
      totalQuestions: app.aiQuestions.length
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Submit AI round answers
router.post('/ai-round/:appId/submit', appAuth, async (req, res) => {
  try {
    const { answers } = req.body; // [{index, answer}]
    const app = await Application.findOne({ _id: req.params.appId, applicantId: req.user._id });
    if (!app) return res.status(404).json({ error: 'Application not found' });
    if (app.aiRoundCompleted) return res.status(400).json({ error: 'Already submitted' });
    if (!app.aiRoundStarted) return res.status(400).json({ error: 'Round not started' });
    if (new Date() > app.aiRoundDeadline) return res.status(400).json({ error: 'Time expired' });

    for (const a of answers) {
      if (app.aiQuestions[a.index] !== undefined) {
        app.aiQuestions[a.index].answer = a.answer;
      }
    }
    app.aiRoundCompleted = true;
    app.status = 'ai_round_completed';
    await app.save();

    res.json({ message: 'Answers submitted! Scoring in progress...' });

    // Score in background
    bgQueue.add(async () => {
      try {
        const drive = await Drive.findById(app.driveId);
        const scoring = await aiService.scoreAnswersWithAI(app.aiQuestions, drive.roleName, drive.description);
        for (let i = 0; i < scoring.questionScores.length; i++) {
          if (app.aiQuestions[i]) {
            app.aiQuestions[i].score = scoring.questionScores[i].score;
            app.aiQuestions[i].feedback = scoring.questionScores[i].feedback;
          }
        }
        app.aiRoundScore = scoring.overallScore;
        const cvW = drive.weightages.cv / 100;
        const aiW = drive.weightages.aiRound / 100;
        app.finalScore = parseFloat((((app.cvScore || 0) * cvW) + (scoring.overallScore * aiW)).toFixed(2));
        await app.save();
        console.log(`✅ AI round scored for ${app._id}`);
      } catch (e) {
        console.error('Scoring error:', e.message);
      }
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;