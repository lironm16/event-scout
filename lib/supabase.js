// Firestore-backed DB client (PostgREST-shaped API). Legacy filename kept for imports.
const { getDbClient } = require("./db/client");
module.exports = getDbClient();