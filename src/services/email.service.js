import nodemailer from 'nodemailer';

import { config } from '../config/config.js';

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    type: 'OAuth2',
    user: config.EMAIL_USER,
    clientId: config.GOOGLE_CLIENT_ID,
    clientSecret: config.GOOGLE_CLIENT_SECRET,
    refreshToken: config.REFRESH_TOKEN,
  },
});

transporter.verify((error, success) => {
  if (error) {
    console.error('Error connecting to email server:', error);
  } else if (success) {
    console.log('Email server is ready to send messages');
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
