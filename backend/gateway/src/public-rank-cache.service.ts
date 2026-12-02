import { Injectable } from "@nestjs/common";
import { RANK_KEYS } from "@square/shared";
import { DatabaseService, RedisService } from "@square/kernel";

const CACHE_TTL_SECONDS = 300;

@Injectable()
export class PublicRankCacheService {
  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
  ) {}

  async load(userIds: readonly string[]): Promise<Map<string, string>> {
    const ids = [...new Set(userIds.filter(Boolean))];
    if (ids.length === 0) return new Map();

    const cached = await this.redis.client.mget(...ids.map(id => `rank:user:${id}`));
    const ranks = new Map<string, string>();
    const missing: string[] = [];
    ids.forEach((id, index) => {
      const value = cached[index];
      if (value && RANK_KEYS.includes(value as (typeof RANK_KEYS)[number])) ranks.set(id, value);
      else missing.push(id);
    });

    if (missing.length > 0) {
      const result = await this.database.pool.query<{ user_id: string; rank_key: string }>(
        "SELECT user_id,rank_key FROM reputation.member_progress WHERE user_id=ANY($1::text[])",
        [missing],
      );
      const resolved = new Map(result.rows.map(row => [row.user_id, RANK_KEYS.includes(row.rank_key as (typeof RANK_KEYS)[number]) ? row.rank_key : "nobis"]));
      const pipeline = this.redis.client.pipeline();
      for (const id of missing) {
        const rank = resolved.get(id) ?? "nobis";
        ranks.set(id, rank);
        pipeline.set(`rank:user:${id}`, rank, "EX", CACHE_TTL_SECONDS);
      }
      await pipeline.exec();
    }

    return ranks;
  }

  async store(userId: string, rank: string): Promise<void> {
    if (!RANK_KEYS.includes(rank as (typeof RANK_KEYS)[number])) {
      throw new Error(`Unknown public rank key: ${rank}`);
    }
    await this.redis.client.set(`rank:user:${userId}`, rank, "EX", CACHE_TTL_SECONDS);
  }
}
