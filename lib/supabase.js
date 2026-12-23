// Primary DB: Firestore (or DATA_DIR file store). Legacy: Supabase when
// EVENT_SCOUT_DB=supabase or Firestore is not configured.
const { getDbClient } = require("./db/client");
module.exports = getDbClient();
