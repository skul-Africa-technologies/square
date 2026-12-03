# Swagger contract diff

Snapshot: `docs/openapi.json`, fetched from the live gateway at https://square-gateway.onrender.com/docs/openapi.json (Swagger UI: https://square-gateway.onrender.com/docs).

- OpenAPI version: 3.0.0
- Published paths / operations: 97 / 122
- Typed client methods / HTTP or SSE operations: 74 / 74
- Client operations with a matching route and method: 74 / 74
- Client operations that send JSON bodies / with a documented request body: 27 / 0
- Operations with a documented response schema: 0 / 122

## Typed client operations

| Client method | Endpoint(s) | Request match | Shared request schema(s) | Response match | Shared response schema(s) |
|---|---|---|---|---|---|
| `requestCode` | `POST /v1/auth/request-code` | MISSING IN SPEC | `authRequestCodeRequestSchema` | MISSING IN SPEC | `authRequestCodeResponseSchema` |
| `verifyCode` | `POST /v1/auth/verify-code` | MISSING IN SPEC | `authVerifyCodeRequestSchema` | MISSING IN SPEC | `authVerifyCodeResponseSchema` |
| `signup` | `POST /v1/auth/signup` | MISSING IN SPEC | `authSignupRequestSchema` | MISSING IN SPEC | `authSignupResponseSchema` |
| `listSessions` | `GET /v1/auth/sessions` | OK | — | MISSING IN SPEC | `authSessionSchema` |
| `revokeSession` | `DELETE /v1/auth/sessions/:id` | OK | — | MISSING IN SPEC | — |
| `logout` | `POST /v1/auth/logout` | OK | — | MISSING IN SPEC | — |
| `logoutAll` | `POST /v1/auth/logout-all` | OK | — | MISSING IN SPEC | — |
| `usernameAvailable` | `GET /v1/users/username-available` | OK | `usernameAvailableQuerySchema` | MISSING IN SPEC | `usernameAvailableResponseSchema` |
| `listSchools` | `GET /v1/schools` | OK | `schoolSearchQuerySchema` | MISSING IN SPEC | `schoolSchema` |
| `me` | `GET /v1/me` | OK | — | MISSING IN SPEC | `userSchema` |
| `updateMe` | `PATCH /v1/me` | MISSING IN SPEC | `userUpdateSchema` | MISSING IN SPEC | `userSchema` |
| `getSettings` | `GET /v1/me/settings` | OK | — | MISSING IN SPEC | `userSettingsSchema` |
| `updateSettings` | `PATCH /v1/me/settings` | MISSING IN SPEC | `userSettingsUpdateSchema` | MISSING IN SPEC | `userSettingsSchema` |
| `listSessionDevices` | `GET /v1/me/sessions` | OK | — | MISSING IN SPEC | `sessionDeviceSchema` |
| `startEmailChange` | `POST /v1/me/email-change/start` | MISSING IN SPEC | `emailChangeStartSchema` | MISSING IN SPEC | `apiOkResponseSchema` |
| `verifyEmailChange` | `POST /v1/me/email-change/verify` | MISSING IN SPEC | `emailChangeVerifySchema` | MISSING IN SPEC | `apiOkResponseSchema` |
| `sendFeedback` | `POST /v1/feedback` | MISSING IN SPEC | `feedbackRequestSchema` | MISSING IN SPEC | `apiOkResponseSchema` |
| `deleteAccount` | `DELETE /v1/me` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `setCommunityNotification` | `PATCH /v1/me/communities/:communityId/notification` | MISSING IN SPEC | — | MISSING IN SPEC | `apiOkResponseSchema` |
| `createCommunity` | `POST /v1/communities` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `getCommunity` | `GET /v1/communities/:id` | OK | — | MISSING IN SPEC | — |
| `joinCommunity` | `POST /v1/communities/:id/join` | OK | — | MISSING IN SPEC | — |
| `leaveCommunity` | `DELETE /v1/communities/:id/membership` | OK | — | MISSING IN SPEC | — |
| `listCommunityMembers` | `GET /v1/communities/:id/members` | FIELD MISMATCH | — | MISSING IN SPEC | — |
| `myCommunities` | `GET /v1/me/communities` | OK | — | MISSING IN SPEC | — |
| `exploreCommunities` | `GET /v1/explore/communities` | FIELD MISMATCH | — | MISSING IN SPEC | — |
| `getAssetCatalog` | `GET /v1/asset-catalog` | OK | — | MISSING IN SPEC | — |
| `listCommunityAssets` | `GET /v1/communities/:slug/assets` | OK | — | MISSING IN SPEC | — |
| `addAsset` | `POST /v1/communities/:communitySlug/assets` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `reorderCommunityAssets` | `PUT /v1/communities/:slug/assets/order` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `deleteAsset` | `DELETE /v1/assets/:assetId` | OK | — | MISSING IN SPEC | — |
| `updateAssetPermissions` | `PATCH /v1/assets/:assetId/permissions` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `markAssetRead` | `POST /v1/assets/:assetId/read` | OK | — | MISSING IN SPEC | — |
| `listPosts` | `GET /v1/assets/:assetId/posts` | OK | — | MISSING IN SPEC | — |
| `createPost` | `POST /v1/assets/:assetId/posts` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `listItems` | `GET /v1/assets/:assetId/items` | OK | — | MISSING IN SPEC | — |
| `createItem` | `POST /v1/assets/:assetId/items` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `deleteItem` | `DELETE /v1/assets/:assetId/items/:itemId` | OK | — | MISSING IN SPEC | — |
| `signUpload` | `POST /v1/uploads/sign` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `listProjects` | `GET /v1/assets/:assetId/projects` | OK | — | MISSING IN SPEC | — |
| `createProject` | `POST /v1/assets/:assetId/projects` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `listCampaigns` | `GET /v1/assets/:assetId/campaigns` | OK | — | MISSING IN SPEC | — |
| `getProfile` | `GET /v1/u/:username` | OK | — | MISSING IN SPEC | — |
| `getPublicRank` | `GET /v1/users/:username/rank` | OK | — | MISSING IN SPEC | — |
| `getMyRank` | `GET /v1/me/rank` | OK | — | MISSING IN SPEC | — |
| `markRankSeen` | `POST /v1/me/rank/seen` | OK | — | MISSING IN SPEC | — |
| `listConversations` | `GET /v1/dm/conversations` | FIELD MISMATCH | — | MISSING IN SPEC | — |
| `getOrCreateConversation` | `POST /v1/dm/conversations` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `getConversation` | `GET /v1/dm/conversations/:id` | OK | — | MISSING IN SPEC | — |
| `listMessages` | `GET /v1/dm/conversations/:conversationId/messages` | OK | `dmMessageQuerySchema` | MISSING IN SPEC | — |
| `sendMessage` | `POST /v1/dm/conversations/:conversationId/messages` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `deleteMessage` | `DELETE /v1/dm/conversations/:conversationId/messages/:messageId` | OK | — | MISSING IN SPEC | — |
| `setMyReaction` | `PUT /v1/dm/messages/:messageId/reactions/me`<br>`PUT /v1/messages/:messageId/reactions/me` | MISSING IN SPEC | `reactionMeBodySchema` | MISSING IN SPEC | `reactionSummaryResponseSchema` |
| `removeMyReaction` | `DELETE /v1/dm/messages/:messageId/reactions/me`<br>`DELETE /v1/messages/:messageId/reactions/me` | OK | — | MISSING IN SPEC | `reactionSummaryResponseSchema` |
| `listReactionUsers` | `GET /v1/dm/messages/:messageId/reactions/:emoji/users`<br>`GET /v1/messages/:messageId/reactions/:emoji/users` | FIELD MISMATCH | `reactionPathSchema`, `reactionUsersQuerySchema` | MISSING IN SPEC | `reactionUsersPageSchema` |
| `subscribeReactionEvents` | `GET /v1/stream` | OK | — | MISSING IN SPEC | — |
| `listMentions` | `GET /v1/dm/conversations/:roomId/mentions`<br>`GET /v1/assets/:roomId/mentions` | FIELD MISMATCH | `mentionScopeSchema` | MISSING IN SPEC | `mentionRecordSchema` |
| `markMentionsSeen` | `POST /v1/dm/conversations/:roomId/mentions/seen`<br>`POST /v1/assets/:roomId/mentions/seen` | MISSING IN SPEC | `mentionScopeSchema`, `mentionSeenRequestSchema` | MISSING IN SPEC | `apiOkResponseSchema` |
| `mentionableMembers` | `GET /v1/dm/conversations/:roomId/mentionable`<br>`GET /v1/assets/:roomId/mentionable` | OK | `mentionScopeSchema`, `mentionableQuerySchema` | MISSING IN SPEC | `mentionableMembersPageSchema` |
| `markRead` | `POST /v1/dm/conversations/:conversationId/read` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `unreadCount` | `GET /v1/me/unread` | OK | — | MISSING IN SPEC | `unreadSummarySchema` |
| `blockUser` | `POST /v1/me/blocks` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `unblockUser` | `DELETE /v1/me/blocks/:username` | OK | — | MISSING IN SPEC | — |
| `listBlocked` | `GET /v1/me/blocks` | OK | — | MISSING IN SPEC | — |
| `reportUser` | `POST /v1/reports` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `search` | `GET /v1/search` | FIELD MISMATCH | — | MISSING IN SPEC | — |
| `searchSuggested` | `GET /v1/search/suggested` | OK | — | MISSING IN SPEC | — |
| `getPresence` | `GET /v1/presence` | OK | — | MISSING IN SPEC | — |
| `setPresence` | `PATCH /v1/me/presence` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `recentDms` | `GET /v1/dm/conversations` | OK | — | MISSING IN SPEC | — |
| `setConversationMuted` | `PATCH /v1/dm/conversations/:conversationId` | MISSING IN SPEC | — | MISSING IN SPEC | — |
| `hideConversation` | `DELETE /v1/dm/conversations/:conversationId` | OK | — | MISSING IN SPEC | — |
| `discover` | `GET /v1/discover` | OK | — | MISSING IN SPEC | — |
| `dismissPerson` | `POST /v1/discover/people/:id/dismiss` | OK | — | MISSING IN SPEC | `apiOkResponseSchema` |

## Published operations not used by the typed client

| Endpoint | Operation ID |
|---|---|
| `GET /healthz` | `HealthController_health` |
| `GET /readyz` | `HealthController_readiness` |
| `GET /v1/config` | `GatewayController_getConfig` |
| `POST /v1/auth/refresh` | `IdentityController_refresh` |
| `PATCH /v1/communities/{slug}` | `PlatformController_updateCommunity` |
| `DELETE /v1/communities/{slug}/join-request` | `PlatformController_cancelJoinRequest` |
| `GET /v1/communities/{slug}/join-requests` | `PlatformController_listJoinRequests` |
| `POST /v1/communities/{slug}/join-requests/{id}/decision` | `PlatformController_decideJoinRequest` |
| `GET /v1/communities/{slug}/invites` | `PlatformController_listInvites` |
| `POST /v1/communities/{slug}/invites` | `PlatformController_createInvite` |
| `DELETE /v1/communities/{slug}/invites/{code}` | `PlatformController_revokeInvite` |
| `GET /v1/invites/{code}` | `PlatformController_previewInvite` |
| `POST /v1/invites/{code}/accept` | `PlatformController_acceptInvite` |
| `PATCH /v1/communities/{slug}/members/{userId}` | `PlatformController_updateCommunityMember` |
| `DELETE /v1/communities/{slug}/members/{userId}` | `PlatformController_removeCommunityMember` |
| `GET /v1/communities/{slug}/assets/{key}` | `PlatformController_resolveAsset` |
| `GET /v1/assets/{id}/messages` | `ConversationController_chatMessages` |
| `POST /v1/assets/{id}/messages` | `ConversationController_sendChat` |
| `PATCH /v1/messages/{id}` | `ConversationController_editChat` |
| `DELETE /v1/messages/{id}` | `ConversationController_deleteChat` |
| `GET /v1/assets/{id}/events` | `ContentController_listEvents` |
| `POST /v1/assets/{id}/events` | `ContentController_createEvent` |
| `PUT /v1/events/{id}/rsvp` | `ContentController_rsvp` |
| `GET /v1/assets/{id}/entries` | `ContentController_listEntries` |
| `POST /v1/assets/{id}/entries` | `ContentController_createEntry` |
| `PUT /v1/entries/{id}/save` | `ContentController_saveEntry` |
| `POST /v1/assets/{id}/campaigns` | `ContentController_createCampaign` |
| `POST /v1/campaigns/{id}/join` | `ContentController_joinCampaign` |
| `POST /v1/tasks/{id}/complete` | `ContentController_completeTask` |
| `GET /v1/communities/{slug}/reports` | `ModerationController_listReports` |
| `POST /v1/reports/{id}/resolve` | `ModerationController_resolveReport` |
| `GET /v1/communities/{slug}/timeouts` | `ModerationController_listTimeouts` |
| `POST /v1/communities/{slug}/timeouts/{userId}` | `ModerationController_createTimeout` |
| `DELETE /v1/communities/{slug}/timeouts/{userId}` | `ModerationController_removeTimeout` |
| `GET /v1/communities/{slug}/bans` | `ModerationController_listBans` |
| `POST /v1/communities/{slug}/bans` | `ModerationController_createBan` |
| `DELETE /v1/communities/{slug}/bans/{userId}` | `ModerationController_removeBan` |
| `GET /v1/communities/{slug}/audit-log` | `ModerationController_communityAuditLog` |
| `DELETE /v1/messages/{id}/reactions/{emoji}` | `ReactionsController_clearAssetEmoji` |
| `DELETE /v1/messages/{id}/reactions` | `ReactionsController_clearAssetReactions` |
| `GET /v1/reactions/stream` | `ReactionsController_streamRoomReactions` |
| `PUT /v1/stream/rooms` | `UtilityController_subscribeRoom` |
| `DELETE /v1/stream/rooms` | `UtilityController_unsubscribeRoom` |

## Backend contract gaps

- The live document publishes no component schemas and no response-content schemas. All typed-client response shapes therefore remain unverified against Swagger; the shared Zod schema names above are client-side evidence, not a substitute for published response schemas.
- The typed client sends JSON bodies for 27 operations; 27 have no documented request-body schema.
- The single-use cross-site stream ticket endpoint is missing. Per the integration requirements, use unread polling every 30 seconds until that endpoint is published.
- Do not enable a real-API feature until its request and response contract is published and validated.
