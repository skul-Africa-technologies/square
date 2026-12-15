import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from "@nestjs/common";
import { DatabaseService } from "@square/kernel";
import { CardsService } from "./cards.service";

/**
 * Polls for @all messages that still need fan-out and processes them in
 * batches of ~500 recipients. The outbox `mention.all` event written in the
 * creating transaction is the durable record; this worker is the consumer.
 * Idempotent per message: notice dedupe keys + a receipt row per recipient.
 */
@Injectable()
export class MentionAllWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(MentionAllWorker.name);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(
    private readonly database: DatabaseService,
    private readonly cards: CardsService,
  ) {}

  onApplicationBootstrap(): void {
    this.schedule(5_000);
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private schedule(delay: number): void {
    this.timer = setTimeout(() => {
      void this.drain();
    }, delay);
  }

  private async drain(): Promise<void> {
    if (this.stopped) return;
    try {
      const pending = await this.database.pool.query<{ id: string; asset_id: string; community_id: string; kind: string; card_title: string | null }>(
        `SELECT message.id, message.asset_id, asset.community_id, message.kind, message.card_title
         FROM chat.messages message
         JOIN assets.assets asset ON asset.id=message.asset_id
         WHERE message.mentions_all=true AND message.deleted_at IS NULL
           AND NOT EXISTS (
             SELECT 1 FROM notifications.notices notice
             WHERE notice.dedupe_key LIKE 'mention-all:' || message.id || ':%'
           )
         ORDER BY message.created_at ASC
         LIMIT 20`,
      );
      for (const row of pending.rows) {
        try {
          for (let round = 0; round < 100; round += 1) {
            const written = await this.cards.fanOutMentionAll({
              messageId: row.id,
              assetId: row.asset_id,
              communityId: row.community_id,
              kind: row.kind,
              title: row.card_title ?? undefined,
            });
            if (written < 500) break;
          }
        } catch (error) {
          this.logger.error(`mention.all fan-out failed for ${row.id}`, error instanceof Error ? error.stack : undefined);
        }
      }
    } catch (error) {
      this.logger.error("mention.all worker failed", error instanceof Error ? error.stack : undefined);
    } finally {
      if (!this.stopped) this.schedule(15_000);
    }
  }
}
