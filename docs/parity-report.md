# Frontend/backend parity report

## Scope and method

This is the Phase 1 gap report generated from the current typed frontend client, mock implementation,
shared Zod exports, compiled Nest route metadata, controller source, and realtime event scans.
Code is treated as authoritative over older parity documents. No feature flag was switched as part of
this report. Endpoint rows retain the Phase 1 baseline and compare it with the current audited state.

Inventory outputs: `scripts/parity/frontend-contract.json`, `scripts/parity/backend-contract.json`,
and `scripts/parity/diff-report.json`. Rebuild the gateway before regenerating the backend inventory.

`POST /v1/client-errors` is intentionally outside `ApiClient`: the fire-and-forget reporter validates
its payload with `clientErrorReportRequestSchema` and sends it through the first-party API proxy.

## Current inventory summary

| Measure | Result |
|---|---:|
| Typed API methods | 95 |
| Internal transport operations | 1 |
| Gateway routes | 137 |
| Non-gateway service packages scanned | 18 |
| Exact typed-client methods with route matches | 94 |
| Client operations missing a backend route | 0 |
| Backend routes with no typed-client call | 34 |
| Path/method mismatches | 0 |
| Shared-schema gaps or mismatches | 0 |
| Matched operation shapes not verifiable from shared schemas | 48 |
| Auth mismatches detected | 0 |
| Pagination mismatches detected | 0 |
| Error-envelope mismatches detected | 0 |
| API methods still marked PROPOSED | 50 |

The only detected mock selector is `NEXT_PUBLIC_USE_MOCK`; the inventory found no per-feature `USE_MOCK_*` controls.
Backend-only routes are listed for awareness, not automatically treated as product requirements; add frontend
calls only when the UI consumes those operations. For response/request shape gaps, the frontend contract
is authoritative for UI-facing fields; backend authorization and privacy rules remain authoritative.

## Feature status rollup

| Feature area | Client operations | Exact route matches | Non-OK client statuses | Backend routes | Backend-only routes |
|---|---:|---:|---:|---:|---:|
| Assets | 4 | 4 | 3 | 10 | 3 |
| Auth and sessions | 18 | 18 | 0 | 18 | 1 |
| Blocking, reports and moderation | 4 | 4 | 4 | 12 | 8 |
| Boards | 0 | 0 | 0 | 3 | 0 |
| Campaigns | 1 | 1 | 1 | 3 | 2 |
| Communities | 22 | 22 | 6 | 11 | 1 |
| DMs and presence | 14 | 14 | 8 | 12 | 0 |
| Discover, Home and birthdays | 3 | 3 | 0 | 3 | 0 |
| Events | 1 | 1 | 0 | 4 | 3 |
| Health and readiness | 0 | 0 | 0 | 3 | 0 |
| Lists | 3 | 3 | 3 | 0 | 0 |
| Media | 1 | 1 | 1 | 1 | 0 |
| Mentions | 8 | 8 | 0 | 6 | 0 |
| Messages | 4 | 4 | 4 | 6 | 4 |
| Notifications | 1 | 1 | 1 | 1 | 0 |
| Other | 1 | 1 | 0 | 18 | 9 |
| Projects | 2 | 2 | 2 | 2 | 0 |
| Ranks | 3 | 3 | 3 | 3 | 0 |
| Reactions | 9 | 8 | 0 | 9 | 3 |
| Search | 2 | 2 | 0 | 2 | 0 |
| Unread and sequence counters | 1 | 1 | 0 | 1 | 0 |
| Users, profile and settings | 9 | 9 | 2 | 9 | 0 |

## Backend ready, UI later

These backend-only routes are intentionally not frontend work in this phase:

- `DELETE /v1/communities/:slug/join-request` — cancelJoinRequest.
- `GET /v1/communities/:slug/join-requests` — listJoinRequests.
- `POST /v1/communities/:slug/join-requests/:id/decision` — decideJoinRequest.
- `GET /v1/communities/:slug/assets/:key` — resolveAsset.
- `PUT /v1/entries/:id/save` — saveEntry.
- `POST /v1/reports/:id/resolve` — resolveReport.
- `GET /v1/communities/:slug/timeouts` — listTimeouts.
- `POST /v1/communities/:slug/timeouts/:userId` — createTimeout.
- `DELETE /v1/communities/:slug/timeouts/:userId` — removeTimeout.
- `GET /v1/communities/:slug/bans` — listBans.
- `POST /v1/communities/:slug/bans` — createBan.
- `DELETE /v1/communities/:slug/bans/:userId` — removeBan.
- `GET /v1/communities/:slug/audit-log` — communityAuditLog.

## Frontend operations by feature

Each endpoint variant is listed separately. `Before` is the initial Phase 1 baseline; `After` is the
current audited state. A `shape mismatch (schemas unverified)` status means shared Zod schemas are absent on one or
both sides, not that runtime JSON was proven incompatible.

### Assets

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| getAssetCatalog | HTTP GET /asset-catalog | — | Promise<AssetCatalogEntry[]> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | catalog | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| deleteAsset | HTTP DELETE /assets/:assetId | assetId: string | Promise<{ ok: true }> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | deleteAsset | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| updateAssetPermissions | HTTP PATCH /assets/:assetId/permissions | assetId: string; permissions: AssetPermissions | Promise<Asset> | req: updateAssetPermissionsRequestSchema; res: assetSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | updateAssetPermissions | shape mismatch (schemas unverified) | OK | No route-level change indicated by this inventory. |
| markAssetRead | HTTP POST /assets/:assetId/read | assetId: string | Promise<{ ok: true }> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | markAssetRead | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |

### Auth and sessions

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| googleStart | HTTP GET /auth/google/start?mode=:mode | mode: 'login' \| 'signup' | Promise<void> | req: authGoogleStartQuerySchema; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | startGoogle | Not present | OK | No route-level change indicated by this inventory. |
| googleCallback | HTTP GET /auth/google/callback?{query} | params: { code?: string; state?: string; error?: string; } | Promise<void> | req: authGoogleCallbackQuerySchema; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | googleCallback | Not present | OK | No route-level change indicated by this inventory. |
| googleCallback | HTTP GET /auth/google/callback | params: { code?: string; state?: string; error?: string; } | Promise<void> | req: authGoogleCallbackQuerySchema; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | googleCallback | Not present | OK | No route-level change indicated by this inventory. |
| requestCode | HTTP POST /auth/request-code | email: string | Promise<AuthRequestCodeResponse & { retryAfter?: number }> | req: authRequestCodeRequestSchema; res: authRequestCodeResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | requestCode | shape mismatch | OK | No route-level change indicated by this inventory. |
| verifyCode | HTTP POST /auth/verify-code | email: string; code: string | Promise<AuthVerifyCodeResponse & { retryAfter?: number }> | req: authVerifyCodeRequestSchema; res: authVerifyCodeResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | verifyCode | shape mismatch | OK | No route-level change indicated by this inventory. |
| signup | HTTP POST /auth/signup | data: AuthSignupRequest | Promise<AuthSignupResponse> | req: authSignupRequestSchema; res: authSignupResponseSchema | mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | signup | shape mismatch | OK | No route-level change indicated by this inventory. |
| listSessions | HTTP GET /auth/sessions | — | Promise<AuthSession[]> | req: —; res: authSessionSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | sessions | shape mismatch | OK | No route-level change indicated by this inventory. |
| revokeSession | HTTP DELETE /auth/sessions/:id | id: string | Promise<void> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | revokeSession | shape mismatch (schemas unverified) | OK | No route-level change indicated by this inventory. |
| logout | HTTP POST /auth/logout | — | Promise<void> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | logout | shape mismatch (schemas unverified) | OK | No route-level change indicated by this inventory. |
| logoutAll | HTTP POST /auth/logout-all | — | Promise<void> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | logoutAll | shape mismatch (schemas unverified) | OK | No route-level change indicated by this inventory. |
| logoutOtherSessions | HTTP POST /auth/logout-others | — | Promise<void> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | logoutOtherSessions | Not present | OK | No route-level change indicated by this inventory. |
| listSchools | HTTP GET /schools?q=:q | query?: string | Promise<School[]> | req: schoolSearchQuerySchema; res: schoolSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | schools | OK | OK | No route-level change indicated by this inventory. |
| listSessionDevices | HTTP GET /me/sessions | — | Promise<SessionDevice[]> | req: —; res: sessionDeviceSchema | ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | sessionDevices | missing backend | OK | No route-level change indicated by this inventory. |
| startEmailChange | HTTP POST /me/email-change/start | email: string | Promise<{ ok: true }> | req: emailChangeStartSchema; res: apiOkResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | startEmailChange | missing backend | OK | No route-level change indicated by this inventory. |
| verifyEmailChange | HTTP POST /me/email-change/verify | code: string | Promise<{ ok: true }> | req: emailChangeVerifySchema; res: apiOkResponseSchema | mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | verifyEmailChange | missing backend | OK | No route-level change indicated by this inventory. |
| signUpload | HTTP POST /uploads/sign | data: UploadSignRequest | Promise<UploadSignResponse> | req: uploadSignRequestSchema; res: uploadSignResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | signUpload | missing backend | OK | No route-level change indicated by this inventory. |
| newFromSchool | HTTP GET /discover/new-students?{query} | options?: { cursor?: string; limit?: number } | Promise<NewSchoolPage> | req: newSchoolQuerySchema; res: newSchoolPageSchema | pagination-or-limit, ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | newFromSchool | Not present | OK | No route-level change indicated by this inventory. |
| newFromSchool | HTTP GET /discover/new-students | options?: { cursor?: string; limit?: number } | Promise<NewSchoolPage> | req: newSchoolQuerySchema; res: newSchoolPageSchema | pagination-or-limit, ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | newFromSchool | Not present | OK | No route-level change indicated by this inventory. |

### Blocking, reports and moderation

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| blockUser | HTTP POST /me/blocks | username: string | Promise<{ ok: true }> | req: —; res: — | mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | blockUser | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| unblockUser | HTTP DELETE /me/blocks/:username | username: string | Promise<{ ok: true }> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | unblockUser | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| listBlocked | HTTP GET /me/blocks | — | Promise<BlockedUser[]> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | listBlockedUsers | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| reportUser | HTTP POST /reports | username: string; reason: string; note?: string | Promise<{ ok: true }> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | createReport | Not present | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |

### Campaigns

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| listCampaigns | HTTP GET /assets/:assetId/campaigns | assetId: string | Promise<Campaign[]> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | listCampaigns | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |

### Communities

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| createCommunity | HTTP POST /communities | data: CreateCommunityRequest | Promise<CommunityDetail> | req: createCommunityRequestSchema; res: communityDetailSchema | mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | createCommunity | shape mismatch (schemas unverified) | OK | No route-level change indicated by this inventory. |
| getCommunity | HTTP GET /communities/:id | id: string | Promise<CommunityDetail> | req: —; res: communityDetailSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | community | shape mismatch (schemas unverified) | OK | No route-level change indicated by this inventory. |
| updateCommunity | HTTP PATCH /communities/:id | id: string; data: UpdateCommunityRequest | Promise<CommunityDetail> | req: updateCommunityRequestSchema; res: communityDetailSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | updateCommunity | Not present | OK | No route-level change indicated by this inventory. |
| updateCommunityMember | HTTP PATCH /communities/:id/members/:userId | id: string; userId: string; data: UpdateCommunityMemberRequest | Promise<{ ok: true }> | req: updateCommunityMemberRequestSchema; res: apiOkResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | updateCommunityMember | Not present | OK | No route-level change indicated by this inventory. |
| removeCommunityMember | HTTP DELETE /communities/:id/members/:userId | id: string; userId: string | Promise<{ ok: true }> | req: —; res: apiOkResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | removeCommunityMember | Not present | OK | No route-level change indicated by this inventory. |
| transferCommunityOwnership | HTTP POST /communities/:id/transfer | id: string; userId: string | Promise<{ ok: true }> | req: transferCommunityOwnershipRequestSchema; res: apiOkResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | transferCommunityOwnership | Not present | OK | No route-level change indicated by this inventory. |
| deleteCommunity | HTTP DELETE /communities/:id | id: string | Promise<{ ok: true; scheduledFor: string }> | req: —; res: deleteCommunityResponseSchema | mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | deleteCommunity | Not present | OK | No route-level change indicated by this inventory. |
| listCommunityInvites | HTTP GET /communities/:id/invites | id: string | Promise<{ items: CommunityInvite[] }> | req: —; res: communityInviteListSchema | ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | listInvites | Not present | OK | No route-level change indicated by this inventory. |
| createCommunityInvite | HTTP POST /communities/:id/invites | id: string; data?: Partial<CreateCommunityInviteRequest> | Promise<{ id: string; code: string; expiresAt: string; maxUses: number \| null; }> | req: createCommunityInviteRequestSchema; res: communityInviteCreateResponseSchema | ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | createInvite | Not present | OK | No route-level change indicated by this inventory. |
| revokeCommunityInvite | HTTP DELETE /communities/:id/invites/:inviteId | id: string; inviteId: string | Promise<{ ok: true }> | req: —; res: apiOkResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | revokeInvite | Not present | OK | No route-level change indicated by this inventory. |
| previewCommunityInvite | HTTP GET /invites/:code | code: string | Promise<CommunityInvitePreview> | req: —; res: communityInvitePreviewSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | previewInvite | Not present | OK | No route-level change indicated by this inventory. |
| acceptCommunityInvite | HTTP POST /invites/:code/accept | code: string | Promise<{ ok: true }> | req: —; res: apiOkResponseSchema | pagination-or-limit | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | acceptInvite | Not present | OK | No route-level change indicated by this inventory. |
| joinCommunity | HTTP POST /communities/:id/join | id: string | Promise<{ ok: true }> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | join | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| leaveCommunity | HTTP DELETE /communities/:id/membership | id: string | Promise<{ ok: true }> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | leave | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| listCommunityMembers | HTTP GET /communities/:id/members | id: string | Promise<CommunityMembers> | req: —; res: communityMembersSchema | ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | communityMembers | shape mismatch (schemas unverified) | OK | No route-level change indicated by this inventory. |
| exploreCommunities | HTTP GET /explore/communities?{query} | params?: { q?: string; category?: string; sort?: 'top' \| 'new'; school?: string; cursor?: string; } | Promise<Paginated<ExploreCommunity>> | req: —; res: — | ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | exploreCommunities | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| exploreCommunities | HTTP GET /explore/communities | params?: { q?: string; category?: string; sort?: 'top' \| 'new'; school?: string; cursor?: string; } | Promise<Paginated<ExploreCommunity>> | req: —; res: — | ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | exploreCommunities | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| listCommunityAssets | HTTP GET /communities/:slug/assets | communitySlug: string | Promise<AssetCategoryGroup[]> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | assets | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| addAsset | HTTP POST /communities/:communitySlug/assets | communityId: string; catalogKey: string | Promise<Asset> | req: addCommunityAssetRequestSchema; res: assetSchema | mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | addAsset | shape mismatch (schemas unverified) | OK | No route-level change indicated by this inventory. |
| createCommunityAsset | HTTP POST /communities/:communitySlug/assets | communityId: string; data: CreateCommunityAssetRequest | Promise<Asset> | req: addCommunityAssetRequestSchema; res: assetSchema | pagination-or-limit, mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | addAsset | Not present | OK | No route-level change indicated by this inventory. |
| updateCommunityAsset | HTTP PATCH /assets/:assetId | assetId: string; data: UpdateCommunityAssetRequest | Promise<Asset> | req: updateCommunityAssetRequestSchema; res: assetSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | updateCommunityAsset | Not present | OK | No route-level change indicated by this inventory. |
| reorderCommunityAssets | HTTP PUT /communities/:slug/assets/order | communitySlug: string; assetIds: string[] | Promise<AssetCategoryGroup[]> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | reorderAssets | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |

### DMs and presence

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| listConversations | HTTP GET /dm/conversations | — | Promise<Conversation[]> | req: —; res: dmConversationsResponseSchema | ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | dmList | Not present | OK | No route-level change indicated by this inventory. |
| getOrCreateConversation | HTTP POST /dm/conversations | username: string | Promise<DmStartResponse> | req: dmStartRequestSchema; res: dmStartResponseSchema | mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | createDm | Not present | OK | No route-level change indicated by this inventory. |
| getConversation | HTTP GET /dm/conversations/:id | id: string | Promise<Conversation> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | getDm | Not present | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| listMessages | HTTP GET /dm/conversations/:conversationId/messages?{query} | conversationId: string; opts?: { before?: string; after?: string; limit?: number } | Promise<DmMessagesPage> | req: dmMessageQuerySchema; res: dmMessagesPageSchema | pagination-or-limit, ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | dmMessages | Not present | OK | No route-level change indicated by this inventory. |
| listMessages | HTTP GET /dm/conversations/:conversationId/messages | conversationId: string; opts?: { before?: string; after?: string; limit?: number } | Promise<DmMessagesPage> | req: dmMessageQuerySchema; res: dmMessagesPageSchema | pagination-or-limit, ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | dmMessages | Not present | OK | No route-level change indicated by this inventory. |
| sendMessage | HTTP POST /dm/conversations/:conversationId/messages | conversationId: string; text: string; opts?: { clientMsgId?: string; replyToId?: string; replyPreview?: ReplyPreview } | Promise<DirectMessage> | req: —; res: dmMessageSchema | ordered-results, mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | sendDm | Not present | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| deleteMessage | HTTP DELETE /dm/conversations/:conversationId/messages/:messageId | conversationId: string; messageId: string | Promise<{ ok: true }> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | deleteDm | Not present | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| markRead | HTTP POST /dm/conversations/:conversationId/read | conversationId: string | Promise<{ ok: true }> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | readDm | Not present | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| getPresence | HTTP GET /presence?ids={,} | ids: string[] | Promise<Record<string, PresenceStatus>> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | presence | missing backend | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| heartbeatPresence | HTTP POST /me/presence/heartbeat | active: PresenceHeartbeatRequest['active']; clientId: PresenceHeartbeatRequest['clientId'] | Promise<{ ok: true }> | req: presenceHeartbeatRequestSchema; res: apiOkResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | presenceHeartbeat | Not present | OK | No route-level change indicated by this inventory. |
| setPresence | HTTP PATCH /me/presence | mode: 'online' \| 'offline' | Promise<{ presence: PresenceStatus }> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | setPresence | missing backend | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| recentDms | HTTP GET /dm/conversations?limit=:limit | limit?: number | Promise<Conversation[]> | req: —; res: dmConversationsResponseSchema | pagination-or-limit, ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | dmList | Not present | OK | No route-level change indicated by this inventory. |
| setConversationMuted | HTTP PATCH /dm/conversations/:conversationId | conversationId: string; muted: boolean | Promise<Conversation> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | muteDm | Not present | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| hideConversation | HTTP DELETE /dm/conversations/:conversationId | conversationId: string | Promise<{ ok: true }> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | hideDm | Not present | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |

### Discover, Home and birthdays

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| sendFeedback | HTTP POST /feedback | data: { category: 'bug' \| 'idea' \| 'other'; message: string; screenshotUrl?: string; } | Promise<{ ok: true }> | req: feedbackRequestSchema; res: apiOkResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | feedback | missing backend | OK | No route-level change indicated by this inventory. |
| discover | HTTP GET /discover | — | Promise<DiscoverResponse> | req: —; res: discoverResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | discover | missing backend | OK | No route-level change indicated by this inventory. |
| dismissPerson | HTTP POST /discover/people/:id/dismiss | id: string | Promise<{ ok: true }> | req: —; res: apiOkResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | dismissPerson | missing backend | OK | No route-level change indicated by this inventory. |

### Events

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| upcomingEvents | HTTP GET /events/upcoming?{query} | limit?: number | Promise<UpcomingEventsPage> | req: upcomingEventsQuerySchema; res: upcomingEventsPageSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | upcomingEvents | Not present | OK | No route-level change indicated by this inventory. |

### Lists

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| listItems | HTTP GET /assets/:assetId/items | assetId: string | Promise<AssetItem[]> | req: —; res: — | ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | listBoardItems | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| createItem | HTTP POST /assets/:assetId/items | assetId: string; data: Partial<AssetItem> | Promise<AssetItem> | req: —; res: — | ordered-results, mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | createBoardItem | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| deleteItem | HTTP DELETE /assets/:assetId/items/:itemId | assetId: string; itemId: string | Promise<{ ok: true }> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | deleteBoardItem | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |

### Media

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| uploadCommunityImage | HTTP POST /communities/:id/media/:kind | id: string; kind: 'icon' \| 'banner'; file: File; onProgress?: (percent: number) => void | Promise<CommunityImageResponse> | req: —; res: communityImageResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | uploadCommunityImage | Not present | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |

### Mentions

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| listMentions | HTTP GET /dm/conversations/:roomId/mentions?unread=true | scope: MentionScope; roomId: string | Promise<MentionRecord[]> | req: mentionScopeSchema; res: mentionRecordSchema | ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | dmMentions | missing backend | OK | No route-level change indicated by this inventory. |
| listMentions | HTTP GET /assets/:roomId/mentions?unread=true | scope: MentionScope; roomId: string | Promise<MentionRecord[]> | req: mentionScopeSchema; res: mentionRecordSchema | ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | chatMentions | shape mismatch | OK | No route-level change indicated by this inventory. |
| markMentionsSeen | HTTP POST /dm/conversations/:roomId/mentions/seen | scope: MentionScope; roomId: string; data: { messageIds?: string[]; all?: true }; options?: { keepalive?: boolean } | Promise<{ ok: true }> | req: mentionScopeSchema, mentionSeenRequestSchema; res: apiOkResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | markDmMentionsSeen | missing backend | OK | No route-level change indicated by this inventory. |
| markMentionsSeen | HTTP POST /assets/:roomId/mentions/seen | scope: MentionScope; roomId: string; data: { messageIds?: string[]; all?: true }; options?: { keepalive?: boolean } | Promise<{ ok: true }> | req: mentionScopeSchema, mentionSeenRequestSchema; res: apiOkResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | seenChatMentions | shape mismatch | OK | No route-level change indicated by this inventory. |
| mentionableMembers | HTTP GET /dm/conversations/:roomId/mentionable?{query} | scope: MentionScope; roomId: string; params?: { q?: string; cursor?: string; limit?: number } | Promise<Paginated<MentionableMember>> | req: mentionScopeSchema, mentionableQuerySchema; res: mentionableMembersPageSchema | pagination-or-limit, ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | dmMentionable | missing backend | OK | No route-level change indicated by this inventory. |
| mentionableMembers | HTTP GET /dm/conversations/:roomId/mentionable | scope: MentionScope; roomId: string; params?: { q?: string; cursor?: string; limit?: number } | Promise<Paginated<MentionableMember>> | req: mentionScopeSchema, mentionableQuerySchema; res: mentionableMembersPageSchema | pagination-or-limit, ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | dmMentionable | missing backend | OK | No route-level change indicated by this inventory. |
| mentionableMembers | HTTP GET /assets/:roomId/mentionable?{query} | scope: MentionScope; roomId: string; params?: { q?: string; cursor?: string; limit?: number } | Promise<Paginated<MentionableMember>> | req: mentionScopeSchema, mentionableQuerySchema; res: mentionableMembersPageSchema | pagination-or-limit, ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | assetMentionable | missing backend | OK | No route-level change indicated by this inventory. |
| mentionableMembers | HTTP GET /assets/:roomId/mentionable | scope: MentionScope; roomId: string; params?: { q?: string; cursor?: string; limit?: number } | Promise<Paginated<MentionableMember>> | req: mentionScopeSchema, mentionableQuerySchema; res: mentionableMembersPageSchema | pagination-or-limit, ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | assetMentionable | missing backend | OK | No route-level change indicated by this inventory. |

### Messages

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| listPosts | HTTP GET /assets/:assetId/posts?after=:after | assetId: string; opts?: { cursor?: string; after?: string } | Promise<Paginated<Post>> | req: —; res: — | ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | listPosts | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| listPosts | HTTP GET /assets/:assetId/posts?cursor=:cursor | assetId: string; opts?: { cursor?: string; after?: string } | Promise<Paginated<Post>> | req: —; res: — | ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | listPosts | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| listPosts | HTTP GET /assets/:assetId/posts | assetId: string; opts?: { cursor?: string; after?: string } | Promise<Paginated<Post>> | req: —; res: — | ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | listPosts | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| createPost | HTTP POST /assets/:assetId/posts | assetId: string; data: { content: string; media?: Post['media']; replyToId?: string; replyPreview?: ReplyPreview; } | Promise<Post> | req: —; res: — | ordered-results, mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | createPost | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |

### Notifications

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| setCommunityNotification | HTTP PATCH /me/communities/:communityId/notification | communityId: string; value: CommunityNotification | Promise<{ ok: true }> | req: —; res: apiOkResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | communityNotification | missing backend | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |

### Other

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| getClientVersion | HTTP GET /meta/client | — | Promise<{ minClientVersion: string; latestVersion: string }> | req: —; res: clientVersionSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | getClientVersion | Not present | OK | No route-level change indicated by this inventory. |

### Projects

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| listProjects | HTTP GET /assets/:assetId/projects | assetId: string | Promise<Project[]> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | listProjects | missing backend | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| createProject | HTTP POST /assets/:assetId/projects | assetId: string; data: Partial<Project> | Promise<Project> | req: —; res: — | mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | createProject | missing backend | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |

### Ranks

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| getPublicRank | HTTP GET /users/:username/rank | username: string | Promise<PublicRank> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | publicRank | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| getMyRank | HTTP GET /me/rank | — | Promise<MeRank> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | myRank | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| markRankSeen | HTTP POST /me/rank/seen | — | Promise<RankSeen> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | markSeen | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |

### Reactions

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| setMyReaction | HTTP PUT /dm/messages/:messageId/reactions/me | scope: ReactionScope; roomId: string; messageId: string; emoji: string; clientId: string | Promise<ReactionSummaryResponse> | req: reactionMeBodySchema; res: reactionSummaryResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | setDmMyReaction | OK | OK | No route-level change indicated by this inventory. |
| setMyReaction | HTTP PUT /messages/:messageId/reactions/me | scope: ReactionScope; roomId: string; messageId: string; emoji: string; clientId: string | Promise<ReactionSummaryResponse> | req: reactionMeBodySchema; res: reactionSummaryResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | setAssetMyReaction | OK | OK | No route-level change indicated by this inventory. |
| removeMyReaction | HTTP DELETE /dm/messages/:messageId/reactions/me | scope: ReactionScope; roomId: string; messageId: string; clientId: string | Promise<ReactionSummaryResponse> | req: —; res: reactionSummaryResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | removeDmMyReaction | shape mismatch (schemas unverified) | OK | No route-level change indicated by this inventory. |
| removeMyReaction | HTTP DELETE /messages/:messageId/reactions/me | scope: ReactionScope; roomId: string; messageId: string; clientId: string | Promise<ReactionSummaryResponse> | req: —; res: reactionSummaryResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | removeAssetMyReaction | shape mismatch (schemas unverified) | OK | No route-level change indicated by this inventory. |
| listReactionUsers | HTTP GET /dm/messages/:messageId/reactions/:emoji/users?{query} | scope: ReactionScope; roomId: string; messageId: string; emoji: string; cursor?: string | Promise<Paginated<ReactionUser>> | req: reactionPathSchema, reactionUsersQuerySchema; res: reactionUsersPageSchema | pagination-or-limit, mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | dmReactionUsers | OK | OK | No route-level change indicated by this inventory. |
| listReactionUsers | HTTP GET /dm/messages/:messageId/reactions/:emoji/users | scope: ReactionScope; roomId: string; messageId: string; emoji: string; cursor?: string | Promise<Paginated<ReactionUser>> | req: reactionPathSchema, reactionUsersQuerySchema; res: reactionUsersPageSchema | pagination-or-limit, mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | dmReactionUsers | OK | OK | No route-level change indicated by this inventory. |
| listReactionUsers | HTTP GET /messages/:messageId/reactions/:emoji/users?{query} | scope: ReactionScope; roomId: string; messageId: string; emoji: string; cursor?: string | Promise<Paginated<ReactionUser>> | req: reactionPathSchema, reactionUsersQuerySchema; res: reactionUsersPageSchema | pagination-or-limit, mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | assetReactionUsers | OK | OK | No route-level change indicated by this inventory. |
| listReactionUsers | HTTP GET /messages/:messageId/reactions/:emoji/users | scope: ReactionScope; roomId: string; messageId: string; emoji: string; cursor?: string | Promise<Paginated<ReactionUser>> | req: reactionPathSchema, reactionUsersQuerySchema; res: reactionUsersPageSchema | pagination-or-limit, mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | assetReactionUsers | OK | OK | No route-level change indicated by this inventory. |
| subscribeReactionEvents | SSE GET /reactions/stream?{query} | scope: ReactionScope; roomId: string; listener: (event: ReactionStreamEvent) => void | () => void | req: —; res: — | realtime-reaction-events, mutates-mock-state | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | — | OK | OK | No route-level change indicated by this inventory. |

### Search

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| search | HTTP GET /search?{query} | q: string; options: { type: 'people' \| 'communities'; limit?: number; cursor?: string; signal?: AbortSignal } | Promise<SearchPage> | req: searchQuerySchema; res: searchPageSchema | pagination-or-limit, ordered-results | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | search | missing backend | OK | No route-level change indicated by this inventory. |
| searchSuggested | HTTP GET /search/suggested | — | Promise<SearchSuggested> | req: —; res: searchSuggestedSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | searchSuggested | missing backend | OK | No route-level change indicated by this inventory. |

### Unread and sequence counters

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| unreadCount | HTTP GET /me/unread | — | Promise<{ unread: number; mentions: number }> | req: —; res: unreadSummarySchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | unreadSummary | shape mismatch (schemas unverified) | OK | No route-level change indicated by this inventory. |

### Users, profile and settings

| Client method | Endpoint | Request | Response | Shared schemas (request / response) | Mock behaviors | Flag | PROPOSED | Backend handler | Before (Phase 1) | After (current) | Recommended owner/action |
|---|---|---|---|---|---|---|---|---|---|---|---|
| usernameAvailable | HTTP GET /users/username-available?u=:u | username: string | Promise<{ available: boolean }> | req: usernameAvailableQuerySchema; res: usernameAvailableResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | usernameAvailable | shape mismatch | OK | No route-level change indicated by this inventory. |
| me | HTTP GET /me | — | Promise<User> | req: —; res: userSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | me | shape mismatch | OK | No route-level change indicated by this inventory. |
| updateMe | HTTP PATCH /me | data: UserUpdate | Promise<User> | req: userUpdateSchema; res: userSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | updateMe | shape mismatch (schemas unverified) | OK | No route-level change indicated by this inventory. |
| setAvatar | HTTP PUT /me/avatar | data: SetAvatarRequest | Promise<SetAvatarResponse> | req: setAvatarRequestSchema; res: setAvatarResponseSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | setAvatar | Not present | OK | No route-level change indicated by this inventory. |
| getSettings | HTTP GET /me/settings | — | Promise<UserSettings> | req: —; res: userSettingsSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | settings | shape mismatch | OK | No route-level change indicated by this inventory. |
| updateSettings | HTTP PATCH /me/settings | data: Partial<UserSettings> | Promise<UserSettings> | req: userSettingsUpdateSchema; res: userSettingsSchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | updateSettings | shape mismatch | OK | No route-level change indicated by this inventory. |
| deleteAccount | HTTP DELETE /me | username: string | Promise<{ ok: true }> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | no | deleteMe | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |
| myCommunities | HTTP GET /me/communities | — | Promise<Community[]> | req: —; res: communitySchema | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | myCommunities | shape mismatch (schemas unverified) | OK | No route-level change indicated by this inventory. |
| getProfile | HTTP GET /u/:username | username: string | Promise<Profile> | req: —; res: — | — | NEXT_PUBLIC_USE_MOCK (global; selects mockApi or realApi) | yes | publicProfile | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | Add shared request/response schemas on both sides before enabling real data. |

### Internal transport operation

| Operation | Endpoint | Before (Phase 1) | After (current) |
|---|---|---|---|
| refreshSession | POST /auth/refresh | OK | OK |

## Backend route inventory

All reflected gateway routes are included, including backend-only routes and operational endpoints.
`No direct route-handler limiter detected` does not prove that downstream services have no rate limit.

### Assets

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/asset-catalog | catalog | communities/assets | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | getAssetCatalog | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/platform.controller.ts:77 |
| GET /v1/communities/:slug/assets | assets | communities/assets | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | listCommunityAssets | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/platform.controller.ts:1103 |
| PUT /v1/communities/:slug/assets/order | reorderAssets | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | assetOrderSchema (local) | No direct route-handler limiter detected | reorderCommunityAssets | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/platform.controller.ts:1133 |
| PATCH /v1/assets/:id/permissions | updateAssetPermissions | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | updateAssetPermissionsRequestSchema (shared) | assetSchema (shared) | No direct route-handler limiter detected | updateAssetPermissions | shape mismatch (schemas unverified) | OK | backend/gateway/src/platform.controller.ts:1171 |
| POST /v1/communities/:slug/assets | addAsset | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | addCommunityAssetRequestSchema (shared) | assetSchema (shared) | No direct route-handler limiter detected | addAsset, createCommunityAsset | shape mismatch (schemas unverified) | OK | backend/gateway/src/platform.controller.ts:1276 |
| GET /v1/communities/:slug/assets/:key | resolveAsset | communities/assets | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/platform.controller.ts:1359 |
| DELETE /v1/assets/:id | deleteAsset | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | deleteAsset | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/platform.controller.ts:1381 |
| POST /v1/assets/:id/read | markAssetRead | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | readCursorSchema (local) | No direct route-handler limiter detected | markAssetRead | path mismatch | shape mismatch (schemas unverified) | backend/gateway/src/conversation.controller.ts:319 |
| GET /v1/assets/:id/entries | listEntries | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/content.controller.ts:253 |
| POST /v1/assets/:id/entries | createEntry | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/content.controller.ts:263 |

### Auth and sessions

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/auth/google/start | startGoogle | auth/users/settings | public | JwtAuthGuard (global) | — | authGoogleStartQuerySchema (shared) | — | No direct route-handler limiter detected | googleStart | Not present | OK | backend/gateway/src/identity.controller.ts:392 |
| GET /v1/auth/google/reauth | startGoogleReauthentication | auth/users/settings | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | No typed client operation | Not present | missing frontend | backend/gateway/src/identity.controller.ts:408 |
| GET /v1/auth/google/callback | googleCallback | auth/users/settings | public | JwtAuthGuard (global) | — | authGoogleCallbackQuerySchema (shared) | — | this.consumeLimit( 'google_callback_ip', hmac(this.codePepper, request.ip \|\| 'unknown'), 20, 60_000 ) | googleCallback | Not present | OK | backend/gateway/src/identity.controller.ts:514 |
| POST /v1/auth/request-code | requestCode | auth/users/settings | public | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | authRequestCodeRequestSchema (shared) | authRequestCodeResponseSchema (shared) | this.consumeLimit('auth_code_email', emailHash, 5, 60 * 60 * 1000); this.consumeLimit('auth_code_ip', ipHash, 10, 60 * 60 * 1000) | requestCode | shape mismatch | OK | backend/gateway/src/identity.controller.ts:795 |
| POST /v1/auth/verify-code | verifyCode | auth/users/settings | public | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | authVerifyCodeRequestSchema (shared) | authVerifyCodeResponseSchema (shared) | this.consumeLimit('auth_verify_email', emailHash, 10, 10 * 60 * 1000); this.consumeLimit('auth_verify_ip', ipHash, 20, 10 * 60 * 1000) | verifyCode | shape mismatch | OK | backend/gateway/src/identity.controller.ts:837 |
| POST /v1/auth/signup | signup | auth/users/settings | public | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | authSignupRequestSchema (shared) | authSignupResponseSchema (shared) | this.consumeLimit( 'auth_signup_ip', hmac(this.codePepper, request.ip \|\| 'unknown'), 10, 60 * 60 * 1000 ) | signup | shape mismatch | OK | backend/gateway/src/identity.controller.ts:916 |
| POST /v1/auth/refresh | refresh | auth/users/settings | public | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | apiOkResponseSchema (shared) | this.consumeLimit('auth_refresh_token', tokenHash, 30, 10 * 60 * 1000); this.consumeLimit( 'auth_refresh_ip', hmac(this.codePepper, request.ip \|\| 'unknown'), 60, 10 * 60 * 1000 ) | — | OK | OK | backend/gateway/src/identity.controller.ts:1023 |
| GET /v1/auth/sessions | sessions | auth/users/settings | authenticated cookie session | JwtAuthGuard (global) | — | — | authSessionSchema (shared) | No direct route-handler limiter detected | listSessions | shape mismatch | OK | backend/gateway/src/identity.controller.ts:1161 |
| GET /v1/me/sessions | sessionDevices | auth/users/settings | authenticated cookie session | JwtAuthGuard (global) | — | — | sessionDeviceSchema (shared) | No direct route-handler limiter detected | listSessionDevices | Not present | OK | backend/gateway/src/identity.controller.ts:1181 |
| POST /v1/me/email-change/start | startEmailChange | auth/users/settings | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | emailChangeStartSchema (shared) | apiOkResponseSchema (shared) | this.consumeLimit('email_change_user', userId, 3, 60 * 60 * 1000); this.consumeLimit( 'email_change_ip', hmac(this.codePepper, request.ip \|\| 'unknown'), 10, 60 * 60 * 1000 ) | startEmailChange | Not present | OK | backend/gateway/src/identity.controller.ts:1203 |
| POST /v1/me/email-change/verify | verifyEmailChange | auth/users/settings | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | emailChangeVerifySchema (shared) | apiOkResponseSchema (shared) | this.consumeLimit('email_change_verify', userId, 10, 10 * 60 * 1000) | verifyEmailChange | Not present | OK | backend/gateway/src/identity.controller.ts:1255 |
| DELETE /v1/auth/sessions/:id | revokeSession | auth/users/settings | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | revokeSession | shape mismatch (schemas unverified) | OK | backend/gateway/src/identity.controller.ts:1306 |
| POST /v1/auth/logout-all | logoutAll | auth/users/settings | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | logoutAll | shape mismatch (schemas unverified) | OK | backend/gateway/src/identity.controller.ts:1318 |
| POST /v1/auth/logout-others | logoutOtherSessions | auth/users/settings | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | logoutOtherSessions | Not present | OK | backend/gateway/src/identity.controller.ts:1333 |
| GET /v1/schools | schools | auth/users/settings | public | JwtAuthGuard (global) | — | schoolSearchQuerySchema (shared) | schoolSchema (shared) | No direct route-handler limiter detected | listSchools | OK | OK | backend/gateway/src/identity.controller.ts:1362 |
| POST /v1/auth/logout | logout | auth/users/settings | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | logout | shape mismatch (schemas unverified) | OK | backend/gateway/src/identity.controller.ts:1605 |
| POST /v1/uploads/sign | signUpload | gateway | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | uploadSignRequestSchema (shared) | uploadSignResponseSchema (shared) | No direct route-handler limiter detected | signUpload | Not present | OK | backend/gateway/src/utility.controller.ts:180 |
| GET /v1/discover/new-students | newFromSchool | gateway | authenticated cookie session | JwtAuthGuard (global) | — | newSchoolQuerySchema (shared) | newSchoolPageSchema (shared) | No direct route-handler limiter detected | newFromSchool | Not present | OK | backend/gateway/src/utility.controller.ts:386 |

### Blocking, reports and moderation

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/me/blocks | listBlockedUsers | auth/users/settings | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | listBlocked | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/identity.controller.ts:1546 |
| POST /v1/me/blocks | blockUser | auth/users/settings | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | blockUser | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/identity.controller.ts:1562 |
| DELETE /v1/me/blocks/:username | unblockUser | auth/users/settings | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | unblockUser | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/identity.controller.ts:1592 |
| POST /v1/reports | createReport | moderation | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | this.rateLimiter.consume("moderation:report", reporterId, { limit: 5, windowMs: 60 * 60_000 }) | reportUser | missing frontend | shape mismatch (schemas unverified) | backend/gateway/src/moderation.controller.ts:139 |
| GET /v1/communities/:slug/reports | listReports | moderation | authenticated cookie session | JwtAuthGuard (global) | — | — | reportStatusSchema (local) | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/moderation.controller.ts:162 |
| POST /v1/reports/:id/resolve | resolveReport | moderation | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/moderation.controller.ts:193 |
| GET /v1/communities/:slug/timeouts | listTimeouts | moderation | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/moderation.controller.ts:248 |
| POST /v1/communities/:slug/timeouts/:userId | createTimeout | moderation | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/moderation.controller.ts:264 |
| DELETE /v1/communities/:slug/timeouts/:userId | removeTimeout | moderation | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/moderation.controller.ts:310 |
| GET /v1/communities/:slug/bans | listBans | moderation | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/moderation.controller.ts:334 |
| POST /v1/communities/:slug/bans | createBan | moderation | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/moderation.controller.ts:350 |
| DELETE /v1/communities/:slug/bans/:userId | removeBan | moderation | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/moderation.controller.ts:417 |

### Boards

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/assets/:id/items | listBoardItems | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | listItems | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/content.controller.ts:292 |
| POST /v1/assets/:id/items | createBoardItem | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | createItem | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/content.controller.ts:302 |
| DELETE /v1/assets/:id/items/:itemId | deleteBoardItem | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | deleteItem | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/content.controller.ts:316 |

### Campaigns

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| POST /v1/assets/:id/campaigns | createCampaign | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/content.controller.ts:375 |
| GET /v1/assets/:id/campaigns | listCampaigns | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | listCampaigns | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/content.controller.ts:398 |
| POST /v1/campaigns/:id/join | joinCampaign | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | shape mismatch (schemas unverified) | missing frontend | backend/gateway/src/content.controller.ts:408 |

### Communities

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| POST /v1/communities | createCommunity | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | createCommunityRequestSchema (shared) | communityDetailSchema (shared) | No direct route-handler limiter detected | createCommunity | shape mismatch (schemas unverified) | OK | backend/gateway/src/platform.controller.ts:83 |
| GET /v1/communities/:slug | community | communities/assets | public | JwtAuthGuard (global) | — | — | communityDetailSchema (shared) | No direct route-handler limiter detected | getCommunity | shape mismatch (schemas unverified) | OK | backend/gateway/src/platform.controller.ts:208 |
| PATCH /v1/communities/:slug | updateCommunity | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | updateCommunityRequestSchema (shared) | communityDetailSchema (shared) | No direct route-handler limiter detected | updateCommunity | missing frontend | OK | backend/gateway/src/platform.controller.ts:382 |
| POST /v1/communities/:slug/transfer | transferCommunityOwnership | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | transferCommunityOwnershipRequestSchema (shared) | apiOkResponseSchema (shared) | No direct route-handler limiter detected | transferCommunityOwnership | Not present | OK | backend/gateway/src/platform.controller.ts:437 |
| DELETE /v1/communities/:slug | deleteCommunity | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | deleteCommunityResponseSchema (shared) | No direct route-handler limiter detected | deleteCommunity | Not present | OK | backend/gateway/src/platform.controller.ts:481 |
| GET /v1/explore/communities | exploreCommunities | communities/assets | public | JwtAuthGuard (global) | — | exploreQuerySchema (local) | — | No direct route-handler limiter detected | exploreCommunities | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/platform.controller.ts:511 |
| GET /v1/communities/:slug/members | communityMembers | communities/assets | authenticated cookie session | JwtAuthGuard (global) | — | communityRoleSchema (shared) | communityMembersSchema (shared) | No direct route-handler limiter detected | listCommunityMembers | shape mismatch (schemas unverified) | OK | backend/gateway/src/platform.controller.ts:980 |
| PATCH /v1/communities/:slug/members/:userId | updateCommunityMember | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | updateCommunityMemberRequestSchema (shared) | apiOkResponseSchema (shared) | No direct route-handler limiter detected | updateCommunityMember | missing frontend | OK | backend/gateway/src/platform.controller.ts:1038 |
| DELETE /v1/communities/:slug/members/:userId | removeCommunityMember | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | apiOkResponseSchema (shared) | No direct route-handler limiter detected | removeCommunityMember | missing frontend | OK | backend/gateway/src/platform.controller.ts:1063 |
| PATCH /v1/assets/:id | updateCommunityAsset | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | updateCommunityAssetRequestSchema (shared) | assetSchema (shared) | No direct route-handler limiter detected | updateCommunityAsset | Not present | OK | backend/gateway/src/platform.controller.ts:1212 |
| GET /v1/communities/:slug/audit-log | communityAuditLog | moderation | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/moderation.controller.ts:441 |

### DMs and presence

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/dm/conversations | dmList | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global) | — | — | dmConversationsResponseSchema (shared) | No direct route-handler limiter detected | listConversations, recentDms | missing frontend | OK | backend/gateway/src/conversation.controller.ts:473 |
| POST /v1/dm/conversations | createDm | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | dmStartRequestSchema (shared) | dmStartResponseSchema (shared) | No direct route-handler limiter detected | getOrCreateConversation | missing frontend | OK | backend/gateway/src/conversation.controller.ts:526 |
| GET /v1/dm/conversations/:id/messages | dmMessages | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global) | — | dmMessageQuerySchema (shared) | dmMessagesPageSchema (shared) | this.rateLimiter?.consume("dm-messages-read", userId, { limit: 120, windowMs: 60_000, }) | listMessages | path mismatch | OK | backend/gateway/src/conversation.controller.ts:558 |
| POST /v1/dm/conversations/:id/messages | sendDm | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | dmMessageSchema (shared) | this.rateLimiter?.consume("dm-send-user", userId, { limit: 30, windowMs: 60_000, }); this.rateLimiter?.consume( "dm-send-conversation", `${userId}:${id}`, { limit: 30, windowMs: 60_000 }, ) | sendMessage | path mismatch | shape mismatch (schemas unverified) | backend/gateway/src/conversation.controller.ts:639 |
| GET /v1/dm/conversations/:id | getDm | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | getConversation | Not present | shape mismatch (schemas unverified) | backend/gateway/src/conversation.controller.ts:763 |
| DELETE /v1/dm/conversations/:conversationId/messages/:messageId | deleteDm | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | deleteMessage | Not present | shape mismatch (schemas unverified) | backend/gateway/src/conversation.controller.ts:796 |
| PATCH /v1/dm/conversations/:id | muteDm | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | setConversationMuted | Not present | shape mismatch (schemas unverified) | backend/gateway/src/conversation.controller.ts:811 |
| DELETE /v1/dm/conversations/:id | hideDm | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | hideConversation | Not present | shape mismatch (schemas unverified) | backend/gateway/src/conversation.controller.ts:823 |
| POST /v1/dm/conversations/:id/read | readDm | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | readCursorSchema (local) | No direct route-handler limiter detected | markRead | path mismatch | shape mismatch (schemas unverified) | backend/gateway/src/conversation.controller.ts:837 |
| GET /v1/presence | presence | gateway | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | getPresence | Not present | shape mismatch (schemas unverified) | backend/gateway/src/utility.controller.ts:202 |
| POST /v1/me/presence/heartbeat | presenceHeartbeat | gateway | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | presenceHeartbeatRequestSchema (shared) | apiOkResponseSchema (shared) | No direct route-handler limiter detected | heartbeatPresence | Not present | OK | backend/gateway/src/utility.controller.ts:219 |
| PATCH /v1/me/presence | setPresence | gateway | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | presenceSchema (local) | No direct route-handler limiter detected | setPresence | Not present | shape mismatch (schemas unverified) | backend/gateway/src/utility.controller.ts:230 |

### Discover, Home and birthdays

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| POST /v1/feedback | feedback | gateway | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | feedbackRequestSchema (shared) | apiOkResponseSchema (shared) | No direct route-handler limiter detected | sendFeedback | Not present | OK | backend/gateway/src/utility.controller.ts:156 |
| GET /v1/discover | discover | gateway | authenticated cookie session | JwtAuthGuard (global) | — | — | discoverResponseSchema (shared) | No direct route-handler limiter detected | discover | Not present | OK | backend/gateway/src/utility.controller.ts:517 |
| POST /v1/discover/people/:id/dismiss | dismissPerson | gateway | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | apiOkResponseSchema (shared) | No direct route-handler limiter detected | dismissPerson | Not present | OK | backend/gateway/src/utility.controller.ts:612 |

### Events

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/assets/:id/events | listEvents | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/content.controller.ts:209 |
| POST /v1/assets/:id/events | createEvent | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/content.controller.ts:219 |
| PUT /v1/events/:id/rsvp | rsvp | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/content.controller.ts:235 |
| GET /v1/events/upcoming | upcomingEvents | gateway | authenticated cookie session | JwtAuthGuard (global) | — | upcomingEventsQuerySchema (shared) | upcomingEventsPageSchema (shared) | No direct route-handler limiter detected | upcomingEvents | Not present | OK | backend/gateway/src/utility.controller.ts:480 |

### Health and readiness

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /healthz | health | health | public | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | — | OK (operational) | OK (operational) | backend/gateway/src/health.controller.ts:23 |
| GET /readyz | readiness | health | public | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | — | OK (operational) | OK (operational) | backend/gateway/src/health.controller.ts:31 |
| GET /metrics | metrics | health | public | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | — | OK (operational) | OK (operational) | backend/gateway/src/health.controller.ts:72 |

### Media

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| POST /v1/communities/:id/media/:kind | uploadCommunityImage | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | communityImageResponseSchema (shared) | No direct route-handler limiter detected | uploadCommunityImage | Not present | shape mismatch (schemas unverified) | backend/gateway/src/platform.controller.ts:226 |

### Mentions

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/assets/:id/mentions | chatMentions | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global) | — | — | mentionRecordSchema (shared) | No direct route-handler limiter detected | listMentions | shape mismatch | OK | backend/gateway/src/conversation.controller.ts:345 |
| POST /v1/assets/:id/mentions/seen | seenChatMentions | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | mentionSeenRequestSchema (shared) | apiOkResponseSchema (shared) | No direct route-handler limiter detected | markMentionsSeen | shape mismatch | OK | backend/gateway/src/conversation.controller.ts:368 |
| GET /v1/assets/:id/mentionable | assetMentionable | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global) | — | mentionableQuerySchema (shared) | mentionableMembersPageSchema (shared) | No direct route-handler limiter detected | mentionableMembers | Not present | OK | backend/gateway/src/conversation.controller.ts:397 |
| GET /v1/dm/conversations/:id/mentionable | dmMentionable | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global) | — | mentionableQuerySchema (shared) | mentionableMembersPageSchema (shared) | No direct route-handler limiter detected | mentionableMembers | Not present | OK | backend/gateway/src/conversation.controller.ts:437 |
| GET /v1/dm/conversations/:roomId/mentions | dmMentions | gateway | authenticated cookie session | JwtAuthGuard (global) | — | — | mentionRecordSchema (shared) | No direct route-handler limiter detected | listMentions | Not present | OK | backend/gateway/src/utility.controller.ts:241 |
| POST /v1/dm/conversations/:roomId/mentions/seen | markDmMentionsSeen | gateway | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | mentionSeenRequestSchema (shared) | apiOkResponseSchema (shared) | No direct route-handler limiter detected | markMentionsSeen | Not present | OK | backend/gateway/src/utility.controller.ts:263 |

### Messages

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/assets/:id/messages | chatMessages | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | No typed client operation | path mismatch | missing frontend | backend/gateway/src/conversation.controller.ts:169 |
| POST /v1/assets/:id/messages | sendChat | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | path mismatch | missing frontend | backend/gateway/src/conversation.controller.ts:201 |
| PATCH /v1/messages/:id | editChat | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/conversation.controller.ts:288 |
| DELETE /v1/messages/:id | deleteChat | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/conversation.controller.ts:304 |
| GET /v1/assets/:id/posts | listPosts | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | listPosts | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/content.controller.ts:157 |
| POST /v1/assets/:id/posts | createPost | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | createPost | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/content.controller.ts:183 |

### Notifications

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| PATCH /v1/me/communities/:communityId/notification | communityNotification | gateway | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | notificationSchema (local), apiOkResponseSchema (shared) | No direct route-handler limiter detected | setCommunityNotification | Not present | shape mismatch (schemas unverified) | backend/gateway/src/utility.controller.ts:167 |

### Other

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/config | getConfig | system/config | public | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | — | OK (operational) | OK (operational) | backend/gateway/src/gateway.controller.ts:13 |
| GET /v1/meta/client | getClientVersion | system/config | public | JwtAuthGuard (global) | — | — | clientVersionSchema (shared) | No direct route-handler limiter detected | getClientVersion | Not present | OK | backend/gateway/src/gateway.controller.ts:32 |
| POST /v1/communities/:slug/join | join | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | joinCommunity | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/platform.controller.ts:588 |
| DELETE /v1/communities/:slug/membership | leave | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | leaveCommunity | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/platform.controller.ts:630 |
| DELETE /v1/communities/:slug/join-request | cancelJoinRequest | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/platform.controller.ts:656 |
| GET /v1/communities/:slug/join-requests | listJoinRequests | communities/assets | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/platform.controller.ts:670 |
| POST /v1/communities/:slug/join-requests/:id/decision | decideJoinRequest | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | joinRequestDecisionSchema (local) | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/platform.controller.ts:696 |
| GET /v1/communities/:slug/invites | listInvites | communities/assets | authenticated cookie session | JwtAuthGuard (global) | — | — | communityInviteListSchema (shared) | No direct route-handler limiter detected | listCommunityInvites | missing frontend | OK | backend/gateway/src/platform.controller.ts:759 |
| POST /v1/communities/:slug/invites | createInvite | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | createCommunityInviteRequestSchema (shared) | communityInviteCreateResponseSchema (shared) | No direct route-handler limiter detected | createCommunityInvite | missing frontend | OK | backend/gateway/src/platform.controller.ts:793 |
| DELETE /v1/communities/:slug/invites/:code | revokeInvite | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | apiOkResponseSchema (shared) | No direct route-handler limiter detected | revokeCommunityInvite | missing frontend | OK | backend/gateway/src/platform.controller.ts:831 |
| GET /v1/invites/:code | previewInvite | communities/assets | public | JwtAuthGuard (global) | — | — | communityInvitePreviewSchema (shared) | No direct route-handler limiter detected | previewCommunityInvite | missing frontend | OK | backend/gateway/src/platform.controller.ts:863 |
| POST /v1/invites/:code/accept | acceptInvite | communities/assets | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | apiOkResponseSchema (shared) | No direct route-handler limiter detected | acceptCommunityInvite | missing frontend | OK | backend/gateway/src/platform.controller.ts:893 |
| PUT /v1/entries/:id/save | saveEntry | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/content.controller.ts:277 |
| POST /v1/tasks/:id/complete | completeTask | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | No typed client operation | shape mismatch (schemas unverified) | missing frontend | backend/gateway/src/content.controller.ts:423 |
| POST /v1/client-errors | clientError | gateway | public | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | clientErrorReportRequestSchema (shared) | apiOkResponseSchema (shared) | this.limiter.consume("client-error", rateLimitKey, { limit: 10, windowMs: 60_000, }) | No typed client operation | Not present | missing frontend | backend/gateway/src/utility.controller.ts:545 |
| GET /v1/stream | stream | gateway | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | No typed client operation | Not present | missing frontend | backend/gateway/src/utility.controller.ts:572 |
| PUT /v1/stream/rooms | subscribeRoom | gateway | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | apiOkResponseSchema (shared) | No direct route-handler limiter detected | No typed client operation | Not present | missing frontend | backend/gateway/src/utility.controller.ts:597 |
| DELETE /v1/stream/rooms | unsubscribeRoom | gateway | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | apiOkResponseSchema (shared) | No direct route-handler limiter detected | No typed client operation | Not present | missing frontend | backend/gateway/src/utility.controller.ts:605 |

### Projects

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/assets/:id/projects | listProjects | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | listProjects | Not present | shape mismatch (schemas unverified) | backend/gateway/src/content.controller.ts:338 |
| POST /v1/assets/:id/projects | createProject | assets/feeds/events/lists/boards/campaigns | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | createProject | Not present | shape mismatch (schemas unverified) | backend/gateway/src/content.controller.ts:348 |

### Ranks

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/users/:username/rank | publicRank | ranks | public | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | getPublicRank | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/reputation.controller.ts:36 |
| GET /v1/me/rank | myRank | ranks | authenticated cookie session | JwtAuthGuard (global) | — | — | — | this.rateLimiter.consume("rank_me", user.id, { limit: 30, windowMs: 60_000 }) | getMyRank | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/reputation.controller.ts:50 |
| POST /v1/me/rank/seen | markSeen | ranks | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | markRankSeen | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/reputation.controller.ts:80 |

### Reactions

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| PUT /v1/messages/:id/reactions/me | setAssetMyReaction | reactions | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | reactionMessageIdParamsSchema (shared), reactionMeBodySchema (shared) | reactionSummaryResponseSchema (shared) | No direct route-handler limiter detected | setMyReaction | OK | OK | backend/gateway/src/reactions.controller.ts:54 |
| DELETE /v1/messages/:id/reactions/me | removeAssetMyReaction | reactions | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | reactionMessageIdParamsSchema (shared) | reactionSummaryResponseSchema (shared) | No direct route-handler limiter detected | removeMyReaction | shape mismatch (schemas unverified) | OK | backend/gateway/src/reactions.controller.ts:69 |
| GET /v1/messages/:id/reactions/:emoji/users | assetReactionUsers | reactions | authenticated cookie session | JwtAuthGuard (global) | — | reactionMessageParamsSchema (shared), reactionUsersQuerySchema (shared) | reactionUsersPageSchema (shared) | No direct route-handler limiter detected | listReactionUsers | OK | OK | backend/gateway/src/reactions.controller.ts:82 |
| DELETE /v1/messages/:id/reactions/:emoji | clearAssetEmoji | reactions | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | reactionMessageParamsSchema (shared) | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/reactions.controller.ts:97 |
| DELETE /v1/messages/:id/reactions | clearAssetReactions | reactions | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | reactionMessageIdParamsSchema (shared) | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/reactions.controller.ts:109 |
| PUT /v1/dm/messages/:id/reactions/me | setDmMyReaction | reactions | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | reactionMessageIdParamsSchema (shared), reactionMeBodySchema (shared) | reactionSummaryResponseSchema (shared) | No direct route-handler limiter detected | setMyReaction | OK | OK | backend/gateway/src/reactions.controller.ts:120 |
| DELETE /v1/dm/messages/:id/reactions/me | removeDmMyReaction | reactions | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | reactionMessageIdParamsSchema (shared) | reactionSummaryResponseSchema (shared) | No direct route-handler limiter detected | removeMyReaction | shape mismatch (schemas unverified) | OK | backend/gateway/src/reactions.controller.ts:135 |
| GET /v1/dm/messages/:id/reactions/:emoji/users | dmReactionUsers | reactions | authenticated cookie session | JwtAuthGuard (global) | — | reactionMessageParamsSchema (shared), reactionUsersQuerySchema (shared) | reactionUsersPageSchema (shared) | No direct route-handler limiter detected | listReactionUsers | OK | OK | backend/gateway/src/reactions.controller.ts:148 |
| GET /v1/reactions/stream | streamRoomReactions | reactions | authenticated cookie session | JwtAuthGuard (global) | — | reactionScopeSchema (shared), reactionRoomParamsSchema (shared) | — | No direct route-handler limiter detected | No typed client operation | missing frontend | missing frontend | backend/gateway/src/reactions.controller.ts:163 |

### Search

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/search | search | gateway | authenticated cookie session | JwtAuthGuard (global) | — | searchQuerySchema (shared) | searchPageSchema (shared) | No direct route-handler limiter detected | search | Not present | OK | backend/gateway/src/utility.controller.ts:281 |
| GET /v1/search/suggested | searchSuggested | gateway | authenticated cookie session | JwtAuthGuard (global) | — | — | searchSuggestedSchema (shared) | No direct route-handler limiter detected | searchSuggested | Not present | OK | backend/gateway/src/utility.controller.ts:377 |

### Unread and sequence counters

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/me/unread | unreadSummary | chat/dm/mentions/unread | authenticated cookie session | JwtAuthGuard (global) | — | — | unreadSummarySchema (shared) | No direct route-handler limiter detected | unreadCount | shape mismatch (schemas unverified) | OK | backend/gateway/src/conversation.controller.ts:111 |

### Users, profile and settings

| Endpoint | Handler | Owning service | Auth | Guards | Roles | Request Zod schemas | Response Zod schemas | Rate-limit evidence | Typed client callers | Before (Phase 1) | After (current) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| GET /v1/users/username-available | usernameAvailable | auth/users/settings | public | JwtAuthGuard (global) | — | usernameAvailableQuerySchema (shared) | usernameAvailableResponseSchema (shared) | this.consumeLimit('username_available_ip', ipHash, 30, 60 * 60 * 1000) | usernameAvailable | shape mismatch | OK | backend/gateway/src/identity.controller.ts:1348 |
| GET /v1/me | me | auth/users/settings | authenticated cookie session | JwtAuthGuard (global) | — | — | userSchema (shared) | No direct route-handler limiter detected | me | shape mismatch | OK | backend/gateway/src/identity.controller.ts:1394 |
| PUT /v1/me/avatar | setAvatar | auth/users/settings | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | setAvatarRequestSchema (shared) | setAvatarResponseSchema (shared) | this.consumeLimit('avatar-change', request.user?.id ?? 'unknown', 20, 60_000) | setAvatar | Not present | OK | backend/gateway/src/identity.controller.ts:1401 |
| GET /v1/u/:username | publicProfile | auth/users/settings | public | JwtAuthGuard (global) | — | — | — | No direct route-handler limiter detected | getProfile | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/identity.controller.ts:1431 |
| PATCH /v1/me | updateMe | auth/users/settings | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | userUpdateSchema (shared) | userSchema (shared) | No direct route-handler limiter detected | updateMe | shape mismatch (schemas unverified) | OK | backend/gateway/src/identity.controller.ts:1457 |
| GET /v1/me/settings | settings | auth/users/settings | authenticated cookie session | JwtAuthGuard (global) | — | — | userSettingsSchema (shared) | No direct route-handler limiter detected | getSettings | shape mismatch | OK | backend/gateway/src/identity.controller.ts:1495 |
| PATCH /v1/me/settings | updateSettings | auth/users/settings | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | userSettingsUpdateSchema (shared) | userSettingsSchema (shared) | this.consumeLimit('settings-update', request.user?.id ?? '', 30, 60_000) | updateSettings | shape mismatch | OK | backend/gateway/src/identity.controller.ts:1514 |
| DELETE /v1/me | deleteMe | auth/users/settings | authenticated cookie session | JwtAuthGuard (global), CsrfGuard (global; origin and double-submit when session cookie exists) | — | — | — | No direct route-handler limiter detected | deleteAccount | shape mismatch (schemas unverified) | shape mismatch (schemas unverified) | backend/gateway/src/identity.controller.ts:1621 |
| GET /v1/me/communities | myCommunities | communities/assets | authenticated cookie session | JwtAuthGuard (global) | — | — | communitySchema (shared) | No direct route-handler limiter detected | myCommunities | shape mismatch (schemas unverified) | OK | backend/gateway/src/platform.controller.ts:942 |

## Realtime and event parity

Frontend SSE/EventSource scan: 2 endpoint expressions. Backend SSE endpoint(s): /v1/reactions/stream.
Backend supports Last-Event-ID resume: no.

| Event family | Frontend consumer | Backend SSE event | Before (Phase 1) | After (current) |
|---|---|---|---|---|
| dm.created | Not detected | No | semantic mismatch (no consumer or SSE emitter found) | semantic mismatch (no consumer or SSE emitter found) |
| dm.updated | Not detected | No | semantic mismatch (no consumer or SSE emitter found) | semantic mismatch (no consumer or SSE emitter found) |
| mention.created | Not detected | No | semantic mismatch (no consumer or SSE emitter found) | semantic mismatch (no consumer or SSE emitter found) |
| message.created | Not detected | No | semantic mismatch (no consumer or SSE emitter found) | semantic mismatch (no consumer or SSE emitter found) |
| presence.updated | Not detected | No | semantic mismatch (no consumer or SSE emitter found) | semantic mismatch (no consumer or SSE emitter found) |
| rank.updated | Not detected | No | semantic mismatch (no consumer or SSE emitter found) | semantic mismatch (no consumer or SSE emitter found) |
| reaction.resync | frontend/features/communities/CommunityAssetView.tsx, frontend/features/dm/ThreadView.tsx, frontend/lib/api/generated/openapi.d.ts, frontend/lib/api/real.ts | Yes | OK | OK |
| reaction.updated | frontend/lib/api/generated/openapi.d.ts, frontend/lib/api/mock.ts, frontend/lib/api/real.ts | Yes | OK | OK |
| typing.updated | Not detected | No | semantic mismatch (no consumer or SSE emitter found) | semantic mismatch (no consumer or SSE emitter found) |
| unread.updated | Not detected | No | semantic mismatch (no consumer or SSE emitter found) | semantic mismatch (no consumer or SSE emitter found) |

Backend outbox events (not equivalent to a frontend SSE event unless explicitly bridged):

| Outbox event | Payload fields | Source |
|---|---|---|
| reaction.toggled | scope, roomId, messageId, emoji, op, userId, spread | backend/gateway/src/reactions.service.ts:232 |
| reaction.updated | scope, roomId, messageId, emoji, count, op, userId, spread | backend/gateway/src/reactions.service.ts:528 |

### Realtime conclusions

- Reaction SSE exists and is authenticated; the backend currently advertises `reaction.resync` and `reaction.updated`.
- The required message, mention, unread, rank, presence, typing and DM event families are not all connected end-to-end.
- Last-Event-ID resume is not implemented in the backend inventory.
- No new realtime broadcast or rank-scoring endpoint should be added outside the approved UI requirements.

## Required semantic checks

These checks go beyond route-name matching and cover the explicit invariants in the parity task.

| Area | Before (Phase 1) | After (current) | Evidence from current code | Required follow-up |
|---|---|---|---|---|
| Reaction cardinality and replacement | OK | OK | `MAX_REACTIONS_PER_USER_PER_MESSAGE=1`; chat/DM unique `(message_id,user_id)` constraints; PUT upserts one row and DELETE passes `null` to remove it. | Preserve and keep contract-tested. |
| Aggregated reaction chips | OK | OK | Writes return parsed `{ reactions: [{ emoji, count, me }] }`; service recomputes aggregate counts. | Add/retain real-service contract coverage. |
| Emoji normalization | semantic mismatch | OK | `ReactionsService` normalizes emoji at the write boundary before validation and persistence. | Keep normalization shared and retain write-boundary tests for variation selectors, skin tones and ZWJ sequences. |
| Mention unread rule | OK | OK | `/me/unread` counts distinct unseen mentions only for non-self messages beyond the read cursor; shared schemas enforce `mentions <= unread`. | Keep tests for read cursor, own messages, and seen mentions. |
| Mention cap and full autocomplete | semantic mismatch | partial | `MAX_MENTIONS=5` and asset/DM mentionable-member routes exist, but message parsing currently truncates excess mentions instead of rejecting the input; full visibility/block coverage remains unverified. | Reject messages exceeding five distinct mentions and retain visibility/block tests for mentionable-member results. |
| Public rank summary privacy/shape | semantic mismatch | semantic mismatch | `userSchema.rank`, `reactionUserSchema.rank`, and `mentionableMemberSchema.rank` are optional; message responses add `authorRank` instead of a public user-summary `rank`. Summary builders do not include XP. | Make the public `rank` key required and consistent; keep XP/progress out of public summaries. |
| Rank freshness | semantic mismatch | semantic mismatch | No `rank.updated` SSE event is detected; backend reaction stream is the only inventoried SSE event family. | Add the signed-in owner's rank-up refresh mechanism without broadcasting rank progress to other users. |
| DM policy and blocking | semantic mismatch | partial | DM create and send call `assertDmAllowed`, which checks both-direction blocks and the recipient's current policy (`everyone`, `shared`, `none`) on each operation; the requested policy matrix and policy-change tests are not yet present. | Add service-level tests for every policy, one-sided blocks and policy changes during an existing conversation. |
| Settings contract | semantic mismatch | OK | Shared `userSettingsSchema` validates GET/PATCH responses; `userSettingsUpdateSchema` validates PATCH input. `dmPolicy=communities` maps to the backend `shared` privacy value; online, birthday, community visibility, and notification preferences persist in the profile row. | Keep schema and persistence contract-tested. |
| Birthday privacy and discovery | missing backend | partial | `/discover` returns only today's `birthday_opt_in` and `discoverable` members, excludes either-direction blocks, and public profile summaries derive `birthdayToday` only when opt-in is enabled; database migration verification remains outstanding. | Run migration-backed tests for birthday privacy and public-profile output. |
| Search visibility | missing backend | partial | `/search`, `/search/suggested`, and `/discover` filter `discoverable=false` profiles and either-direction blocks; community search remains public-only. The new settings API field has no visual toggle, preserving the existing UI. | Run migration-backed contract/privacy tests; add a UI toggle only in a separately approved visual change. |
| Service rate limits | needs verification | partial | Rate limits are applied to chat/DM sends, posts, board items, events/RSVP, reactions, search/suggestions, mentionable lookups, upload signing, feedback, community joins and discover dismissal; `ApiExceptionFilter` emits `Retry-After`. Controller tests cover post/join denial, but the full matrix is not service-tested. | Add effective-limiter tests for every listed operation and verify the friendly client message. |

No user decision blocks the next phase; the frontend contract is the default for UI shapes, while backend security/privacy rules take precedence.

## Gap ownership and implementation defaults

| Gap | Default owner/action |
|---|---|
| Client operation has no backend route | Backend adds the endpoint needed by the UI and follows shared request/response schemas.
| Backend route has no typed-client caller | Do not add a UI call unless a live UI consumer is identified; retain backend security rules.
| Path/method mismatch | Preserve the typed UI contract unless an existing backend route is demonstrably semantically equivalent; otherwise provide a compatibility route.
| Request/response shape mismatch or missing schemas | Share the Zod schema and make backend output/input match the frontend UI contract; do not expose rank progress or private data.
| Authorization/privacy mismatch | Backend security rules win; adapt the UI contract only where necessary and document the impact.
| Semantic mismatch or absent event family | Implement only behavior consumed by the UI; no user decision is currently required by this inventory.

This report retains the initial Phase 1 endpoint baseline and shows the current status after subsequent implementation steps.

