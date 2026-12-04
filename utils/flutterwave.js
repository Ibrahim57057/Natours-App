const AppError = require('./appError');

// Thin, dependency-free wrapper around the Flutterwave v3 API. Node 18+ ships
// with fetch, so no extra package is needed.
const API_BASE = 'https://api.flutterwave.com/v3';
const REQUEST_TIMEOUT_MS = 20000;

const secretKey = () => (process.env.FLW_SECRET_KEY || '').trim();

const isConfigured = () => Boolean(secretKey());

const request = async (path, options = {}) => {
  if (!isConfigured()) {
    throw new AppError(
      'Flutterwave is not configured. Set FLW_SECRET_KEY in config.env.',
      500,
    );
  }

  let response;

  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${secretKey()}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
  } catch (err) {
    throw new AppError(
      'Could not reach Flutterwave. Please try again in a moment.',
      502,
    );
  }

  let body = {};
  try {
    body = await response.json();
  } catch (err) {
    body = {};
  }

  if (!response.ok || body.status === 'error') {
    throw new AppError(
      body.message || 'Flutterwave rejected the payment request.',
      502,
    );
  }

  return body;
};

exports.isConfigured = isConfigured;

exports.initializePayment = (payload) =>
  request('/payments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

exports.verifyTransaction = (transactionId) =>
  request(`/transactions/${encodeURIComponent(transactionId)}/verify`);
