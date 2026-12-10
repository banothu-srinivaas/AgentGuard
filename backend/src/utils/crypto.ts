import crypto from 'crypto';

export function generateApiKey(): { rawKey: string; keyPrefix: string; keyHash: string } {
  const randomPart = crypto.randomBytes(32).toString('base64url');
  const rawKey = `ag_live_${randomPart}`;
  const keyPrefix = rawKey.slice(0, 14);
  const keyHash = hashApiKey(rawKey);
  return { rawKey, keyPrefix, keyHash };
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey, 'utf8').digest('hex');
}

export function constantTimeHashEquals(hashA: string, hashB: string): boolean {
  const bufA = Buffer.from(hashA, 'hex');
  const bufB = Buffer.from(hashB, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function computeAuditHash(input: {
  previousHash: string;
  timestamp: string;
  event: string;
  actorType: string;
  actorId: string;
  requestId?: string;
  details: Record<string, unknown>;
}): string {
  const canonical = JSON.stringify({
    previousHash: input.previousHash,
    timestamp: input.timestamp,
    event: input.event,
    actorType: input.actorType,
    actorId: input.actorId,
    requestId: input.requestId || null,
    details: input.details,
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}
