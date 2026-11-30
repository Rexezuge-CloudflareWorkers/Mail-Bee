#!/usr/bin/env tsx

/**
 * Deploy-only guard (the `pre-deploy` input of the worker-cd caller): the
 * materialized `wrangler.jsonc` must carry a real `SEND_FROM`.
 *
 * `SEND_FROM` is the SMTP envelope sender *and*, after MIME rewriting, the
 * message's `From` header. An empty or malformed value deploys a Worker whose
 * forwarding path fails on every message, so it must fail the deploy rather
 * than a webhook three days later. The template ships an empty placeholder, so
 * this checks the value after `WRANGLER_VARS_PATCH_JSON` has been applied.
 *
 * Repo-specific on purpose: `rexezuge prepare-wrangler` is shared with the
 * backup workflow, where an unconfigured sender must not stop a database backup.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'jsonc-parser';

export interface SendFromConfig {
  vars?: Record<string, unknown>;
}

const SEND_FROM_PATTERN: RegExp = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateSendFrom(config: SendFromConfig): string {
  const value: unknown = config.vars?.SEND_FROM;
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(
      'wrangler.jsonc has no SEND_FROM value. Set it to an address on an onboarded Email Sending domain in apps/api/wrangler.template.jsonc or through the WRANGLER_VARS_PATCH_JSON repository variable.',
    );
  }

  const sender: string = value.trim();
  if (!SEND_FROM_PATTERN.test(sender)) {
    throw new Error(`SEND_FROM must be a single bare email address (received "${sender}").`);
  }
  return sender;
}

export function ensureSendFromConfigured(configPath: string = resolve(process.cwd(), 'wrangler.jsonc')): string {
  const sender: string = validateSendFrom(parse(readFileSync(configPath, 'utf8')) as SendFromConfig);
  process.stdout.write(`SEND_FROM is set to ${sender}.\n`);
  return sender;
}

if (process.argv[1]?.endsWith('validate-send-from.ts')) {
  ensureSendFromConfigured();
}
