import { Redis } from "@upstash/redis";

interface Bucket {
  count: number;
  resetAt: number;
}

const localBuckets = new Map<string, Bucket>();

let redisClient: Redis | null = null;
function getRedis(): Redis | null {
  if (redisClient) return redisClient;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  redisClient = new Redis({ url, token });
  return redisClient;
}

export async function checkRateLimit(
  key: string,
  limit = 60,
  windowSeconds = 60,
): Promise<{ allowed: boolean; remaining: number; resetInSeconds: number }> {
  const redis = getRedis();
  if (redis) {
    try {
      const redisKey = `m2h:rl:${key}`;
      const count = await redis.incr(redisKey);
      if (count === 1) {
        await redis.expire(redisKey, windowSeconds);
      }
      const ttl = await redis.ttl(redisKey);
      return {
        allowed: count <= limit,
        remaining: Math.max(0, limit - count),
        resetInSeconds: ttl > 0 ? ttl : windowSeconds,
      };
    } catch {
      // Fall through to memory limiter on transient Redis error.
    }
  }

  const now = Date.now();
  const existing = localBuckets.get(key);
  if (!existing || now > existing.resetAt) {
    localBuckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      resetInSeconds: windowSeconds,
    };
  }
  existing.count += 1;
  return {
    allowed: existing.count <= limit,
    remaining: Math.max(0, limit - existing.count),
    resetInSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}
