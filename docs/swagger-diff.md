# Swagger contract diff

Snapshot: `docs/openapi.json`, fetched from the live gateway at https://square-gateway.onrender.com/docs/openapi.json (Swagger UI: https://square-gateway.onrender.com/docs).

- OpenAPI version: 3.1.0
- Published paths / operations: 141 / 173
- Typed client methods / HTTP or SSE operations: 137 / 137
- Client operations with a matching route and method: 137 / 137
- Client operations that send JSON bodies / with a documented request body: 54 / 26
- Operations with a documented response schema: 173 / 173

## Typed client operations

| Client method | Endpoint(s) | Request match | Shared request schema(s) | Response match | Shared response schema(s) |
|---|---|---|---|---|---|
| `googleStart` | `GET /v1/auth/google/start` | OK | `authGoogleStartQuerySchema` | OK | — |
| `googleCallback` | `GET /v1/auth/google/callback` | OK | `authGoogleCallbackQuerySchema` | OK | — |
| `getClientVersion` | `GET /v1/meta/client` | OK | — | OK | `clientVersionSchema` |
| `requestCode` | `POST /v1/auth/request-code` | OK | `authRequestCodeRequestSchema` | OK | `authRequestCodeResponseSchema` |
| `verifyCode` | `POST /v1/auth/verify-code` | OK | `authVerifyCodeRequestSchema` | OK | `authVerifyCodeResponseSchema` |
| `signup` | `POST /v1/auth/signup` | OK | `authSignupRequestSchema` | OK | `authSignupResponseSchema` |
| `listSessions` | `GET /v1/auth/sessions` | OK | — | OK | `authSessionSchema` |
| `revokeSession` | `DELETE /v1/auth/sessions/:id` | OK | — | OK | — |
| `logout` | `POST /v1/auth/logout` | OK | — | OK | — |
| `logoutAll` | `POST /v1/auth/logout-all` | OK | — | OK | — |
| `logoutOtherSessions` | `POST /v1/auth/logout-others` | OK | — | OK | — |
| `usernameAvailable` | `GET /v1/users/username-available` | OK | `usernameAvailableQuerySchema` | OK | `usernameAvailableResponseSchema` |
| `listSchools` | `GET /v1/schools` | OK | `schoolSearchQuerySchema` | OK | `schoolSchema` |
| `me` | `GET /v1/me` | OK | — | OK | `userSchema` |
| `updateMe` | `PATCH /v1/me` | OK | `userUpdateSchema` | OK | `userSchema` |
| `setAvatar` | `PUT /v1/me/avatar` | OK | `setAvatarRequestSchema` | OK | `setAvatarResponseSchema` |
| `getAvatarCatalog` | `GET /v1/me/avatars` | OK | — | OK | — |
| `getSettings` | `GET /v1/me/settings` | OK | — | OK | `userSettingsSchema` |
| `updateSettings` | `PATCH /v1/me/settings` | OK | `userSettingsUpdateSchema` | OK | `userSettingsSchema` |
| `listSessionDevices` | `GET /v1/me/sessions` | OK | — | OK | `sessionDeviceSchema` |
| `startEmailChange` | `POST /v1/me/email-change/start` | OK | `emailChangeStartSchema` | OK | `apiOkResponseSchema` |
| `verifyEmailChange` | `POST /v1/me/email-change/verify` | OK | `emailChangeVerifySchema` | OK | `apiOkResponseSchema` |
| `sendFeedback` | `POST /v1/feedback` | OK | `feedbackRequestSchema` | OK | `apiOkResponseSchema` |
| `deleteAccount` | `DELETE /v1/me` | MISSING IN SPEC | — | OK | — |
| `setCommunityNotification` | `PATCH /v1/me/communities/:communityId/notification` | MISSING IN SPEC | — | OK | `apiOkResponseSchema` |
| `setCommunityAllNotification` | `PATCH /v1/me/communities/:communityId/all-preference` | OK | `clusterAllPreferenceRequestSchema` | OK | `apiOkResponseSchema` |
| `cardPermissions` | `GET /v1/assets/:assetId/card-permissions` | OK | — | OK | `assetCardPermissionsSchema` |
| `uploadCardAttachment` | `POST /v1/cards/attachments` | MISSING IN SPEC | — | OK | `stagedAttachmentResponseSchema` |
| `createCard` | `POST /v1/assets/:assetId/cards` | OK | `createCardRequestSchema` | OK | — |
| `createCommunity` | `POST /v1/communities` | OK | `createCommunityRequestSchema` | OK | `communityDetailSchema` |
| `uploadCommunityImage` | `POST /v1/communities/:id/media/:kind` | OK | — | OK | `communityImageResponseSchema` |
| `getCommunity` | `GET /v1/communities/:id` | OK | — | OK | `communityDetailSchema` |
| `updateCommunity` | `PATCH /v1/communities/:id` | OK | `updateCommunityRequestSchema` | OK | `communityDetailSchema` |
| `updateCommunityMember` | `PATCH /v1/communities/:id/members/:userId` | OK | `updateCommunityMemberRequestSchema` | OK | `apiOkResponseSchema` |
| `removeCommunityMember` | `DELETE /v1/communities/:id/members/:userId` | OK | — | OK | `apiOkResponseSchema` |
| `transferCommunityOwnership` | `POST /v1/communities/:id/transfer` | OK | `transferCommunityOwnershipRequestSchema` | OK | `apiOkResponseSchema` |
| `deleteCommunity` | `DELETE /v1/communities/:id` | OK | — | OK | `deleteCommunityResponseSchema` |
| `listCommunityInvites` | `GET /v1/communities/:id/invites` | OK | — | OK | `communityInviteListSchema` |
| `createCommunityInvite` | `POST /v1/communities/:id/invites` | OK | `createCommunityInviteRequestSchema` | OK | `communityInviteCreateResponseSchema` |
| `revokeCommunityInvite` | `DELETE /v1/communities/:id/invites/:inviteId` | OK | — | OK | `apiOkResponseSchema` |
| `previewCommunityInvite` | `GET /v1/invites/:code` | OK | — | OK | `communityInvitePreviewSchema` |
| `acceptCommunityInvite` | `POST /v1/invites/:code/accept` | OK | — | OK | `apiOkResponseSchema` |
| `joinCommunity` | `POST /v1/communities/:id/join` | MISSING IN SPEC | — | OK | — |
| `leaveCommunity` | `DELETE /v1/communities/:id/membership` | OK | — | OK | — |
| `listCommunityMembers` | `GET /v1/communities/:id/members` | FIELD MISMATCH | — | OK | `communityMembersSchema` |
| `myCommunities` | `GET /v1/me/communities` | OK | — | OK | `communitySchema` |
| `exploreCommunities` | `GET /v1/explore/communities` | FIELD MISMATCH | — | OK | — |
| `getAssetCatalog` | `GET /v1/asset-catalog` | OK | — | OK | — |
| `listCommunityAssets` | `GET /v1/communities/:slug/assets` | OK | — | OK | — |
| `addAsset` | `POST /v1/communities/:communitySlug/assets` | OK | `addCommunityAssetRequestSchema` | OK | `assetSchema` |
| `createCommunityAsset` | `POST /v1/communities/:communitySlug/assets` | OK | `addCommunityAssetRequestSchema` | OK | `assetSchema` |
| `updateCommunityAsset` | `PATCH /v1/assets/:assetId` | OK | `updateCommunityAssetRequestSchema` | OK | `assetSchema` |
| `reorderCommunityAssets` | `PUT /v1/communities/:slug/assets/order` | MISSING IN SPEC | — | OK | — |
| `deleteAsset` | `DELETE /v1/assets/:assetId` | OK | — | OK | — |
| `updateAssetPermissions` | `PATCH /v1/assets/:assetId/permissions` | OK | `updateAssetPermissionsRequestSchema` | OK | `assetSchema` |
| `markAssetRead` | `POST /v1/assets/:assetId/read` | OK | — | OK | — |
| `unreadSummary` | `GET /v1/me/unread` | OK | — | OK | `unreadSummarySchema` |
| `listPosts` | `GET /v1/assets/:assetId/posts` | OK | — | OK | — |
| `listEvents` | `GET /v1/assets/:assetId/events` | OK | — | OK | — |
| `createEvent` | `POST /v1/assets/:assetId/events` | MISSING IN SPEC | — | OK | — |
| `updateEvent` | `PUT /v1/events/:eventId` | MISSING IN SPEC | — | OK | — |
| `cancelEvent` | `PUT /v1/events/:eventId/cancel` | OK | — | OK | — |
| `deleteEvent` | `DELETE /v1/events/:eventId` | OK | — | OK | — |
| `rsvpEvent` | `PUT /v1/events/:eventId/rsvp` | MISSING IN SPEC | — | OK | — |
| `createPost` | `POST /v1/assets/:assetId/posts` | MISSING IN SPEC | — | OK | — |
| `listItems` | `GET /v1/assets/:assetId/items` | OK | — | OK | — |
| `createItem` | `POST /v1/assets/:assetId/items` | MISSING IN SPEC | — | OK | — |
| `deleteItem` | `DELETE /v1/assets/:assetId/items/:itemId` | OK | — | OK | — |
| `signUpload` | `POST /v1/uploads/sign` | OK | `uploadSignRequestSchema` | OK | `uploadSignResponseSchema` |
| `listProjects` | `GET /v1/assets/:assetId/projects` | OK | — | OK | — |
| `createProject` | `POST /v1/assets/:assetId/projects` | MISSING IN SPEC | — | OK | — |
| `listCampaigns` | `GET /v1/assets/:assetId/campaigns` | OK | — | OK | — |
| `getProfile` | `GET /v1/u/:username` | OK | — | OK | — |
| `getPublicRank` | `GET /v1/users/:username/rank` | OK | — | OK | — |
| `getMyRank` | `GET /v1/me/rank` | OK | — | OK | — |
| `markRankSeen` | `POST /v1/me/rank/seen` | OK | — | OK | — |
| `listConversations` | `GET /v1/dm/conversations` | FIELD MISMATCH | — | OK | `dmConversationsResponseSchema` |
| `getOrCreateConversation` | `POST /v1/dm/conversations` | OK | `dmStartRequestSchema` | OK | `dmStartResponseSchema` |
| `getConversation` | `GET /v1/dm/conversations/:id` | OK | — | OK | — |
| `listMessages` | `GET /v1/dm/conversations/:conversationId/messages` | OK | `dmMessageQuerySchema` | OK | `dmMessagesPageSchema` |
| `sendMessage` | `POST /v1/dm/conversations/:conversationId/messages` | MISSING IN SPEC | — | OK | `dmMessageSchema` |
| `deleteMessage` | `DELETE /v1/dm/conversations/:conversationId/messages/:messageId` | OK | — | OK | — |
| `setMyReaction` | `PUT /v1/dm/messages/:messageId/reactions/me`<br>`PUT /v1/messages/:messageId/reactions/me` | OK | `reactionMeBodySchema` | OK | `reactionSummaryResponseSchema` |
| `removeMyReaction` | `DELETE /v1/dm/messages/:messageId/reactions/me`<br>`DELETE /v1/messages/:messageId/reactions/me` | OK | — | OK | `reactionSummaryResponseSchema` |
| `listReactionUsers` | `GET /v1/dm/messages/:messageId/reactions/:emoji/users`<br>`GET /v1/messages/:messageId/reactions/:emoji/users` | OK | `reactionPathSchema`, `reactionUsersQuerySchema` | OK | `reactionUsersPageSchema` |
| `subscribeReactionEvents` | `GET /v1/reactions/stream` | OK | — | OK | — |
| `listMentions` | `GET /v1/dm/conversations/:roomId/mentions`<br>`GET /v1/assets/:roomId/mentions` | FIELD MISMATCH | `mentionScopeSchema` | OK | `mentionRecordSchema` |
| `markMentionsSeen` | `POST /v1/dm/conversations/:roomId/mentions/seen`<br>`POST /v1/assets/:roomId/mentions/seen` | OK | `mentionScopeSchema`, `mentionSeenRequestSchema` | OK | `apiOkResponseSchema` |
| `mentionableMembers` | `GET /v1/dm/conversations/:roomId/mentionable`<br>`GET /v1/assets/:roomId/mentionable` | OK | `mentionScopeSchema`, `mentionableQuerySchema` | OK | `mentionableMembersPageSchema` |
| `markRead` | `POST /v1/dm/conversations/:conversationId/read` | MISSING IN SPEC | — | OK | — |
| `unreadCount` | `GET /v1/me/unread` | OK | — | OK | `unreadSummarySchema` |
| `blockUser` | `POST /v1/me/blocks` | MISSING IN SPEC | — | OK | — |
| `unblockUser` | `DELETE /v1/me/blocks/:username` | OK | — | OK | — |
| `listBlocked` | `GET /v1/me/blocks` | OK | — | OK | — |
| `reportUser` | `POST /v1/reports` | MISSING IN SPEC | — | OK | — |
| `search` | `GET /v1/search` | OK | `searchQuerySchema` | OK | `searchPageSchema` |
| `searchSuggested` | `GET /v1/search/suggested` | OK | — | OK | `searchSuggestedSchema` |
| `upcomingEvents` | `GET /v1/events/upcoming` | OK | `upcomingEventsQuerySchema` | OK | `upcomingEventsPageSchema` |
| `newFromSchool` | `GET /v1/discover/new-students` | OK | `newSchoolQuerySchema` | OK | `newSchoolPageSchema` |
| `getPresence` | `GET /v1/presence` | OK | — | OK | — |
| `heartbeatPresence` | `POST /v1/me/presence/heartbeat` | OK | `presenceHeartbeatRequestSchema` | OK | `apiOkResponseSchema` |
| `setPresence` | `PATCH /v1/me/presence` | MISSING IN SPEC | — | OK | — |
| `recentDms` | `GET /v1/dm/conversations` | OK | — | OK | `dmConversationsResponseSchema` |
| `setConversationMuted` | `PATCH /v1/dm/conversations/:conversationId` | MISSING IN SPEC | — | OK | — |
| `hideConversation` | `DELETE /v1/dm/conversations/:conversationId` | OK | — | OK | — |
| `discover` | `GET /v1/discover` | OK | — | OK | `discoverResponseSchema` |
| `dismissPerson` | `POST /v1/discover/people/:id/dismiss` | OK | — | OK | `apiOkResponseSchema` |
| `listClusterRules` | `GET /v1/communities/:slug/rules` | OK | — | OK | — |
| `createClusterRule` | `POST /v1/communities/:slug/rules` | MISSING IN SPEC | — | OK | — |
| `updateClusterRule` | `PATCH /v1/communities/:slug/rules/:ruleId` | MISSING IN SPEC | — | OK | — |
| `archiveClusterRule` | `POST /v1/communities/:slug/rules/:ruleId/archive` | OK | — | OK | — |
| `restoreClusterRule` | `POST /v1/communities/:slug/rules/:ruleId/restore` | OK | — | OK | — |
| `reorderClusterRules` | `POST /v1/communities/:slug/rules/reorder` | MISSING IN SPEC | — | OK | — |
| `agreeClusterRules` | `POST /v1/communities/:slug/rules/agree` | MISSING IN SPEC | — | OK | — |
| `updateClusterRulesSettings` | `PATCH /v1/communities/:slug/rules-settings` | MISSING IN SPEC | — | OK | — |
| `reportClusterTarget` | `POST /v1/communities/:slug/reports` | MISSING IN SPEC | — | OK | — |
| `reportToSquare` | `POST /v1/communities/:slug/platform-reports` | MISSING IN SPEC | — | OK | — |
| `listClusterReports` | `GET /v1/communities/:slug/reports` | FIELD MISMATCH | — | OK | — |
| `getClusterReport` | `GET /v1/communities/:slug/reports/:reportId` | OK | — | OK | — |
| `actOnClusterReport` | `POST /v1/communities/:slug/reports/:reportId/actions` | MISSING IN SPEC | — | OK | — |
| `listClusterRestrictions` | `GET /v1/communities/:slug/restrictions` | OK | — | OK | — |
| `revokeClusterRestriction` | `DELETE /v1/communities/:slug/restrictions/:userId` | OK | — | OK | — |
| `getMyClusterRestriction` | `GET /v1/communities/:slug/moderation/me` | OK | — | OK | — |
| `listClusterAudit` | `GET /v1/communities/:slug/moderation/audit` | OK | — | OK | — |
| `listNotices` | `GET /v1/me/notices` | OK | — | OK | — |
| `readNotice` | `POST /v1/me/notices/:id/read` | OK | — | OK | — |
| `getClusterModerationOverview` | `GET /v1/communities/:slug/moderation/overview` | OK | — | OK | — |
| `listClusterViolations` | `GET /v1/communities/:slug/violations` | FIELD MISMATCH | — | OK | — |
| `listClusterAppeals` | `GET /v1/communities/:slug/appeals` | OK | — | OK | — |
| `getClusterAppeal` | `GET /v1/communities/:slug/appeals/:appealId` | OK | — | OK | — |
| `claimClusterAppeal` | `POST /v1/communities/:slug/appeals/:appealId/claim` | OK | — | OK | — |
| `decideClusterAppeal` | `POST /v1/communities/:slug/appeals/:appealId/decision` | MISSING IN SPEC | — | OK | — |
| `getClusterLadder` | `GET /v1/communities/:slug/escalation-ladder` | OK | — | OK | — |
| `updateClusterLadder` | `PUT /v1/communities/:slug/escalation-ladder` | MISSING IN SPEC | — | OK | — |
| `getMyClusterAppeal` | `GET /v1/appeals/:actionId` | OK | — | OK | — |
| `submitClusterAppeal` | `POST /v1/appeals/:actionId` | MISSING IN SPEC | — | OK | — |
| `withdrawClusterAppeal` | `POST /v1/appeals/:appealId/withdraw` | OK | — | OK | — |

## Published operations not used by the typed client

| Endpoint | Operation ID |
|---|---|
| `POST /v1/assets/{id}/campaigns` | `Content_createCampaign` |
| `GET /v1/assets/{id}/entries` | `Content_listEntries` |
| `POST /v1/assets/{id}/entries` | `Content_createEntry` |
| `GET /v1/assets/{id}/messages` | `Conversation_chatMessages` |
| `POST /v1/assets/{id}/messages` | `Conversation_sendChat` |
| `POST /v1/assets/{id}/typing` | `Conversation_typing` |
| `GET /v1/auth/google/reauth` | `Identity_startGoogleReauthentication` |
| `POST /v1/auth/refresh` | `Identity_refresh` |
| `POST /v1/campaigns/{id}/join` | `Content_joinCampaign` |
| `POST /v1/client-errors` | `Utility_clientError` |
| `GET /v1/communities/{slug}/assets/{key}` | `Platform_resolveAsset` |
| `GET /v1/communities/{slug}/audit-log` | `Moderation_communityAuditLog` |
| `GET /v1/communities/{slug}/bans` | `Moderation_listBans` |
| `POST /v1/communities/{slug}/bans` | `Moderation_createBan` |
| `DELETE /v1/communities/{slug}/bans/{userId}` | `Moderation_removeBan` |
| `DELETE /v1/communities/{slug}/join-request` | `Platform_cancelJoinRequest` |
| `GET /v1/communities/{slug}/join-requests` | `Platform_listJoinRequests` |
| `POST /v1/communities/{slug}/join-requests/{id}/decision` | `Platform_decideJoinRequest` |
| `GET /v1/communities/{slug}/preview` | `Platform_communityPreview` |
| `GET /v1/communities/{slug}/timeouts` | `Moderation_listTimeouts` |
| `DELETE /v1/communities/{slug}/timeouts/{userId}` | `Moderation_removeTimeout` |
| `POST /v1/communities/{slug}/timeouts/{userId}` | `Moderation_createTimeout` |
| `GET /v1/config` | `Gateway_getConfig` |
| `PUT /v1/entries/{id}/save` | `Content_saveEntry` |
| `DELETE /v1/messages/{id}` | `Conversation_deleteChat` |
| `PATCH /v1/messages/{id}` | `Conversation_editChat` |
| `DELETE /v1/messages/{id}/reactions` | `Reactions_clearAssetReactions` |
| `DELETE /v1/messages/{id}/reactions/{emoji}` | `Reactions_clearAssetEmoji` |
| `POST /v1/reports/{id}/resolve` | `Moderation_resolveReport` |
| `GET /v1/stream` | `Utility_stream` |
| `DELETE /v1/stream/rooms` | `Utility_unsubscribeRoom` |
| `PUT /v1/stream/rooms` | `Utility_subscribeRoom` |
| `POST /v1/tasks/{id}/complete` | `Content_completeTask` |

## Backend contract gaps

- The live document publishes no component schemas and no response-content schemas. All typed-client response shapes therefore remain unverified against Swagger; the shared Zod schema names above are client-side evidence, not a substitute for published response schemas.
- The typed client sends JSON bodies for 54 operations; 28 have no documented request-body schema.
- The single-use cross-site stream ticket endpoint is missing. Per the integration requirements, use unread polling every 30 seconds until that endpoint is published.
- Do not enable a real-API feature until its request and response contract is published and validated.
