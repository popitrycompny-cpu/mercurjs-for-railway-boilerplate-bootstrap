import { AbstractPaymentProvider, BigNumber } from "@medusajs/framework/utils"
import type {
  AuthorizePaymentInput, AuthorizePaymentOutput,
  CapturePaymentInput, CapturePaymentOutput,
  CancelPaymentInput, CancelPaymentOutput,
  DeletePaymentInput, DeletePaymentOutput,
  GetPaymentStatusInput, GetPaymentStatusOutput,
  InitiatePaymentInput, InitiatePaymentOutput,
  ProviderWebhookPayload, RefundPaymentInput, RefundPaymentOutput,
  RetrievePaymentInput, RetrievePaymentOutput,
  UpdatePaymentInput, UpdatePaymentOutput, WebhookActionResult,
} from "@medusajs/framework/types"
import { randomUUID } from "node:crypto"
import { getPopitryDb } from "../../lib/popitry-db"
import { loadIntegrationCredentials } from "../../lib/popitry-integration-secrets"

export type PopitryProviderKey = "iyzico" | "paytr" | "stripe"
export type PopitryProviderConfig = {
  provider: PopitryProviderKey
  mode: "test" | "live"
  enabled: boolean
  baseUrl: string | null
  credentials: Record<string, string>
}
export type PopitryPaymentTransaction = {
  id: string
  provider: PopitryProviderKey
  provider_reference: string
  medusa_session_id: string
  amount_minor: number
  currency: string
  mode: "test" | "live"
  status: "pending" | "paid" | "failed" | "canceled" | "partially_refunded" | "refunded"
  provider_payment_id: string | null
  provider_payment_transaction_id: string | null
  provider_token_hash: string | null
  customer_ip: string | null
  refunded_amount_minor: number
  pending_refund_amount_minor: number
}

export abstract class PopitryPaymentProviderBase extends AbstractPaymentProvider<Record<string, never>> {
  protected readonly providerKey: PopitryProviderKey

  protected constructor(container: Record<string, unknown>, providerKey: PopitryProviderKey) {
    super(container, {})
    this.providerKey = providerKey
  }

  protected async loadConfig(mode?: string, requireEnabled = false): Promise<PopitryProviderConfig> {
    const db = getPopitryDb()
    const sql = mode
      ? "select provider, mode, enabled, base_url, credentials_ciphertext, credentials_iv, credentials_key_version from public.popitry_payment_provider_configs where provider = $1 and mode = $2 limit 1"
      : "select provider, mode, enabled, base_url, credentials_ciphertext, credentials_iv, credentials_key_version from public.popitry_payment_provider_configs where provider = $1 and enabled = true limit 1"
    const result = await db.query(sql, mode ? [this.providerKey, mode] : [this.providerKey])
    const row = result.rows[0]
    if (!row?.credentials_ciphertext || !row?.credentials_iv) {
      throw new Error(this.providerKey + " için bu modda API bilgileri yapılandırılmamış.")
    }
    if (requireEnabled && row.enabled !== true) {
      throw new Error(this.providerKey + " ödeme yöntemi Mercury Admin'de etkin değil.")
    }
    return {
      provider: this.providerKey,
      mode: String(row.mode) as "test" | "live",
      enabled: row.enabled === true,
      baseUrl: row.base_url ? String(row.base_url) : null,
      credentials: await loadIntegrationCredentials(db, String(row.credentials_ciphertext), String(row.credentials_iv), Number(row.credentials_key_version || 1)),
    }
  }

  protected amountMinor(value: unknown): number {
    const amount = Number(String(value))
    if (!Number.isFinite(amount) || amount <= 0) throw new Error("Ödeme tutarı geçersiz.")
    const minor = Math.round(amount * 100)
    if (!Number.isSafeInteger(minor) || minor <= 0) throw new Error("Ödeme tutarı geçersiz.")
    return minor
  }

  protected majorAmount(minor: number): string {
    return (minor / 100).toFixed(2)
  }

  protected getSessionId(input: { data?: Record<string, unknown> }): string {
    const id = String(input.data?.sessionId || "").trim()
    if (!id) throw new Error("Medusa payment session ID eksik.")
    return id
  }

  protected async createTransaction(input: {
    providerReference: string
    sessionId: string
    amountMinor: number
    mode: "test" | "live"
    providerTokenHash?: string | null
    customerIp?: string | null
  }) {
    const db = getPopitryDb()
    const result = await db.query(
      "insert into public.popitry_payment_transactions (provider, provider_reference, medusa_session_id, amount_minor, currency, mode, status, provider_token_hash, customer_ip) values ($1, $2, $3, $4, 'TRY', $5, 'pending', $6, $7) on conflict (provider, provider_reference) do update set medusa_session_id = excluded.medusa_session_id, amount_minor = excluded.amount_minor, mode = excluded.mode, provider_token_hash = coalesce(excluded.provider_token_hash, popitry_payment_transactions.provider_token_hash), customer_ip = coalesce(excluded.customer_ip, popitry_payment_transactions.customer_ip), updated_at = now() returning *",
      [this.providerKey, input.providerReference, input.sessionId, input.amountMinor, input.mode, input.providerTokenHash || null, input.customerIp || null],
    )
    return result.rows[0] as PopitryPaymentTransaction
  }

  protected async findTransaction(data?: Record<string, unknown>, sessionId?: string): Promise<PopitryPaymentTransaction | null> {
    const reference = String(data?.providerReference || data?.merchantOid || data?.conversationId || "").trim()
    const session = String(sessionId || data?.sessionId || "").trim()
    if (!reference && !session) return null
    const db = getPopitryDb()
    const result = reference
      ? await db.query("select * from public.popitry_payment_transactions where provider = $1 and provider_reference = $2 limit 1", [this.providerKey, reference])
      : await db.query("select * from public.popitry_payment_transactions where provider = $1 and medusa_session_id = $2 order by created_at desc limit 1", [this.providerKey, session])
    return (result.rows[0] as PopitryPaymentTransaction | undefined) || null
  }

  protected async markTransactionPaid(transaction: PopitryPaymentTransaction, providerPaymentId?: string | null, providerPaymentTransactionId?: string | null) {
    const db = getPopitryDb()
    const result = await db.query(
      "update public.popitry_payment_transactions set status = 'paid', provider_payment_id = coalesce($2, provider_payment_id), provider_payment_transaction_id = coalesce($3, provider_payment_transaction_id), paid_at = coalesce(paid_at, now()), last_webhook_at = now(), updated_at = now() where id = $1 and status in ('pending', 'paid') returning *",
      [transaction.id, providerPaymentId || null, providerPaymentTransactionId || null],
    )
    return (result.rows[0] as PopitryPaymentTransaction | undefined) || transaction
  }

  protected async markTransactionFailed(transaction: PopitryPaymentTransaction) {
    const db = getPopitryDb()
    await db.query("update public.popitry_payment_transactions set status = 'failed', last_webhook_at = now(), updated_at = now() where id = $1 and status = 'pending'", [transaction.id])
  }

  protected async recordWebhookEvent(eventId: string, providerReference: string, payloadHash: string) {
    const db = getPopitryDb()
    const result = await db.query(
      "insert into public.popitry_payment_webhook_events (provider, event_id, provider_reference, payload_hash, status) values ($1, $2, $3, $4, 'received') on conflict (provider, event_id) do nothing returning id",
      [this.providerKey, eventId, providerReference, payloadHash],
    )
    return Boolean(result.rowCount)
  }

  protected async finishWebhookEvent(eventId: string, status: "processed" | "ignored" | "failed", errorMessage?: string) {
    const db = getPopitryDb()
    await db.query(
      "update public.popitry_payment_webhook_events set status = $3, error_message = $4, processed_at = now() where provider = $1 and event_id = $2",
      [this.providerKey, eventId, status, errorMessage || null],
    )
  }

  protected webhookResult(transaction: PopitryPaymentTransaction, action: "authorized" | "captured" = "authorized"): WebhookActionResult {
    return {
      action,
      data: {
        session_id: transaction.medusa_session_id,
        amount: new BigNumber(transaction.amount_minor / 100),
      },
    }
  }

  protected async statusFromData(data?: Record<string, unknown>, sessionId?: string): Promise<GetPaymentStatusOutput> {
    const transaction = await this.findTransaction(data, sessionId)
    if (!transaction) return { status: "pending" as const, data: data || {} }
    const status = transaction.status === "paid" || transaction.status === "partially_refunded" || transaction.status === "refunded"
      ? "captured"
      : transaction.status === "failed"
        ? "error"
        : transaction.status === "canceled"
          ? "canceled"
          : "pending"
    return {
      status,
      data: {
        ...(data || {}),
        providerReference: transaction.provider_reference,
        sessionId: transaction.medusa_session_id,
        transactionStatus: transaction.status,
      },
    }
  }

  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const result = await this.statusFromData(input.data, input.data?.sessionId as string | undefined)
    return { status: result.status, data: result.data }
  }

  async capturePayment(input: CapturePaymentInput): Promise<CapturePaymentOutput> {
    const transaction = await this.findTransaction(input.data, input.data?.sessionId as string | undefined)
    if (!transaction || !["paid", "partially_refunded", "refunded"].includes(transaction.status)) {
      throw new Error("Ödeme sağlayıcıda doğrulanmadan tahsil edilmiş olarak işaretlenemez.")
    }
    return { data: { ...(input.data || {}), transactionStatus: transaction.status, captured: true } }
  }

  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    const transaction = await this.findTransaction(input.data, input.data?.sessionId as string | undefined)
    if (!transaction) return { data: input.data || {} }
    if (["paid", "partially_refunded", "refunded"].includes(transaction.status)) {
      throw new Error("Tahsil edilmiş ödeme iptal edilemez; iade işlemi kullanılmalı.")
    }
    const db = getPopitryDb()
    await db.query("update public.popitry_payment_transactions set status = 'canceled', updated_at = now() where id = $1 and status = 'pending'", [transaction.id])
    return { data: { ...(input.data || {}), transactionStatus: "canceled" } }
  }

  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    const transaction = await this.findTransaction(input.data, input.data?.sessionId as string | undefined)
    if (transaction && transaction.status === "pending") {
      const db = getPopitryDb()
      await db.query("update public.popitry_payment_transactions set status = 'canceled', updated_at = now() where id = $1 and status = 'pending'", [transaction.id])
    }
    return { data: input.data || {} }
  }

  async getPaymentStatus(input: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    return this.statusFromData(input.data, input.data?.sessionId as string | undefined)
  }

  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    const transaction = await this.findTransaction(input.data, input.data?.sessionId as string | undefined)
    return { data: transaction ? { ...(input.data || {}), ...transaction } : input.data || {} }
  }

  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    const transaction = await this.findTransaction(input.data, input.data?.sessionId as string | undefined)
    if (transaction && transaction.status === "pending") {
      const db = getPopitryDb()
      await db.query("update public.popitry_payment_transactions set status = 'canceled', updated_at = now() where id = $1 and status = 'pending'", [transaction.id])
    }
    const initiated = await this.initiatePayment(input)
    return { status: initiated.status, data: initiated.data }
  }

  protected async reserveRefund(transaction: PopitryPaymentTransaction, amountMinor: number, idempotencyKey: string) {
    const db = getPopitryDb()
    const client = await db.connect()
    try {
      await client.query("begin")
      const locked = await client.query("select * from public.popitry_payment_transactions where id = $1 for update", [transaction.id])
      const row = locked.rows[0]
      if (!row) throw new Error("İade edilecek ödeme kaydı bulunamadı.")
      const existing = await client.query(
        "select id, status from public.popitry_payment_refunds where provider = $1 and idempotency_key = $2 limit 1",
        [this.providerKey, idempotencyKey],
      )
      if (existing.rows[0]) {
        if (existing.rows[0].status === "succeeded") {
          await client.query("commit")
          return { refundId: String(existing.rows[0].id), alreadySucceeded: true }
        }
        throw new Error("Bu iade isteği daha önce başlatılmış; sağlayıcı durumu uzlaştırılmadan tekrar gönderilmeyecek.")
      }
      if (!["paid", "partially_refunded"].includes(String(row.status)) ||
        Number(row.refunded_amount_minor) + Number(row.pending_refund_amount_minor) + amountMinor > Number(row.amount_minor)) {
        throw new Error("İade tutarı kalan tahsilat tutarını aşamaz veya ödeme iade için uygun değil.")
      }
      const inserted = await client.query(
        "insert into public.popitry_payment_refunds (provider, provider_reference, idempotency_key, amount_minor, status) values ($1, $2, $3, $4, 'pending') returning id",
        [this.providerKey, transaction.provider_reference, idempotencyKey, amountMinor],
      )
      await client.query(
        "update public.popitry_payment_transactions set pending_refund_amount_minor = pending_refund_amount_minor + $2, updated_at = now() where id = $1",
        [transaction.id, amountMinor],
      )
      await client.query("commit")
      return { refundId: String(inserted.rows[0].id), alreadySucceeded: false }
    } catch (error) {
      await client.query("rollback").catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  protected async completeRefund(transaction: PopitryPaymentTransaction, refundId: string, amountMinor: number, providerRefundId?: string | null) {
    const db = getPopitryDb()
    const client = await db.connect()
    try {
      await client.query("begin")
      await client.query(
        "update public.popitry_payment_refunds set status = 'succeeded', provider_refund_id = $2, error_message = null, updated_at = now() where id = $1 and status = 'pending'",
        [refundId, providerRefundId || null],
      )
      await client.query(
        "update public.popitry_payment_transactions set pending_refund_amount_minor = greatest(0, pending_refund_amount_minor - $2), refunded_amount_minor = refunded_amount_minor + $2, status = case when refunded_amount_minor + $2 >= amount_minor then 'refunded' else 'partially_refunded' end, updated_at = now() where id = $1",
        [transaction.id, amountMinor],
      )
      await client.query("commit")
    } catch (error) {
      await client.query("rollback").catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  protected async failRefund(transaction: PopitryPaymentTransaction, refundId: string, amountMinor: number, message: string) {
    const db = getPopitryDb()
    const client = await db.connect()
    try {
      await client.query("begin")
      await client.query(
        "update public.popitry_payment_refunds set status = 'failed', error_message = $2, updated_at = now() where id = $1 and status = 'pending'",
        [refundId, message.slice(0, 400)],
      )
      await client.query(
        "update public.popitry_payment_transactions set pending_refund_amount_minor = greatest(0, pending_refund_amount_minor - $2), updated_at = now() where id = $1",
        [transaction.id, amountMinor],
      )
      await client.query("commit")
    } catch (error) {
      await client.query("rollback").catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  protected async markRefundUnknown(refundId: string, message: string) {
    const db = getPopitryDb()
    await db.query(
      "update public.popitry_payment_refunds set status = 'unknown', error_message = $2, updated_at = now() where id = $1 and status = 'pending'",
      [refundId, message.slice(0, 400)],
    )
    // Keep pending_refund_amount_minor reserved until a provider reconciliation proves the outcome.
  }

  protected newReference(prefix: string) {
    return prefix + randomUUID().replace(/-/g, "").slice(0, 30).toUpperCase()
  }

  abstract initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput>
  abstract refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput>
  abstract getWebhookActionAndData(payload: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult>
}
