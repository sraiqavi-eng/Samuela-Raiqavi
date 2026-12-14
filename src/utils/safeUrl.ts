export function toSafeHttpUrl(
  rawUrl: string | null | undefined,
  defaultHttpsPrefix = false
): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  let candidate = rawUrl.trim();
  if (!candidate) return undefined;
  if (defaultHttpsPrefix && !/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(candidate)) {
    candidate = `https://${candidate.replace(/^\/+/, '')}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}
