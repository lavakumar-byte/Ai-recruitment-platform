const express = require('express');
const router = express.Router();
const Org = require('../models/Org');
const Drive = require('../models/Drive');
const OrgEvent = require('../models/OrgEvent');
const Announcement = require('../models/Announcement');

router.get('/orgs', async (req, res) => {
  try {
    const orgs = await Org.find().select('-adminId');
    res.json(orgs);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/orgs/:id', async (req, res) => {
  try {
    const org = await Org.findById(req.params.id).select('-adminId');
    if (!org) return res.status(404).json({ error: 'Org not found' });
    const [drives, events, announcements] = await Promise.all([
      Drive.find({ orgId: org._id }).select('roleName description deadline status createdAt'),
      OrgEvent.find({ orgId: org._id }).sort({ date: 1 }),
      Announcement.find({ orgId: org._id }).sort({ createdAt: -1 }).limit(10)
    ]);
    res.json({ org, drives, events, announcements });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/events/:id/register', async (req, res) => {
  try {
    const { name, email } = req.body;
    const event = await OrgEvent.findById(req.params.id);
    if (!event) return res.status(404).json({ error: 'Event not found' });
    const exists = event.registrations.find(r => r.email === email);
    if (exists) return res.status(400).json({ error: 'Already registered' });
    event.registrations.push({ name, email });
    await event.save();
    res.json({ message: 'Registered successfully!' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/drives', async (req, res) => {
  try {
    const drives = await Drive.find({ status: 'open' })
      .populate('orgId', 'name description logo')
      .sort({ deadline: 1 });
    res.json(drives);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;