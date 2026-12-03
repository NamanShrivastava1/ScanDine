import nodemailer from 'nodemailer';
import { config } from '../config/config.js';

console.log('[EMAIL] Initializing SMTP transporter');

const transporter = nodemailer.createTransport({
  service: 'gmail',
  pool: false,
  connectionTimeout: 15000,
  greetingTimeout: 10000,
  socketTimeout: 20000,
  auth: {
    user: config.EMAIL_USER,
    pass: config.EMAIL_PASSWORD,
  },
});

console.log('[EMAIL] Starting SMTP verification');

transporter
  .verify()
  .then(() => {
    console.log('[EMAIL] SMTP verification successful');
  })
  .catch((error) => {
    console.error('[EMAIL] SMTP verification failed:', {
      message: error.message,
      code: error.code,
      command: error.command,
      responseCode: error.responseCode,
    });
  });

export const sendMail = async (email, subject, html) => {
  console.log('[EMAIL] sendMail called');

  try {
    const info = await transporter.sendMail({
      from: config.EMAIL_USER,
      to: email,
      subject,
      html,
    });

    console.log('[EMAIL] Email sent:', info.messageId);

    return info;
  } catch (error) {
    console.error('[EMAIL] Sending failed:', {
      message: error.message,
      code: error.code,
      command: error.command,
      responseCode: error.responseCode,
    });

    throw error;
  }
};
