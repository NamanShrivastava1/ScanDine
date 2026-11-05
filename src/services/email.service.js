import nodemailer from 'nodemailer';
import { google } from 'googleapis';
import { config } from '../config/config.js';

const oauth2Client = new google.auth.OAuth2(
  config.GOOGLE_CLIENT_ID,
  config.GOOGLE_CLIENT_SECRET,
  'https://developers.google.com/oauthplayground'
);

oauth2Client.setCredentials({
  refresh_token: config.REFRESH_TOKEN,
});

// Create Nodemailer transporter using Google OAuth2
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

// Verify email connection on startup
try {
  await transporter.verify();
  console.log('Email server is ready to send messages');
} catch (error) {
  console.error('Error connecting to email server:', error.message);
}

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
