import { createHash, randomUUID } from "node:crypto";
import { domainToASCII } from "node:url";
import { Injectable, Logger } from "@nestjs/common";
import { ApiException, DatabaseService, RedisService } from "@square/kernel";
import type { PoolClient } from "pg";
import { cleanText, ClusterModerationService } from "./cluster-moderation.service";

export const ENFORCEMENT_TYPES = ["manual", "rate", "repeat", "links", "mentions"] as const;
export type EnforcementType = (typeof ENFORCEMENT_TYPES)[number];
export const RULE_SEVERITIES = ["low", "medium", "high"] as const;
export type RuleSeverity = (typeof RULE_SEVERITIES)[number];
export const ACTION_MODES = ["block", "flag", "auto"] as const;
export type ActionMode = (typeof ACTION_MODES)[number];

export const LADDER_ACTIONS = ["reminder", "warning", "hide", "restrict", "flag"] as const;
export type LadderAction = (typeof LADDER_ACTIONS)[number];

export type LadderStep = {
  count: number;
  action: LadderAction;
  durationHours?: number;
  message?: string;
};

export type EnforcementConfig =
  | { type: "manual" }
  | { type: "rate"; max: number; windowSeconds: number }
  | { type: "repeat"; max: number; windowMinutes: number }
  | {
      type: "links";
      mode: "no_links" | "allow" | "block";
      domains: string[];
      newMemberDays?: number;
    }
  | { type: "mentions"; max: number };

export const DEFAULT_LADDER_STEPS: LadderStep[] = [
  { count: 1, action: "warning", message: "This is a reminder of the cluster rules." },
  { count: 2, action: "restrict", durationHours: 24, message: "Posting is paused for 24 hours." },
  { count: 3, action: "restrict", durationHours: 168, message: "Posting is paused for 7 days." },
  { count: 4, action: "flag", message: "A moderator will review your next step." },
];

const AUTO_RESTRICTION_CAP_HOURS = 24;

const SHORTENER_HOSTS = new Set([
  "bit.ly",
  "t.co",
  "tinyurl.com",
  "goo.gl",
  "is.gd",
  "cutt.ly",
  "rb.gy",
  "shorturl.at",
  "ow.ly",
  "buff.ly",
  "rebrand.ly",
  "t.ly",
  "lnkd.in",
  "youtu.be",
]);

/** Hosts that are always blocked by platform policy. Extend with PLATFORM_BLOCKED_DOMAINS. */
const DEFAULT_PLATFORM_BLOCKED = ["malware.test", "phishing.test", "scam.test"];

export function platformBlockedHosts(): string[] {
  const extra = (process.env.PLATFORM_BLOCKED_DOMAINS ?? "")
    .split(",")
    .map(value => normaliseHost(value))
    .filter((value): value is string => Boolean(value));
  return [...new Set([...DEFAULT_PLATFORM_BLOCKED, ...extra])];
}

export function normaliseHost(value: string): string | null {
  let host = value.trim().toLowerCase();
  if (!host) return null;
  host = host.replace(/^\.+/, "").replace(/\.+$/, "");
  if (!host || host.length > 253) return null;
  if (host.includes("/") || host.includes(" ") || host.includes("@")) return null;
  try {
    const ascii = domainToASCII(host);
    if (!ascii) return null;
    const label = ascii.split(".")[0] ?? "";
    if (!label || label.startsWith("-") || label.endsWith("-")) return null;
    return ascii;
  } catch {
    return null;
  }
}

export function hostMatches(host: string, domain: string): boolean {
  const target = normaliseHost(domain);
  if (!target) return false;
  const value = normaliseHost(host);
  if (!value) return false;
  return value === target || value.endsWith(`.${target}`);
}

/**
 * Extract http(s) hosts and explicit www./bare-domain mentions from a message.
 * Only hostnames are returned; credentials, paths and query strings never leave this function.
 */
export function extractHosts(text: string): string[] {
  const hosts = new Set<string>();
  const add = (raw: string) => {
    const host = normaliseHost(raw.replace(/^[a-z]+:\/\//i, "").split(/[/?#]/)[0] ?? "");
    if (host && host.includes(".")) hosts.add(host);
  };
  for (const match of text.matchAll(/https?:\/\/[^\s<>()]+/gi)) add(match[0]);
  for (const match of text.matchAll(/(?:^|[\s(])(www\.[a-z0-9.-]+\.[a-z]{2,})/gi)) add(match[1]);
  for (const match of text.matchAll(/(?:^|[\s(])((?:[a-z0-9-]+\.)+[a-z]{2,})(?:\/[^\s)]*)?/gi)) {
    const value = match[1];
    if (!value.includes("@")) add(value);
  }
  return [...hosts];
}

export function countMentions(text: string): number {
  return [...text.matchAll(/(?:^|[^a-z0-9_])@[a-z0-9_.-]{1,32}/gi)].length;
}

export function normaliseMessageText(text: string): string {
  return text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseLadderSteps(value: unknown): LadderStep[] {
  if (!Array.isArray(value)) return [];
  const steps: LadderStep[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const action = String(row.action);
    if (!(LADDER_ACTIONS as readonly string[]).includes(action)) continue;
    const count = Number(row.count);
    if (!Number.isInteger(count) || count < 1 || count > 50) continue;
    const step: LadderStep = { count, action: action as LadderAction };
    if (action === "restrict") {
      const hours = Number(row.durationHours ?? 24);
      step.durationHours = Number.isFinite(hours) ? Math.min(Math.max(Math.round(hours), 1), 720) : 24;
    }
    if (typeof row.message === "string") step.message = cleanText(row.message, 200);
    steps.push(step);
  }
  return steps.sort((a, b) => a.count - b.count).slice(0, 10);
}

type AutoRule = {
  id: string;
  title: string;
  severity: RuleSeverity;
  type: EnforcementType;
  config: Record<string, unknown>;
  mode: ActionMode;
  ladderSteps: LadderStep[] | null;
  ladderWindowDays: number | null;
  severityJumpStep: number | null;
};

export type Finding = {
  rule: AutoRule;
  message: string;
  evidence: Record<string, unknown>;
  block: boolean;
};

export type PrecheckResult = {
  blocked: { ruleId: string; title: string; message: string; code: string } | null;
  findings: Finding[];
};

type MessageRef = {
  communityId: string;
  userId: string;
  role: "owner" | "admin" | "member" | null;
  assetId: string;
  messageId: string;
  messageKind: "chat" | "feed";
  text: string;
};

@Injectable()
export class ClusterGovernanceService {
  private readonly logger = new Logger(ClusterGovernanceService.name);
  private lastRedisFailure = 0;

  constructor(
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly moderation: ClusterModerationService,
  ) {}

  private rulesKey(communityId: string) {
    return `clustergov:rules:${communityId}`;
  }

  async invalidateRules(communityId: string): Promise<void> {
    try {
      await this.redis.client.del(this.rulesKey(communityId));
    } catch {
      // The cache expires on its own.
    }
  }

  async activeRules(communityId: string): Promise<AutoRule[]> {
    const key = this.rulesKey(communityId);
    try {
      const cached = await this.redis.client.get(key);
      if (cached !== null) return JSON.parse(cached) as AutoRule[];
    } catch {
      // Fall through to the single indexed read.
    }
    const result = await this.database.pool.query<{
      id: string;
      title: string;
      severity: RuleSeverity;
      enforcement_type: EnforcementType;
      enforcement_config: Record<string, unknown> | null;
      action_mode: ActionMode;
      ladder_steps: unknown;
      ladder_window_days: number | null;
      severity_jump_step: number | null;
    }>(
      `SELECT id,title,severity,enforcement_type,enforcement_config,action_mode,
              ladder_steps,ladder_window_days,severity_jump_step
       FROM communities.rules
       WHERE community_id=$1 AND status='active' AND enforcement_type<>'manual'`,
      [communityId],
    );
    const rules = result.rows.map(row => ({
      id: row.id,
      title: row.title,
      severity: row.severity,
      type: row.enforcement_type,
      config: (row.enforcement_config ?? {}) as Record<string, unknown>,
      mode: row.action_mode,
      ladderSteps: row.ladder_steps ? parseLadderSteps(row.ladder_steps) : null,
      ladderWindowDays: row.ladder_window_days,
      severityJumpStep: row.severity_jump_step,
    }));
    try {
      await this.redis.client.set(key, JSON.stringify(rules), "EX", 60);
    } catch {
      // Ignore cache writes.
    }
    return rules;
  }

  private redisFail(error: unknown) {
    const now = Date.now();
    if (now - this.lastRedisFailure > 60_000) {
      this.lastRedisFailure = now;
      this.logger.warn(
        `Automatic rule checks skipped, Redis unavailable: ${error instanceof Error ? error.message : "unknown"}`,
      );
    }
  }

  /** Platform policy always runs. It needs no Redis and cannot be disabled by a cluster. */
  platformBlock(text: string): { ruleId: string; title: string; message: string; code: string } | null {
    const hosts = extractHosts(text);
    if (hosts.length === 0) return null;
    const blocked = platformBlockedHosts();
    const hit = hosts.find(host => blocked.some(domain => hostMatches(host, domain)));
    if (!hit) return null;
    return {
      ruleId: "platform",
      title: "Platform safety",
      message: "This message was not sent because it contains a link that is blocked on Square.",
      code: "MESSAGE_BLOCKED_PLATFORM",
    };
  }

  /**
   * Runs only cheap checks before a message is written. Redis-backed checks fail open.
   * The result is a list of findings; call finalize() after the message id exists.
   */
  async precheck(input: MessageRef): Promise<PrecheckResult> {
    const platform = this.platformBlock(input.text);
    if (platform) return { blocked: platform, findings: [] };
    if (input.role === "owner" || input.role === "admin") return { blocked: null, findings: [] };

    let rules: AutoRule[];
    try {
      rules = await this.activeRules(input.communityId);
    } catch (error) {
      this.redisFail(error);
      return { blocked: null, findings: [] };
    }
    if (rules.length === 0) return { blocked: null, findings: [] };

    const findings: Finding[] = [];
    let newMember = false;
    const needsJoinAge = rules.some(rule => rule.type === "links" && Number(rule.config.newMemberDays ?? 0) > 0);
    if (needsJoinAge) {
      const joined = await this.database.pool.query<{ created_at: Date }>(
        "SELECT created_at FROM communities.memberships WHERE community_id=$1 AND user_id=$2",
        [input.communityId, input.userId],
      );
      const joinedAt = joined.rows[0]?.created_at;
      const days = Number(rules.find(rule => rule.type === "links")?.config.newMemberDays ?? 0);
      newMember = joinedAt ? Date.now() - joinedAt.getTime() < days * 86_400_000 : false;
    }

    try {
      for (const rule of rules) {
        const finding = await this.evaluate(rule, input, newMember);
        if (finding) findings.push(finding);
      }
    } catch (error) {
      // Fail open: never block chat because a counter store is down.
      this.redisFail(error);
      return { blocked: null, findings: [] };
    }

    const blocking = findings.find(finding => finding.block);
    if (blocking) {
      return {
        blocked: {
          ruleId: blocking.rule.id,
          title: blocking.rule.title,
          message: `Your message was not sent. ${blocking.message}`,
          code: "MESSAGE_BLOCKED_BY_RULE",
        },
        findings: [],
      };
    }
    return { blocked: null, findings };
  }

  private async evaluate(rule: AutoRule, input: MessageRef, newMember: boolean): Promise<Finding | null> {
    const config = rule.config;
    if (rule.type === "rate") {
      const max = Math.min(Math.max(Math.round(Number(config.max ?? 10)), 2), 30);
      const windowSeconds = Math.min(Math.max(Math.round(Number(config.windowSeconds ?? 10)), 5), 300);
      const key = `clustergov:rate:${input.communityId}:${rule.id}:${input.userId}:${input.assetId}`;
      const member = `${Date.now()}:${randomUUID()}`;
      await this.redis.client.zadd(key, Date.now(), member);
      await this.redis.client.zremrangebyscore(key, 0, Date.now() - windowSeconds * 1000);
      await this.redis.client.expire(key, windowSeconds + 5);
      const count = await this.redis.client.zcard(key);
      if (count <= max) return null;
      return {
        rule,
        block: rule.mode === "block",
        message: `${rule.title} allows ${max} messages in ${windowSeconds} seconds.`,
        evidence: { type: rule.type, count, max, windowSeconds },
      };
    }

    if (rule.type === "repeat") {
      const max = Math.min(Math.max(Math.round(Number(config.max ?? 3)), 2), 10);
      const windowMinutes = Math.min(Math.max(Math.round(Number(config.windowMinutes ?? 10)), 1), 60);
      const normalised = normaliseMessageText(input.text);
      if (normalised.length < 2) return null;
      const hash = createHash("sha256").update(normalised).digest("hex").slice(0, 32);
      const key = `clustergov:repeat:${input.communityId}:${rule.id}:${input.userId}:${hash}`;
      const count = await this.redis.client.incr(key);
      if (count === 1) await this.redis.client.expire(key, windowMinutes * 60);
      if (count <= max) return null;
      return {
        rule,
        block: rule.mode === "block",
        message: `You sent the same message more than ${max} times in ${windowMinutes} minutes.`,
        evidence: { type: rule.type, count, max, windowMinutes },
      };
    }

    if (rule.type === "mentions") {
      const max = Math.min(Math.max(Math.round(Number(config.max ?? 5)), 3), 20);
      const count = countMentions(input.text);
      if (count <= max) return null;
      return {
        rule,
        block: rule.mode === "block",
        message: `Mention at most ${max} people in one message.`,
        evidence: { type: rule.type, count, max },
      };
    }

    if (rule.type === "links") {
      const mode = config.mode === "no_links" || config.mode === "allow" ? config.mode : "block";
      const domains = Array.isArray(config.domains)
        ? config.domains
            .map(value => normaliseHost(String(value)))
            .filter((value): value is string => Boolean(value))
            .slice(0, 50)
        : [];
      const hosts = extractHosts(input.text);
      if (hosts.length === 0) return null;
      if (newMember && Number(config.newMemberDays ?? 0) > 0) {
        return {
          rule,
          block: rule.mode === "block",
          message: `New members cannot post links for the first ${config.newMemberDays} days.`,
          evidence: { type: rule.type, hosts, newMemberDays: config.newMemberDays },
        };
      }
      if (mode === "no_links") {
        return {
          rule,
          block: rule.mode === "block",
          message: "Links are not allowed in this cluster.",
          evidence: { type: rule.type, hosts },
        };
      }
      const shortener = hosts.find(host => [...SHORTENER_HOSTS].some(domain => hostMatches(host, domain)));
      if (shortener) {
        return {
          rule,
          block: rule.mode === "block",
          message: "Shortened links are not allowed. Use the full link.",
          evidence: { type: rule.type, hosts, shortener },
        };
      }
      if (mode === "allow") {
        const offender = hosts.find(host => !domains.some(domain => hostMatches(host, domain)));
        if (!offender) return null;
        return {
          rule,
          block: rule.mode === "block",
          message: "This link is not on the allowed list for this cluster.",
          evidence: { type: rule.type, offender, hosts },
        };
      }
      const offender = hosts.find(host => domains.some(domain => hostMatches(host, domain)));
      if (!offender) return null;
      return {
        rule,
        block: rule.mode === "block",
        message: "This link is blocked in this cluster.",
        evidence: { type: rule.type, offender, hosts },
      };
    }

    return null;
  }

  /** Read the ladder for a cluster, creating the default on first use. */
  async ladder(communityId: string): Promise<{ windowDays: number; steps: LadderStep[] }> {
    const result = await this.database.pool.query<{ window_days: number; steps: unknown }>(
      "SELECT window_days,steps FROM communities.escalation_ladders WHERE community_id=$1",
      [communityId],
    );
    const row = result.rows[0];
    if (row) {
      const steps = parseLadderSteps(row.steps);
      return {
        windowDays: Number(row.window_days ?? 30),
        steps: steps.length > 0 ? steps : DEFAULT_LADDER_STEPS,
      };
    }
    try {
      await this.database.pool.query(
        `INSERT INTO communities.escalation_ladders (community_id,window_days,steps)
         VALUES ($1,30,$2::jsonb) ON CONFLICT (community_id) DO NOTHING`,
        [communityId, JSON.stringify(DEFAULT_LADDER_STEPS)],
      );
    } catch {
      // A parallel request may have inserted it.
    }
    return { windowDays: 30, steps: DEFAULT_LADDER_STEPS };
  }

  private async confirmedCount(
    client: Pick<PoolClient, "query">,
    communityId: string,
    userId: string,
    windowDays: number,
  ): Promise<number> {
    const result = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM moderation.violations
       WHERE community_id=$1 AND user_id=$2 AND status='confirmed'
         AND created_at > now() - ($3 || ' days')::interval`,
      [communityId, userId, String(windowDays)],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  /** Called after a message exists. Creates violations and applies automatic ladder steps. */
  async finalize(findings: Finding[], input: MessageRef): Promise<void> {
    if (findings.length === 0) return;
    const restrictTargets: string[] = [];
    for (const finding of findings) {
      try {
        const actionId = await this.recordFinding(finding, input, restrictTargets);
        if (actionId && finding.rule.mode === "auto") {
          // Safety notice for the member. No evidence or reporter identity is included.
          await this.moderation.notify({
            userId: input.userId,
            communityId: input.communityId,
            kind: "moderation.auto_action",
            title: `A rule was enforced: ${finding.rule.title}`,
            body: finding.message,
            data: { actionId, ruleId: finding.rule.id },
            safetyCritical: true,
            dedupeKey: `auto-action:${actionId}`,
          });
        } else if (finding.rule.mode === "flag") {
          const staff = await this.database.pool.query<{ user_id: string }>(
            `SELECT user_id FROM communities.memberships
             WHERE community_id=$1 AND role IN ('owner','admin') AND user_id<>$2`,
            [input.communityId, input.userId],
          );
          const hour = new Date().toISOString().slice(0, 13);
          for (const member of staff.rows) {
            await this.moderation.notify({
              userId: member.user_id,
              communityId: input.communityId,
              kind: "violation.flagged",
              title: "An automatic rule flagged a message",
              body: `Rule: ${finding.rule.title}. Open Moderation to review it.`,
              data: { ruleId: finding.rule.id, messageId: input.messageId },
              dedupeKey: `auto-flag:${input.communityId}:${finding.rule.id}:${hour}:${member.user_id}`,
            });
          }
        }
      } catch (error) {
        this.logger.error(
          `Automatic rule ${finding.rule.id} failed to record a violation`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }
    for (const userId of new Set(restrictTargets)) {
      await this.moderation.invalidateRestriction(input.communityId, userId);
    }
  }

  private async recordFinding(finding: Finding, input: MessageRef, restrictTargets: string[]): Promise<string | null> {
    const dedupe = `${finding.rule.id}:${input.messageId}`;
    return this.database.transaction(async client => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO moderation.violations
           (id,community_id,user_id,rule_id,rule_version,activity_kind,activity_ref,message_kind,
            evidence,detection_method,status,dedupe_key)
         SELECT $1,$2,$3,$4,rule.version,'message',$5,$6,$7::jsonb,'automatic',$8,$9
         FROM communities.rules rule
         WHERE rule.id=$4 AND rule.community_id=$2
         ON CONFLICT (community_id,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
         RETURNING id`,
        [
          randomUUID(),
          input.communityId,
          input.userId,
          finding.rule.id,
          input.messageId,
          input.messageKind,
          JSON.stringify({ ...finding.evidence, messageId: input.messageId, ruleTitle: finding.rule.title }),
          finding.rule.mode === "auto" ? "confirmed" : "reported",
          dedupe,
        ],
      );
      if (!inserted.rows[0]) return null; // Duplicate message or retry: no second violation or sanction.
      const violationId = inserted.rows[0].id;

      if (finding.rule.mode !== "auto") {
        await this.moderation.audit(client, {
          communityId: input.communityId,
          actorId: input.userId,
          action: "automatic_violation.flagged",
          targetKind: "violation",
          targetId: violationId,
          targetUserId: input.userId,
          metadata: { ruleId: finding.rule.id, messageId: input.messageId, evidence: finding.evidence },
        });
        return null;
      }

      const ladder =
        finding.rule.ladderSteps && finding.rule.ladderSteps.length > 0
          ? {
              windowDays: finding.rule.ladderWindowDays ?? (await this.ladder(input.communityId)).windowDays,
              steps: finding.rule.ladderSteps,
            }
          : await this.ladder(input.communityId);
      const count = await this.confirmedCount(client, input.communityId, input.userId, ladder.windowDays);
      const jump = finding.rule.severity === "high" ? finding.rule.severityJumpStep : null;
      const step = jump
        ? ladder.steps[Math.min(Math.max(jump - 1, 0), ladder.steps.length - 1)]
        : [...ladder.steps].reverse().find(candidate => candidate.count <= count);
      if (!step) return null;

      const reason = cleanText(
        step.message || `Rule "${finding.rule.title}" was applied automatically.`,
        500,
      );
      const expiresAt =
        step.action === "restrict"
          ? new Date(
              Date.now() +
                Math.min(Math.max(step.durationHours ?? 24, 1), AUTO_RESTRICTION_CAP_HOURS) * 3_600_000,
            ).toISOString()
          : null;
      const dbAction =
        step.action === "reminder" || step.action === "warning"
          ? "warn"
          : step.action === "hide"
            ? "hide"
            : step.action === "restrict"
              ? "restrict"
              : "warn";
      const actionId = randomUUID();

      if (step.action === "hide") {
        await client.query(
          `UPDATE chat.messages SET moderator_hidden=true,moderator_removed_at=now()
           WHERE id=$1 AND author_id=$2`,
          [input.messageId, input.userId],
        );
        await client.query(
          `UPDATE feeds.posts SET moderator_hidden=true,moderator_removed_at=now()
           WHERE id=$1 AND author_id=$2`,
          [input.messageId, input.userId],
        );
      }
      if (step.action === "restrict" && expiresAt) {
        await client.query(
          `INSERT INTO communities.member_restrictions
             (community_id,user_id,restriction,expires_at,reason,source_action_id)
           VALUES ($1,$2,'timeout',$3,$4,$5)
           ON CONFLICT (community_id,user_id,restriction) DO UPDATE
           SET expires_at=EXCLUDED.expires_at,reason=EXCLUDED.reason,
               source_action_id=EXCLUDED.source_action_id,created_at=now()`,
          [input.communityId, input.userId, expiresAt, reason, actionId],
        );
        restrictTargets.push(input.userId);
      }
      if (step.action === "flag") {
        await client.query(
          `INSERT INTO moderation.violations
             (id,community_id,user_id,rule_id,rule_version,activity_kind,activity_ref,message_kind,
              evidence,detection_method,status,dedupe_key)
           VALUES ($1,$2,$3,$4,$5,'message',$6,$7,$8::jsonb,'automatic','reported',$9)
           ON CONFLICT (community_id,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
          [
            randomUUID(),
            input.communityId,
            input.userId,
            finding.rule.id,
            null,
            input.messageId,
            input.messageKind,
            JSON.stringify({ ...finding.evidence, escalatedStep: step.action }),
            `${dedupe}:flag`,
          ],
        );
      }
      await client.query(
        `INSERT INTO moderation.actions
           (id,community_id,actor_id,target_user_id,action,reason,rule_id,expires_at,idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          actionId,
          input.communityId,
          input.userId,
          input.userId,
          dbAction,
          reason,
          finding.rule.id,
          expiresAt,
          `auto:${dedupe}`,
        ],
      );
      await client.query(
        "UPDATE moderation.violations SET action_id=$1,updated_at=now(),reviewed_at=now() WHERE id=$2",
        [actionId, violationId],
      );
      await this.moderation.audit(client, {
        communityId: input.communityId,
        actorId: input.userId,
        action: "automatic_action.applied",
        targetKind: "violation",
        targetId: violationId,
        targetUserId: input.userId,
        metadata: {
          ruleId: finding.rule.id,
          ruleVersion: null,
          step: step.action,
          count,
          expiresAt,
          detectionMethod: "automatic",
        },
      });
      return actionId;
    });
  }

  async recordReportViolation(
    client: Pick<PoolClient, "query">,
    input: {
      communityId: string;
      reportId: string;
      userId: string;
      ruleId: string | null;
      ruleVersion: number | null;
      targetKind: "message" | "user";
      targetId: string;
      snapshot: Record<string, unknown>;
    },
  ): Promise<string | null> {
    const result = await client.query<{ id: string }>(
      `INSERT INTO moderation.violations
         (id,community_id,user_id,rule_id,rule_version,activity_kind,activity_ref,
          evidence,detection_method,status,report_id,dedupe_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,'manual','suspected',$9,$10)
       ON CONFLICT (community_id,dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
       RETURNING id`,
      [
        randomUUID(),
        input.communityId,
        input.userId,
        input.ruleId,
        input.ruleVersion,
        input.targetKind === "message" ? "message" : "member",
        input.targetId,
        JSON.stringify(input.snapshot),
        input.reportId,
        `report:${input.reportId}`,
      ],
    );
    return result.rows[0]?.id ?? null;
  }

  /** Link a manual decision to its violation so history and reversals stay accurate. */
  async resolveReportViolations(
    client: Pick<PoolClient, "query">,
    input: {
      communityId: string;
      reportId: string;
      action: string;
      actionId: string;
      actorId: string;
    },
  ): Promise<void> {
    const status = input.action === "dismiss" ? "dismissed" : "confirmed";
    await client.query(
      `UPDATE moderation.violations
       SET status=$1,reviewer_id=$2,action_id=$3,updated_at=now(),reviewed_at=now()
       WHERE community_id=$4 AND report_id=$5`,
      [status, input.actorId, input.actionId, input.communityId, input.reportId],
    );
  }
}
