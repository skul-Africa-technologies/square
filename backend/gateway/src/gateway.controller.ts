import { Controller, Get, Header, Inject } from "@nestjs/common";
import { ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import type { BackendConfig } from "@square/kernel";
import { Public } from "@square/kernel";
import { BACKEND_CONFIG } from "./tokens";
import { clientVersionSchema } from "@square/shared";

@Controller()
@ApiTags("system")
export class GatewayController {
  constructor(@Inject(BACKEND_CONFIG) private readonly config: BackendConfig) {}

  @Get("config")
  @Public()
  @Header("Cache-Control", "public, max-age=86400, stale-while-revalidate=3600")
  @ApiOperation({ summary: "Get public client configuration" })
  @ApiResponse({ status: 200, description: "Feature flags and public API limits" })
  getConfig() {
    return {
      limits: { usernameMin: 3, usernameMax: 24, pageSize: 30, pageSizeMax: 100 },
      assetCatalogVersion: 1,
      features: {
        signup: this.config.SIGNUP_ENABLED,
        directMessages: this.config.DM_ENABLED,
        uploads: this.config.UPLOADS_ENABLED,
        typing: this.config.ENABLE_TYPING,
        push: this.config.ENABLE_PUSH,
      },
    };
  }

  @Get("meta/client")
  @Public()
  @Header("Cache-Control", "public, max-age=300, stale-while-revalidate=3600")
  @ApiOperation({ summary: "Get supported client versions" })
  @ApiResponse({ status: 200, description: "Minimum supported and latest client versions" })
  getClientVersion() {
    return clientVersionSchema.parse({
      minClientVersion: this.config.MIN_CLIENT_VERSION,
      latestVersion: this.config.LATEST_CLIENT_VERSION,
    });
  }
}
