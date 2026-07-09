export function isMobileUserAgent(userAgent: string) {
  return /iphone|ipad|ipod|android|mobile|crios|fxios|edgios/i.test(userAgent);
}

export function isMobileBrowser() {
  if (typeof navigator === "undefined") return false;
  return isMobileUserAgent(navigator.userAgent || "");
}
