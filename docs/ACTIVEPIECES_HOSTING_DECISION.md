# Activepieces Community Edition hosting decision

## Target

Activepieces Community Edition is the selected visual automation platform for Popitry. The application should be self-hosted and connected to Supabase, GitHub, Cloudflare and the Popitry API. The one-container hobby mode is not an acceptable production deployment.

## Official deployment requirements

The official self-hosted Docker Compose deployment runs four components:

- App/API
- Worker
- PostgreSQL
- Redis/Valkey queue

The official minimum for the Docker Compose setup is 2 vCPU and 4 GB RAM. Activepieces labels the single-container PGLite + in-memory queue mode as a hobbyist/personal installation, not a production setup. See:
- https://www.activepieces.com/docs/install/options/docker-compose
- https://www.activepieces.com/docs/install/options/docker

The Community Edition core is MIT-licensed and does not meter runs/users, but self-hosting still requires compute, persistent database storage, a durable queue, backups, upgrades and monitoring:
- https://www.activepieces.com/solutions/open-source-developers

## Current Popitry hosting constraints

- The currently inspected Render service named `popitry-n8n` is an n8n service, not Activepieces. It is on the Free plan and has not been converted.
- The existing Render Free Key Value instance is Redis-compatible but in-memory only. Render documents that Free Key Value loses all data on restart/maintenance and does not support persistence.
- Render Free web services can restart at any time and do not support persistent disks. Render explicitly says Free services are not intended for production.

Official Render references:
- https://render.com/docs/free
- https://render.com/docs/key-value

## Decision / release gate

Do not label an Activepieces PGLite + memory-queue container as production. Do not attach production order/payment webhooks to a volatile queue.

Before production activation, provision or identify:
1. A continuously available app/worker compute allocation meeting the official minimum.
2. A persistent PostgreSQL database. Prefer the existing Popitry Supabase production project only after verifying connection-pool limits and creating a dedicated Activepieces database/schema.
3. A persistent Redis/Valkey queue. The current Render Free Key Value instance is not acceptable for this.
4. Durable backups for Activepieces data and the encryption/JWT secrets.
5. A public HTTPS webhook URL behind Cloudflare, with authentication and rate limiting.

No paid resources may be created or upgraded without explicit owner approval. Until a durable free/approved host exists, keep Activepieces as a deployment blocker and run critical commerce state transitions transactionally inside Supabase/Postgres rather than relying on an unavailable automation worker.
