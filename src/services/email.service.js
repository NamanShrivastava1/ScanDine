import MailComposer from 'nodemailer/lib/mail-composer/index.js';

import { config } from '../config/config.js';
import logger from '../loggers/winston.logger.js';

let cachedToken = { value: null, expiresAt: 0 };

const getAccessToken = async () => {
  if (cachedToken.value && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.value;
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.GOOGLE_CLIENT_ID,
      client_secret: config.GOOGLE_CLIENT_SECRET,
      refresh_token: config.REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Token refresh failed: ${data.error} - ${data.error_description}`);
  }

  cachedToken = {
    value: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  return cachedToken.value;
};

export const sendMail = async (email, subject, html) => {
  if (!email || !subject || !html) {
    throw new Error('Email, subject, and HTML content are required');
  }

  try {
    const accessToken = await getAccessToken();

    const mime = await new MailComposer({
      from: `"ScanDine" <${config.EMAIL_USER}>`,
      to: email,
      subject,
      html,
    })
      .compile()
      .build();

    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw: mime.toString('base64url') }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error?.message || `Gmail API error ${res.status}`);
    }

    logger.info('[EMAIL] Email sent successfully:', {
      messageId: data.id,
      recipient: email,
    });
    return data;
  } catch (error) {
    logger.error('[EMAIL] Sending failed:', { message: error.message });
    throw error;
  }
};

export const closeMailer = () => {};
