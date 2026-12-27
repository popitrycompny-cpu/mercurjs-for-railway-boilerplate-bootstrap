type RecordKind = "product" | "store" | "order" | "user" | "review"
type ProductionRecord = { isDemo?: boolean; status?: string }

export function isTestRecord(record: ProductionRecord): boolean {
  return record.isDemo === true
}

export function mayManageRecord(record: ProductionRecord): boolean {
  return !isTestRecord(record)
}

const archivedStatuses: Record<RecordKind, string[]> = {
  product: ["inactive", "archived", "draft"],
  store: ["inactive", "archived", "rejected"],
  review: ["rejected", "hidden"],
  order: [],
  user: [],
}

export function visibleRecords<T extends ProductionRecord>(
  records: T[] | undefined,
  kind: RecordKind,
  includeArchive: boolean,
): T[] {
  return (records || []).filter(record => includeArchive ||
    (!isTestRecord(record) && !archivedStatuses[kind].includes((record.status || "").toLowerCase())))
}
