import nodemailer from 'nodemailer';
import logger from '../loggers/winston.logger.js';
import { config } from '../config/config.js';

const transporter = nodemailer.createTransport({
  service: 'gmail',

  pool: true,
  maxConnections: 3,
  maxMessages: 100,

  connectionTimeout: 15000,
  greetingTimeout: 10000,
  socketTimeout: 20000,

  auth: {
    type: 'OAuth2',
    user: config.EMAIL_USER,
    clientId: config.GOOGLE_CLIENT_ID,
    clientSecret: config.GOOGLE_CLIENT_SECRET,
    refreshToken: config.REFRESH_TOKEN,
  },
});

transporter
  .verify()
  .then(() => {
    logger.info('[EMAIL] SMTP authentication successful');
  })
  .catch((error) => {
    logger.error('[EMAIL] SMTP authentication failed:', {
      message: error.message,
      code: error.code,
      command: error.command,
    });
  });

export const sendMail = async (email, subject, html) => {
  if (!email || !subject || !html) {
    throw new Error('Email, subject, and HTML content are required');
  }

  try {
    const info = await transporter.sendMail({
      from: `"ScanDine" <${config.EMAIL_USER}>`,
      to: email,
      subject,
      html,
    });

    logger.info('[EMAIL] Email sent successfully:', {
      messageId: info.messageId,
      recipient: email,
    });

    return info;
  } catch (error) {
    logger.error('[EMAIL] Sending failed:', {
      message: error.message,
      code: error.code,
      command: error.command,
      responseCode: error.responseCode,
    });

    throw error;
  }
};

export const closeMailer = () => {
  transporter.close();
};
