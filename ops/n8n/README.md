# Popitry n8n workflow registry

This folder is the Git-tracked source of truth for exported n8n workflow JSON and operational documentation. The n8n runtime itself must be hosted on a persistent Node.js/container/VM service; it cannot be hosted by GitHub or Supabase Edge Functions.

## Workflow conventions
- One master workflow coordinates phases; each capability is a separate sub-workflow.
- Every workflow has an explicit trigger, input schema, idempotency key, timeout, retry policy, error path, audit record and output contract.
- Use a dry-run/read-only mode by default for infrastructure and database changes.
- Production writes, payment changes, user-data migrations, destructive actions and DNS cutovers require a human approval step.
- Never place API keys, database passwords, payment secrets, session tokens or service-role keys in exported workflow JSON. Use n8n Credentials and runtime environment secrets.
- Keep workflow exports in GitHub; use pull requests and review before importing or activating production workflows.
- Never let an AI agent execute arbitrary SQL, shell commands, repository writes or production deploys without allowlisted operations, scoped credentials, validation and approval.

## Planned order
1. `00-master-control`: phase state, lock, approvals, checkpoints, retry/resume and audit log.
2. `01-discovery-audit`: GitHub repositories/branches, Cloudflare resources, Supabase project/functions/migrations, Railway/Render dependencies.
3. `02-source-of-truth-map`: service ownership, endpoint map, database ownership, event contracts and environment map.
4. `03-supabase-integrity`: read-only schema/RLS/grant/RPC checks; propose migrations, never auto-apply destructive SQL.
5. `04-github-quality`: branch protection checks, dependency audit, tests, build and PR creation.
6. `05-cloudflare-delivery`: Pages/Workers preview deploys, smoke tests, rollback metadata and custom-domain readiness.
7. `06-commerce-events`: customer, seller, catalog, inventory, order and fulfilment event routing.
8. `07-payments-finance`: signed webhook verification, idempotent payment/refund/ledger reconciliation; no simulated live charges.
9. `08-notifications`: email/SMS/push delivery with provider health and suppression handling.
10. `09-monitoring-recovery`: health checks, error routing, backup verification, incident reports and recovery runbooks.
11. `10-ai-operations`: bounded AI triage, code-review suggestions and report generation; changes remain approval-gated.

## Current status
- Registry documentation only. No n8n server has been deployed or connected yet.
- No production workflow has been imported or activated.
- No secrets are stored in this repository.
