const nodemailer = require('nodemailer');
const pug = require('pug');

// Lightweight replacement for html-to-text so the app does not depend on an
// extra package just to build the plain-text part of an email.
const htmlToText = (html) =>
  html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

module.exports = class Email {
  constructor(user, url) {
    this.to = user.email;
    this.firstName = (user.name || 'there').split(' ')[0];
    this.url = url;
    this.code = undefined;
    this.from = process.env.EMAIL_FROM || 'Natours <hello@natours.io>';
  }

  newTransport() {
    // In production a real provider is expected. Without a configured host we
    // fall back to logging the link so development never crashes on email.
    if (!process.env.EMAIL_HOST) return null;

    return nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: Number(process.env.EMAIL_PORT) || 25,
      secure: Number(process.env.EMAIL_PORT) === 465,
      auth: {
        user: (process.env.EMAIL_USERNAME || '').trim(),
        // Gmail shows app passwords in groups of four ("abcd efgh ijkl mnop").
        // The SMTP server expects them without spaces, so remove any.
        pass: (process.env.EMAIL_PASSWORD || '').replace(/\s+/g, ''),
      },
      // Never let a slow/unreachable mail server hang a request (for example
      // during signup or two-factor login) for minutes.
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 20000,
    });
  }

  async send(template, subject) {
    const html = pug.renderFile(`${__dirname}/../views/email/${template}.pug`, {
      firstName: this.firstName,
      url: this.url,
      code: this.code,
      subject,
    });

    const transport = this.newTransport();

    if (!transport) {
      // Never print reset links or 2FA codes in production logs. Failing loudly
      // is safer than leaking account-recovery secrets to whoever can read logs.
      if (process.env.NODE_ENV === 'production') {
        throw new Error(
          'Email transport is not configured. Set EMAIL_HOST and credentials.',
        );
      }

      // Helpful in development: the link/code is printed to the console.
      console.log(
        `[email] ${subject} | to: ${this.to} | link: ${this.url || '-'} | code: ${
          this.code || '-'
        }`,
      );
      return;
    }

    await transport.sendMail({
      from: this.from,
      to: this.to,
      subject,
      html,
      text: htmlToText(html),
    });
  }

  async sendWelcome() {
    await this.send('welcome', 'Welcome to the Natours Family!');
  }

  async sendPasswordReset() {
    await this.send(
      'passwordReset',
      'Your password reset token (valid for only 10 minutes)',
    );
  }

  async sendEmailConfirmation() {
    await this.send(
      'confirmEmail',
      'Please confirm your Natours email address',
    );
  }

  async sendTwoFactorCode() {
    await this.send('twoFactor', 'Your Natours verification code');
  }
};
