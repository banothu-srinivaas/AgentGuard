const SENSITIVE_KEYS = new Set([
  'apikey',
  'api_key',
  'apikeyhash',
  'password',
  'passwordhash',
  'token',
  'jwt',
  'secret',
  'authorization',
  'cookie',
  'set-cookie',
]);

export function sanitizeObject(obj: unknown, depth = 0): Record<string, unknown> {
  if (depth > 4 || obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return {};
  }
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      result[key] = '[REDACTED]';
      continue;
    }
    if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      if (typeof value === 'string' && value.length > 500) {
        result[key] = `${value.slice(0, 500)}...[truncated]`;
      } else {
        result[key] = value;
      }
    } else if (Array.isArray(value)) {
      result[key] = value.slice(0, 20).map((item) =>
        typeof item === 'object' && item !== null ? sanitizeObject(item, depth + 1) : item
      );
    } else if (typeof value === 'object') {
      result[key] = sanitizeObject(value, depth + 1);
    }
  }
  return result;
}
