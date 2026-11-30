export function shortAgo(at, now) {
  const minutes = Math.floor(Math.max(0, now - at) / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

export function longAgo(at, now) {
  if (!at) return "";
  const short = shortAgo(at, now);
  return short === "now" ? "just now" : `${short} ago`;
}
