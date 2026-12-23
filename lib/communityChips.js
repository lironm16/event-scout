// Community chip metadata (web + shared logic). No Telegram UI deps.
const { AUDIENCE_CATEGORIES } = require("./interestCategories");

const COMMUNITY_CHIPS = AUDIENCE_CATEGORIES.filter((a) => a.community).map((a) => ({
  key: a.community,
  short: a.community.replace("community-", ""),
  label: `${a.emoji} ${a.label}`,
}));

module.exports = { COMMUNITY_CHIPS };