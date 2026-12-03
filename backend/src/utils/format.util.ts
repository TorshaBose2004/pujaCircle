/**
 * Strips leading 6-digit PIN prefixes such as "700001 - " from service area labels.
 */
export function stripPinPrefix(area: string): string {
  return String(area).replace(/^\d{6}\s*[-–—:]\s*/, '').trim();
}
