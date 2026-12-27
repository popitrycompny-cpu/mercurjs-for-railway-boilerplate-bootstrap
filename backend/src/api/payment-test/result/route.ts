import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const status = String(req.query.status || "")
  const success = status === "success"
  res.setHeader("content-type", "text/html; charset=utf-8")
  return res.status(200).send(`<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Popitry ödeme testi</title><body style="font-family:system-ui;max-width:640px;margin:48px auto;padding:0 20px"><h1>${success ? "Ödeme adımı tamamlandı" : "Ödeme tamamlanmadı"}</h1><p>${success ? "PayTR bildirimi Mercury API'ye iletiliyor. Mercury Admin'deki ödeme sağlayıcısı test durumunu yenileyebilirsin." : "Test ödeme formundan geri döndün. Mercury Admin'deki sağlayıcı test durumunu kontrol et."}</p></body></html>`)
}
