const dotenv = require('dotenv');

let envLoaded = false;

/**
 * Loads environment variables from .env (if present) and validates required keys.
 * Never logs secret values or database credentials.
 * @returns {{ port: number, mongodbUri: string, jwtSecret: string, jwtExpiresIn: string, nodeEnv: string }}
 */
function loadEnv() {
  if (!envLoaded) {
    dotenv.config();
    envLoaded = true;
  }

  const errors = [];

  const mongodbUri = process.env.MONGODB_URI ? process.env.MONGODB_URI.trim() : '';
  const jwtSecret = process.env.JWT_SECRET ? process.env.JWT_SECRET.trim() : '';
  const jwtExpiresIn = process.env.JWT_EXPIRES_IN ? process.env.JWT_EXPIRES_IN.trim() : '1d';
  const rawPort = process.env.PORT ? process.env.PORT.trim() : '5000';
  const nodeEnv = process.env.NODE_ENV ? process.env.NODE_ENV.trim() : 'development';

  if (!mongodbUri) {
    errors.push('MONGODB_URI is required (e.g. mongodb://127.0.0.1:27017/secure_connect).');
  } else if (!mongodbUri.startsWith('mongodb://') && !mongodbUri.startsWith('mongodb+srv://')) {
    errors.push('MONGODB_URI must start with "mongodb://" or "mongodb+srv://".');
  }

  if (!jwtSecret) {
    errors.push('JWT_SECRET is required. Set a strong secret in your .env file.');
  } else if (jwtSecret === 'replace_with_a_long_random_secret') {
    errors.push('JWT_SECRET is still set to the placeholder value. Replace it with a strong secret.');
  } else if (jwtSecret.length < 12) {
    errors.push('JWT_SECRET must be at least 12 characters long.');
  }

  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('PORT must be a valid integer between 1 and 65535.');
  }

  if (errors.length > 0) {
    throw new Error(`Environment configuration error:\n - ${errors.join('\n - ')}`);
  }

  return {
    port,
    mongodbUri,
    jwtSecret,
    jwtExpiresIn,
    nodeEnv,
  };
}

/**
 * Reads validated JWT settings directly from process.env at runtime.
 */
function getJwtConfig() {
  const jwtSecret = process.env.JWT_SECRET ? process.env.JWT_SECRET.trim() : '';
  if (!jwtSecret) {
    throw new Error('JWT_SECRET is not configured in environment variables.');
  }
  const jwtExpiresIn = process.env.JWT_EXPIRES_IN ? process.env.JWT_EXPIRES_IN.trim() : '1d';
  return { jwtSecret, jwtExpiresIn };
}

module.exports = {
  loadEnv,
  getJwtConfig,
};
