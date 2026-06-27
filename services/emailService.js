const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.SMTP_PORT) || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
  }
});

async function sendEmail({ to, subject, html }) {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.log(`📧 [MOCK EMAIL] To: ${to} | Subject: ${subject}`);
    return { success: true, mock: true };
  }
  try {
    const info = await transporter.sendMail({
      from: `"Recruitment Platform" <${process.env.SMTP_USER}>`,
      to, subject, html
    });
    return { success: true, messageId: info.messageId };
  } catch (err) {
    console.error('Email error:', err.message);
    return { success: false, error: err.message };
  }
}

const templates = {
  selected: (name, org, role) => ({
    subject: `🎉 Congratulations! You've been selected — ${org}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px;border:1px solid #e5e7eb;border-radius:8px">
      <h2 style="color:#16a34a">Congratulations, ${name}!</h2>
      <p>We are delighted to inform you that you have been <strong>selected</strong> for the <strong>${role}</strong> position at <strong>${org}</strong>.</p>
      <p>Your performance throughout our recruitment process was outstanding. We will be in touch soon with onboarding details.</p>
      <p style="color:#6b7280;margin-top:24px">Best regards,<br><strong>${org} Recruitment Team</strong></p>
    </div>`
  }),
  waitlisted: (name, org, role) => ({
    subject: `Update on your application — ${org}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px;border:1px solid #e5e7eb;border-radius:8px">
      <h2 style="color:#d97706">Application Update</h2>
      <p>Dear ${name},</p>
      <p>Thank you for applying for <strong>${role}</strong> at <strong>${org}</strong>. We were impressed by your profile and have placed you on our <strong>waitlist</strong>.</p>
      <p>We will reach out if a position opens. Please watch your email.</p>
      <p style="color:#6b7280;margin-top:24px">Best regards,<br><strong>${org} Recruitment Team</strong></p>
    </div>`
  }),
  rejected: (name, org, role) => ({
    subject: `Thank you for applying — ${org}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px;border:1px solid #e5e7eb;border-radius:8px">
      <h2 style="color:#374151">Thank You for Applying</h2>
      <p>Dear ${name},</p>
      <p>Thank you for your interest in <strong>${role}</strong> at <strong>${org}</strong> and for investing your time in our process.</p>
      <p>After careful consideration, we have decided to move forward with other candidates. We encourage you to apply for future opportunities and wish you the very best ahead.</p>
      <p style="color:#6b7280;margin-top:24px">Best regards,<br><strong>${org} Recruitment Team</strong></p>
    </div>`
  })
};

module.exports = { sendEmail, templates };