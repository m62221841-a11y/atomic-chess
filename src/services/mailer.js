"use strict";

const nodemailer = require("nodemailer");

let cachedTransport = null;
let cachedKey = null;

function isMailerConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
    process.env.SMTP_FROM
  );
}

function getTransport() {
  if (!isMailerConfigured()) {
    throw new Error("SMTP is not configured.");
  }

  const configKey = [
    process.env.SMTP_HOST,
    process.env.SMTP_PORT || "587",
    process.env.SMTP_SECURE || "false",
    process.env.SMTP_USER || "",
    process.env.SMTP_PASS || ""
  ].join("|");

  if (cachedTransport && cachedKey === configKey) {
    return cachedTransport;
  }

  const auth = process.env.SMTP_USER
    ? {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS || ""
      }
    : undefined;

  cachedTransport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === "true",
    auth,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });

  cachedKey = configKey;
  return cachedTransport;
}

async function sendEmail({ to, subject, text, html }) {
  if (!to || !subject || !text) {
    throw new TypeError("Email recipient, subject and text are required.");
  }

  const transport = getTransport();

  return transport.sendMail({
    from: process.env.SMTP_FROM,
    to,
    subject,
    text,
    html: html || undefined
  });
}

module.exports = {
  isMailerConfigured,
  sendEmail
};
