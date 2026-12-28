import { Text } from "@medusajs/ui"
import { useState } from "react"
import { Link } from "react-router-dom"
import { searchPopitryOperations, searchPopitryLimitations } from "../../lib/popitry-operations"
import type { OperationStatus } from "../../lib/popitry-operations"

const statusLabels: Record<OperationStatus, string> = {
  screen: "Ekran mevcut",
  verify: "Ek doğrulama gerekli",
  "not-connected": "Canlı bağlantı doğrulanmadı",
  legacy: "Ayrı altyapı",
}

export const OperationDirectory = () => {
  const [query, setQuery] = useState("")
  const groups = searchPopitryOperations(query)
  const limitations = searchPopitryLimitations(query)
  const total = groups.reduce((sum, group) => sum + group.operations.length, 0)

  return <section aria-label="Tüm işlemler dizini" className="flex min-w-0 flex-col gap-3">
    <label className="flex flex-col gap-1 text-sm font-medium">İşlem ara
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Örn. ürün, ödeme, satıcı, AI" className="border-ui-border-base bg-ui-bg-field text-ui-fg-base h-10 w-full max-w-xl rounded-md border px-3 outline-none focus-visible:shadow-borders-focus" />
    </label>
    <Text size="xsmall" className="text-ui-fg-subtle">Ekran bağlantıları ve mevcut kapsam. Bir ekranın bulunması, canlı kayıt veya sağlayıcı işleminin başarılı olduğunun kanıtı değildir.</Text>
    <Text size="small" className="text-ui-fg-muted" role="status">{total} işlem{query.trim() ? " bulundu" : " · bölümlerden seçebilirsin"}</Text>
    {groups.map(group => <details key={group.name + ":" + query} open={query.trim() ? true : undefined} className="rounded-lg border bg-ui-bg-base">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">{group.name} <span className="text-ui-fg-muted">({group.operations.length})</span></summary>
      <ul className="divide-y border-t">
        {group.operations.map(operation => <li key={operation.id} className="min-w-0">
          <Link to={operation.target.startsWith("#") ? {hash:operation.target} : operation.target} className="flex min-w-0 items-start justify-between gap-3 px-4 py-3 hover:bg-ui-bg-subtle">
            <div className="min-w-0">
              <Text weight="plus" size="small">{operation.label}</Text>
              <Text size="xsmall" className={operation.status === "not-connected" ? "text-ui-fg-error" : "text-ui-fg-muted"}>{statusLabels[operation.status]}</Text>
              {operation.note ? <Text size="xsmall" className="text-ui-fg-subtle">{operation.note}</Text> : null}
            </div>
            <span aria-hidden="true" className="text-ui-fg-muted">›</span>
          </Link>
        </li>)}
      </ul>
    </details>)}
    {limitations.length ? <details key={"limitations:"+query} open={query.trim() ? true : undefined} className="rounded-lg border bg-ui-bg-base">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Henüz eksik veya doğrulanmamış işlemler ({limitations.length})</summary>
      <ul className="divide-y border-t">{limitations.map(item => <li key={item.title} className="px-4 py-3"><Text size="small" weight="plus">{item.title}</Text><Text size="xsmall" className="text-ui-fg-subtle">{item.note}</Text></li>)}</ul>
    </details> : null}
    {!total ? <Text size="small">{limitations.length ? "Bağlı ekran bulunamadı; bilinen eksikler listelendi." : "Bu aramaya uygun işlem bulunamadı."}</Text> : null}
  </section>
}
