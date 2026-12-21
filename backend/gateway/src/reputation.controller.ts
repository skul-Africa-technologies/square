import { Controller, Get, Inject, Param, Post, Req, Res } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import type { AuthenticatedUser, BackendConfig } from "@square/kernel";
import { ApiException, DatabaseService, Public, RedisRateLimiter, RedisService } from "@square/kernel";
import type { FastifyReply, FastifyRequest } from "fastify";
import { ReputationService } from "./reputation.service";
import { SCORING_CONFIG, type ScoringConfig } from "./reputation.config";
import { BACKEND_CONFIG } from "./tokens";
import { PublicRankCacheService } from "./public-rank-cache.service";

type RequestWithUser = FastifyRequest & { user?: AuthenticatedUser };

function authenticatedUser(request: FastifyRequest): AuthenticatedUser {
  const user = (request as RequestWithUser).user;
  if (!user) throw new ApiException(401, "unauthenticated", "Sign in to continue");
  return user;
}

function normalizeUsername(raw: string): string {
  return raw.replace(/^#/, "").normalize("NFC").toLowerCase();
}

@Controller()
@ApiTags("rank & reputation")
export class ReputationController {
  constructor(
    private readonly reputation: ReputationService,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(RedisRateLimiter) private readonly rateLimiter: RedisRateLimiter,
    @Inject(SCORING_CONFIG) private readonly config: ScoringConfig,
    @Inject(BACKEND_CONFIG) private readonly backend: BackendConfig,
    private readonly publicRanks: PublicRankCacheService,
  ) {}

  @Get("users/:username/rank")
  @Public()
  @ApiOperation({ summary: "Public rank key for a member (key only, no progress)" })
  @ApiResponse({ status: 200, description: "Rank key" })
  async publicRank(@Param("username") username: string) {
    const uname = normalizeUsername(username);
    const res = await this.database.pool.query<{ id: string }>(
      "SELECT id FROM users.profiles WHERE username = $1 AND deleted_at IS NULL",
      [uname],
    );
    if (!res.rows[0]) throw new ApiException(404, "not_found", "User not found");
    return { rank: await this.rankKey(res.rows[0].id) };
  }

  @Get("me/rank")
  @ApiOperation({ summary: "Current user's rank, progress and the 13-rank ladder (owner only)" })
  @ApiResponse({ status: 200, description: "Rank progress" })
  async myRank(
    @Req() request: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const user = authenticatedUser(request);
    const limit = await this.rateLimiter.consume("rank_me", user.id, { limit: 30, windowMs: 60_000 });
    if (!limit.allowed) {
      throw new ApiException(429, "rate_limited", "Too many requests. Try again later.", null, Math.ceil(limit.retryAfterMs / 1000));
    }
    // Short private cache so xpTotal cannot be read after every single action.
    reply.header("Cache-Control", "private, max-age=60");
    const progress = await this.database.transaction((client) => this.reputation.getProgress(client, user.id));
    await this.publicRanks.store(user.id, progress.rank);
    if (!this.backend.RANK_EXPOSE_XP) {
      // Flag off: expose states only — no xpTotal, no numeric thresholds.
      return {
        rank: progress.rank,
        position: progress.position,
        progressPercent: progress.progressPercent,
        isMaxRank: progress.isMaxRank,
        frozen: progress.frozen,
        ladder: progress.ladder.map((l) => ({ key: l.key, position: l.position, state: l.state })),
      };
    }
    return progress;
  }

  @Post("me/rank/seen")
  @ApiOperation({ summary: "Mark the current rank-up celebration as seen" })
  async markSeen(@Req() request: FastifyRequest) {
    const user = authenticatedUser(request);
    const key = await this.rankKey(user.id);
    await this.redis.client.set(`rank:seen:${user.id}`, key);
    await this.database.pool.query(
      'UPDATE reputation.member_progress SET rank_seen_key=$2, updated_at=now() WHERE user_id=$1',
      [user.id, key]
    );
    return { rank: key };
  }

  private async rankKey(userId: string): Promise<string> {
    return (await this.publicRanks.load([userId])).get(userId) ?? "nobis";
  }
}