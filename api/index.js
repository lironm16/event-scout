// Vercel serverless entry — serves the web catalog, API, and OAuth callback.
const { buildApp } = require("../lib/oauthServer");

const app = buildApp();

module.exports = app;