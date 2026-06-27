# 🎯 Recruit AI — AI-Powered Recruitment Platform

An end-to-end AI-assisted recruitment pipeline built for campus hiring.
**Demo video**
watch here[https://drive.google.com/file/d/1efLJcKLrEqy5GADb2N21ax3mWXTforaZ/view?usp=sharing]


## Features

- Role-based access (Admin, Applicant, Interviewer)
- AI CV scoring using Google Gemini
- Personalized AI interview questions per candidate
- Timed AI round with automated scoring
- PI round scorecard (locked on submit)
- Weighted score matrix with live recomputation
- Automated result emails via Nodemailer
- Public Org Hub with events and announcements

## Tech Stack

- Backend: Node.js, Express.js
- Database: MongoDB with Mongoose
- AI: Google Gemini API
- Auth: JWT + bcrypt
- Email: Nodemailer
- Frontend: Vanilla HTML/CSS/JS + Tailwind CSS

## Setup Instructions

1. Clone the repository
2. Run `npm install`
3. Copy `.env.example` to `.env` and fill in your values
4. Make sure MongoDB is running: `mongod --dbpath "C:\data\db"`
5. Run `npm run dev`
6. Open `http://localhost:3000`

## Environment Variables

See `.env.example` for all required variables.

## Architecture Decisions

- Background job queue for AI processing to avoid HTTP timeouts
- Server-side role enforcement on every protected route
- Scores aggregated at application layer not frontend
- CV files stored locally, only URLs stored in database
- PI scorecards locked permanently on submission to prevent bias
