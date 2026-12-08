import { createHmac } from "node:crypto";
import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from "@nestjs/common";
import { DatabaseService } from "@square/kernel";
import type { BackendConfig } from "@square/kernel";
import { BACKEND_CONFIG } from "./tokens";

@Injectable()
export class CommunityDeletionWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(CommunityDeletionWorker.name);
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly database: DatabaseService,
    @Inject(BACKEND_CONFIG) private readonly config: BackendConfig,
  ) {}

  onApplicationBootstrap(): void {
    this.schedule(0);
  }

  onApplicationShutdown(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  private schedule(delay: number): void {
    this.timer = setTimeout(() => {
      void this.deleteExpiredCommunities();
    }, delay);
  }

  private async deleteExpiredCommunities(): Promise<void> {
    try {
      const expired = await this.database.pool.query<{ id: string; icon_url: string | null; banner_url: string | null }>(
        `SELECT id,icon_url,banner_url FROM communities.communities
         WHERE deleted_at <= now() - interval '7 days'
         ORDER BY deleted_at
         LIMIT 20`,
      );
      for (const { id, icon_url, banner_url } of expired.rows) {
        const publicIds = [
          ...(icon_url ? ["icon"] : []),
          ...(banner_url ? ["banner"] : []),
        ];
        if (publicIds.length) await this.deleteStoredImages(id, publicIds);
        await this.database.pool.query(
          "DELETE FROM communities.communities WHERE id=$1 AND deleted_at <= now() - interval '7 days'",
          [id],
        );
      }
    } catch (error) {
      this.logger.error(
        "Expired community cleanup failed",
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.schedule(60 * 60_000);
    }
  }

  private async deleteStoredImages(communityId: string, publicIds: string[]): Promise<void> {
    const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = this.config;
    if (!cloud || !apiKey || !apiSecret) {
      throw new Error("Cloudinary is not configured for community image cleanup");
    }
    for (const publicId of publicIds) {
      const folder = `square/communities/${communityId}`;
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = createHmac("sha256", apiSecret)
        .update(`public_id=${folder}/${publicId}&timestamp=${timestamp}`)
        .digest("hex");
      const form = new FormData();
      form.set("public_id", `${folder}/${publicId}`);
      form.set("api_key", apiKey);
      form.set("timestamp", String(timestamp));
      form.set("signature", signature);
      const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/destroy`, {
        method: "POST",
        body: form,
      });
      if (!response.ok) throw new Error(`Cloudinary cleanup failed for ${publicId}`);
      const result: unknown = await response.json();
      if (
        typeof result !== "object" || result === null ||
        !("result" in result) || (result.result !== "ok" && result.result !== "not found")
      ) {
        throw new Error(`Cloudinary cleanup returned an invalid response for ${publicId}`);
      }
    }
  }
}
