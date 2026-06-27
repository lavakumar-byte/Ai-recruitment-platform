const { GoogleGenerativeAI } = require('@google/generative-ai');
const pdf = require('pdf-parse');
const fs = require('fs');
const path = require('path');
const Application = require('../models/Application');
const Drive = require('../models/Drive');

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

async function safeJSON(text) {
  const cleaned = text.replace(/```json\n?|\n?```/g, '').trim();
  return JSON.parse(cleaned);
}

async function extractTextFromCV(cvUrl) {
  let buffer;
  if (cvUrl.startsWith('http://') || cvUrl.startsWith('https://')) {
    const res = await fetch(cvUrl);
    const ab = await res.arrayBuffer();
    buffer = Buffer.from(ab);
  } else {
    const filename = path.basename(cvUrl);
    const fullPath = path.join(__dirname, '..', 'uploads', filename);
    buffer = fs.readFileSync(fullPath);
  }
  const data = await pdf(buffer);
  return data.text || '';
}

async function scoreCVWithAI(cvText, roleName, jobDescription) {
  const prompt = `You are an expert HR recruiter. Evaluate this resume for the given role.

ROLE: ${roleName}
JOB DESCRIPTION: ${jobDescription.substring(0, 1000)}

RESUME:
${cvText.substring(0, 3500)}

Return ONLY a JSON object:
{
  "score": <integer 0-100>,
  "summary": "<2-3 sentence candidate summary>",
  "strengths": ["<strength1>", "<strength2>", "<strength3>"],
  "gaps": ["<gap1>", "<gap2>"]
}`;

  try {
    const result = await model.generateContent(prompt);
    return await safeJSON(result.response.text());
  } catch (err) {
    console.error('CV scoring error:', err.message);
    return { score: 50, summary: 'CV parsed with limited detail.', strengths: [], gaps: [] };
  }
}

async function generateQuestionsWithAI(cvText, roleName, jobDescription) {
  const prompt = `You are an expert interviewer. Generate 6 personalized interview questions for this specific candidate applying for the given role. Make them specific to the candidate's background — no generic questions.

ROLE: ${roleName}
JOB DESCRIPTION: ${jobDescription.substring(0, 800)}
CANDIDATE RESUME: ${cvText.substring(0, 2500)}

Return ONLY a JSON array:
[
  {"question": "<specific question based on their background>"},
  {"question": "<technical question related to their skills>"},
  {"question": "<situational question>"},
  {"question": "<project-specific question>"},
  {"question": "<behavioral question>"},
  {"question": "<role-fit question>"}
]`;

  try {
    const result = await model.generateContent(prompt);
    const parsed = await safeJSON(result.response.text());
    return parsed.map(q => ({ question: q.question, answer: '', score: null, feedback: '' }));
  } catch (err) {
    console.error('Question generation error:', err.message);
    return [
      { question: 'Tell me about yourself and your most relevant experience.', answer: '', score: null, feedback: '' },
      { question: 'Describe your most challenging technical project.', answer: '', score: null, feedback: '' },
      { question: 'How do you approach problem-solving under time pressure?', answer: '', score: null, feedback: '' },
      { question: 'What skills make you a strong fit for this role?', answer: '', score: null, feedback: '' },
      { question: 'Tell us about a time you worked in a team and faced conflict.', answer: '', score: null, feedback: '' },
      { question: 'Where do you see yourself growing in the next 2 years?', answer: '', score: null, feedback: '' }
    ];
  }
}

async function scoreAnswersWithAI(questions, roleName, jobDescription) {
  const qaPairs = questions
    .map((q, i) => `Q${i + 1}: ${q.question}\nA${i + 1}: ${q.answer || '(no answer provided)'}`)
    .join('\n\n');

  const prompt = `You are evaluating candidate answers for the role of ${roleName}.

JOB DESCRIPTION: ${jobDescription.substring(0, 500)}

QUESTIONS & ANSWERS:
${qaPairs}

Score each answer 0-10 and give brief feedback. Return ONLY JSON:
{
  "overallScore": <integer 0-100>,
  "questionScores": [
    {"score": <0-10>, "feedback": "<brief feedback>"},
    ...
  ]
}`;

  try {
    const result = await model.generateContent(prompt);
    return await safeJSON(result.response.text());
  } catch (err) {
    console.error('Answer scoring error:', err.message);
    return {
      overallScore: 50,
      questionScores: questions.map(() => ({ score: 5, feedback: 'Evaluation unavailable.' }))
    };
  }
}

async function processAllApplicationsForDrive(driveId) {
  const drive = await Drive.findById(driveId);
  if (!drive) return;

  const applications = await Application.find({ driveId, status: 'applied' });
  console.log(`🔄 Processing ${applications.length} applications for drive: ${drive.roleName}`);

  for (const app of applications) {
    try {
      app.status = 'ai_processing';
      await app.save();

      let cvText = '';
      try {
        cvText = await extractTextFromCV(app.cvUrl);
      } catch (e) {
        console.error(`PDF parse error for ${app._id}:`, e.message);
        cvText = 'Unable to parse CV text.';
      }

      const cvResult = await scoreCVWithAI(cvText, drive.roleName, drive.description + ' ' + drive.eligibility);
      app.cvScore = cvResult.score;
      app.cvSummary = cvResult.summary;
      app.cvStrengths = cvResult.strengths || [];
      app.cvGaps = cvResult.gaps || [];

      const questions = await generateQuestionsWithAI(cvText, drive.roleName, drive.description);
      app.aiQuestions = questions;
      app.status = 'ai_questions_ready';
      await app.save();

      console.log(`✅ Done: ${app.name} (${app._id})`);
    } catch (err) {
      console.error(`❌ Failed for ${app._id}:`, err.message);
      app.status = 'ai_questions_ready';
      app.aiProcessingError = err.message;
      await app.save();
    }
  }

  console.log(`✅ AI screening complete for drive ${driveId}`);
}

module.exports = { processAllApplicationsForDrive, scoreAnswersWithAI };