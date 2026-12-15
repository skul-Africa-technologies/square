import { Module } from "@nestjs/common";
import { APP_GUARD, Reflector } from "@nestjs/core";
import {
  ApiExceptionFilter,
  CsrfGuard,
  DatabaseService,
  JwtAuthGuard,
  OutboxRelay,
  parseBackendConfig,
  RedisRateLimiter,
  RedisService,
} from "@square/kernel";
import { HealthController } from "./health.controller";
import { GatewayController } from "./gateway.controller";
import { ReactionsController } from "./reactions.controller";
import { ReactionsScheduler } from "./reactions.scheduler";
import { ReactionsService } from "./reactions.service";
import { BACKEND_CONFIG } from "./tokens";
import { IdentityController } from "./identity.controller";
import { PlatformController } from "./platform.controller";
import { ConversationController } from "./conversation.controller";
import { ContentController } from "./content.controller";
import { ModerationController } from "./moderation.controller";
import { ClusterModerationController } from "./cluster-moderation.controller";
import { ClusterModerationService } from "./cluster-moderation.service";
import { ClusterGovernanceController } from "./cluster-governance.controller";
import { ClusterGovernanceService } from "./cluster-governance.service";
import { ReputationController } from "./reputation.controller";
import { ReputationService } from "./reputation.service";
import { loadScoringConfig, SCORING_CONFIG, type ScoringConfig } from "./reputation.config";
import { PublicRankCacheService } from "./public-rank-cache.service";
import { UtilityController } from "./utility.controller";
import { CardsController } from "./cards.controller";
import { CardsService } from "./cards.service";
import { MentionAllWorker } from "./mention-all.worker";
import { PresenceService } from "./presence.service";
import { exchangeGoogleCode, GOOGLE_OAUTH, verifyGoogleIdToken } from "./google-oauth";

const config = parseBackendConfig(process.env);

@Module({
  controllers: [HealthController, GatewayController, IdentityController, PlatformController, ConversationController, ContentController, ModerationController, ClusterModerationController, ClusterGovernanceController, ReactionsController, ReputationController, UtilityController, CardsController],
  providers: [
    { provide: BACKEND_CONFIG, useValue: config },
    { provide: GOOGLE_OAUTH, useValue: { exchangeCode: exchangeGoogleCode, verifyIdToken: verifyGoogleIdToken } },
    { provide: DatabaseService, useFactory: () => new DatabaseService(config) },
    { provide: RedisService, useFactory: () => new RedisService(config) },
    {
      provide: RedisRateLimiter,
      useFactory: (redis: RedisService) => new RedisRateLimiter(redis.client),
      inject: [RedisService],
    },
    ReactionsService,
    CardsService,
    MentionAllWorker,
    ClusterModerationService,
    ClusterGovernanceService,
    PresenceService,
    PublicRankCacheService,
    { provide: SCORING_CONFIG, useFactory: () => loadScoringConfig() },
    {
      provide: ReputationService,
      useFactory: (config: ScoringConfig) => new ReputationService(config),
      inject: [SCORING_CONFIG],
    },
    ReactionsScheduler,
    {
      provide: OutboxRelay,
      useFactory: (db: DatabaseService, redis: RedisService) => new OutboxRelay(db, redis),
      inject: [DatabaseService, RedisService],
    },
    {
      provide: APP_GUARD,
      useFactory: (reflector: Reflector, database: DatabaseService) =>
        new JwtAuthGuard(config, reflector, database),
      inject: [Reflector, DatabaseService],
    },
    { provide: APP_GUARD, useFactory: () => new CsrfGuard(config) },
    ApiExceptionFilter,
  ],
})
export class AppModule {}
