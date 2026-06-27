require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();

// Ensure uploads directory exists before anything else
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  console.log('✅ uploads/ directory created');
}

// Middleware
app.use(cors());
app.use(express.json());

// Serve uploaded files — this is how CVs are accessible via /uploads/filename.pdf
app.use('/uploads', express.static(uploadsDir));

// Serve frontend pages
app.use(express.static(path.join(__dirname, 'public')));

// API Routes
app.use('/api/auth',        require('./routes/authRoutes'));
app.use('/api/admin',       require('./routes/adminRoutes'));
app.use('/api/applicant',   require('./routes/applicantRoutes'));
app.use('/api/interviewer', require('./routes/interviewerRoutes'));
app.use('/api/public',      require('./routes/publicRoutes'));

// Page routes
app.get('/login',       (req, res) => res.sendFile(path.join(__dirname, 'public', 'login.html')));
app.get('/register',    (req, res) => res.sendFile(path.join(__dirname, 'public', 'register.html')));
app.get('/admin',       (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/applicant',   (req, res) => res.sendFile(path.join(__dirname, 'public', 'applicant.html')));
app.get('/interviewer', (req, res) => res.sendFile(path.join(__dirname, 'public', 'interviewer.html')));
app.get('/',            (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// MongoDB
mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log('✅ MongoDB connected'))
  .catch(err => console.error('❌ MongoDB error:', err));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
  console.log(`📁 Uploads served from: ${uploadsDir}`);
});