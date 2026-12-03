import nodemailer from 'nodemailer';

import { config } from '../config/config.js';

const transporter = nodemailer.createTransport({
  service: 'gmail',
  pool: true,
  maxConnections: 1,
  maxMessages: 20,
  auth: {
    user: config.EMAIL_USER,
    pass: config.EMAIL_PASSWORD,
  },
});
console.log('Email configuration:', {
  userConfigured: Boolean(config.EMAIL_USER),
  passwordConfigured: Boolean(config.EMAIL_PASSWORD),
});

transporter.verify((error, success) => {
  if (error) {
    console.error('SMTP verification failed:', {
      message: error.message,
      code: error.code,
      command: error.command,
    });
  } else {
    console.log('SMTP verification successful:', success);
  }
});

export const sendMail = async (email, subject, html) => {
  try {
    const info = await transporter.sendMail({
      from: config.EMAIL_USER,
      to: email,
      subject,
      html,
    });

    console.log('Email sent successfully:', info.messageId);

    return info;
  } catch (error) {
    console.error('Error sending email:', error.message);
    throw error;
  }
};
