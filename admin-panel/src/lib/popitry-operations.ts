export type OperationStatus = "screen" | "verify" | "not-connected" | "legacy"
export type PopitryOperation = { id: string; label: string; target: string; status: OperationStatus; keywords?: string; note?: string }
export type PopitryOperationGroup = { name: string; operations: readonly PopitryOperation[] }

// Fixed operation directory: no arbitrary URL, provider, command or write endpoint.
export const POPITRY_OPERATION_GROUPS: readonly PopitryOperationGroup[] = [
  { name: "Site ve görünüm", operations: [
    {id:"home",label:"Ana sayfa, widget ve vitrin",target:"#web-widget-editor",status:"screen",keywords:"banner widget sıra sürükle önizleme yayınla gizle göster",note:"Mevcut düzenleyici; kaydetme sonrası gerçek web etkisi ayrı doğrulanmalı."},
    {id:"header",label:"Marka, logo, duyuru ve üst menü",target:"#site-settings",status:"screen",keywords:"arama çubuğu navbar favicon favori sepet bildirim"},
    {id:"theme",label:"Tema, renk, font ve butonlar",target:"#theme",status:"screen"},
    {id:"banner",label:"Kampanya bannerı ekle",target:"#banners",status:"screen",note:"Mevcut ekleme işlemi; düzenleme ve silme bu ekranda doğrulanmış değil."},
    {id:"editor",label:"Ayrıntılı görsel düzenleyici",target:"/popitry/editor",status:"verify",note:"Harici mobil düzenleyici bağlantısı ayrıca doğrulanmalı."},
    {id:"maintenance",label:"Bakım ve acil uygulama durdurma",target:"#maintenance-settings",status:"verify",keywords:"kapat aç kill switch erişim",note:"İstemci bakım ayarıdır; sunucuyu veya API’yi kapatmaz."},
    {id:"splash",label:"Mobil açılış ekranı",target:"#mobile-splash-settings",status:"verify",note:"API ayarı mevcut; mobil istemcide uygulanması ayrıca doğrulanmalı."},
    {id:"logistics",label:"Kargo ve vergi ayarları",target:"#logistics-settings",status:"verify",keywords:"kdv vergi teslimat ücretsiz kargo",note:"Vergi ve kargo hesaplarının gerçek işlemlerle doğrulanması gerekir."},
    {id:"cod",label:"Kapıda ödeme ayarları",target:"#payment-settings",status:"verify",keywords:"ödeme nakit limit checkout",note:"Mevcut ayar ekranı; işlem mutabakatı ayrıca doğrulanmalı."},
    {id:"card",label:"Kart ve havale/EFT",target:"#payment-settings",status:"not-connected",keywords:"stripe iyzico paytr ödeme banka pos",note:"Canlı sağlayıcı ve ödeme doğrulaması tamamlanmadı."},
  ]},
  { name: "Ürün, mağaza ve satıcı", operations: [
    {id:"seller-create",label:"Satıcı ve mağaza oluştur",target:"#new-seller",status:"screen",keywords:"satıcı başvuru hesap mağaza aç geçici parola"},
    {id:"seller-approval",label:"Satıcı başvuruları ve müşteri hesapları",target:"#sellers",status:"screen",keywords:"onayla reddet kullanıcı askıya al aç"},
    {id:"stores",label:"Mağaza yönetimi ve vitrin ayarları",target:"#stores",status:"screen",keywords:"logo kapak durum komisyon"},
    {id:"product-create",label:"Ürün ekle, düzenle ve arşivle",target:"#products",status:"screen",keywords:"stok fiyat sku ürün fotoğraf kategori mağaza medya yükle"},
    {id:"media",label:"Ürün görselleri ve medya yükleme",target:"#products",status:"screen",note:"Ürün formundaki medya seçici ve yükleme."},
    {id:"categories",label:"Kategori ekle, düzenle ve arşivle",target:"#marketing",status:"screen",keywords:"kategori aktif pasif"},
    {id:"reviews",label:"Ürün yorumları moderasyonu",target:"#reviews",status:"screen",keywords:"yayınla gizle yorum değerlendirme"},
    {id:"coupons",label:"Kupon oluştur ve pasifleştir",target:"#reviews",status:"screen",keywords:"indirim promosyon kampanya kupon"},
  ]},
  { name: "Sipariş, iade ve finans", operations: [
    {id:"orders",label:"Sipariş durumları ve kargolama",target:"#orders",status:"screen",keywords:"sipariş durum takip teslim taşıyıcı kargo"},
    {id:"cod-confirm",label:"Kapıda ödeme tahsilat kaydı",target:"#orders",status:"verify",keywords:"ödeme tahsil edildi nakit",note:"Yalnızca uygun teslim edilen siparişlerde mevcut kontrol görünür."},
    {id:"returns",label:"İade ve uyuşmazlık işlemleri",target:"#aftercare",status:"verify",keywords:"iade kabul red uyuşmazlık ödeme geri",note:"Durum yönetimi mevcut; gerçek sağlayıcı iadesi ayrıca doğrulanmalı."},
    {id:"finance",label:"Finans ve ödeme kayıtları",target:"#finance",status:"verify",keywords:"ciro gelir komisyon hakediş ödeme",note:"Kayıt ve özet ekranı; banka/sağlayıcı mutabakatı kanıtı değildir."},
    {id:"report",label:"Satış raporu ve mağaza göstergeleri",target:"#overview",status:"screen",keywords:"analitik ciro stok müşteri rapor"},
  ]},
  { name: "Sistem ve bağlantılar", operations: [
    {id:"security",label:"Ekip, personel ve güvenlik merkezi",target:"#security",status:"screen",keywords:"rol personel denetim güvenlik oturum aktif pasif"},
    {id:"connection",label:"Bağlantı kontrolü, arşiv ve oturum",target:"#connection-details",status:"screen",keywords:"veritabanı api render arşiv test kayıt bağlan oturum kapat"},
    {id:"notifications",label:"Uygulama içi duyurular",target:"#notifications",status:"verify",keywords:"bildirim göndermek müşteri satıcı",note:"Kayıt ve gönderme kontrolleri mevcut; gerçek gönderim denenmedi."},
    {id:"ai",label:"Popi AI ayarı ve bağlantı testi",target:"#ai",status:"verify",keywords:"ai yapay zeka chatbot model api konuşma",note:"Canlı model sağlayıcısının erişimi ve yanıtı ayrıca doğrulanmalı."},
    {id:"automations",label:"Otomasyon kuralları ve çalışma geçmişi",target:"#automations",status:"verify",keywords:"otomasyon tetikleyici duraklat çalışma geçmişi bildirim",note:"Mevcut kontrol ve kayıt akışı; otomatik canlı çalıştırma kanıtlanmadı."},
    {id:"apps",label:"Müşteri ve satıcı uygulamaları, trafik raporu",target:"#apps",status:"verify",keywords:"uygulama mobil web cloudflare analitik",note:"Mevcut bağlantılar; gerçek uçtan uca işlemler ayrı test gerektirir."},
    {id:"talkjs",label:"Satıcı mesajları / TalkJS",target:"/messages",status:"not-connected",keywords:"mesaj sohbet talkjs",note:"Mesaj servisi yapılandırmasının güncel erişimi doğrulanmadı."},
  ]},
  { name: "Geliştirme ve yayın", operations: [
    {id:"release",label:"Sürüm durumu ve sağlayıcı panoları",target:"#develop",status:"verify",keywords:"github cloudflare render kod commit branch pr test ci deployment",note:"Salt okunur GitHub ana dal/PR/CI ve canlı HTTP erişimi; dağıtım kimliği ayrıca doğrulanmalı."},
    {id:"release-write",label:"Panel içinden kod yayınla ve geri al",target:"#develop",status:"not-connected",keywords:"deploy yayın rollback geri al kod pr",note:"Doğrulanmış sağlayıcı bağlantısı ve denetimli yayın yetkisi henüz etkin değil."},
  ]},
  { name: "Gelişmiş altyapı (ayrı veri kaynağı)", operations: [
    {id:"legacy-orders",label:"Altyapı siparişleri",target:"/orders",status:"legacy",keywords:"medusa eski sipariş"},
    {id:"legacy-products",label:"Altyapı ürünleri ve koleksiyonları",target:"/products",status:"legacy",keywords:"medusa eski ürün kategori"},
    {id:"legacy-collections",label:"Altyapı koleksiyonları",target:"/collections",status:"legacy"},
    {id:"legacy-categories",label:"Altyapı kategorileri",target:"/categories",status:"legacy"},
    {id:"legacy-stock",label:"Altyapı stok yönetimi",target:"/inventory",status:"legacy"},
    {id:"legacy-reservations",label:"Altyapı stok rezervasyonları",target:"/reservations",status:"legacy"},
    {id:"legacy-customers",label:"Altyapı müşterileri",target:"/customers",status:"legacy"},
    {id:"legacy-groups",label:"Altyapı müşteri grupları",target:"/customer-groups",status:"legacy"},
    {id:"legacy-sellers",label:"Altyapı satıcıları",target:"/sellers",status:"legacy"},
    {id:"legacy-promotions",label:"Altyapı promosyonları",target:"/promotions",status:"legacy"},
    {id:"legacy-campaigns",label:"Altyapı kampanyaları",target:"/campaigns",status:"legacy"},
    {id:"legacy-price",label:"Altyapı fiyat listeleri",target:"/price-lists",status:"legacy"},
    {id:"legacy-seller-requests",label:"Altyapı satıcı başvuruları",target:"/requests/seller",status:"legacy"},
    {id:"legacy-product-requests",label:"Altyapı ürün başvuruları",target:"/requests/product/",status:"legacy"},
    {id:"legacy-tag-requests",label:"Altyapı etiket başvuruları",target:"/requests/product-tag",status:"legacy"},
    {id:"legacy-type-requests",label:"Altyapı ürün türü başvuruları",target:"/requests/product-type",status:"legacy"},
    {id:"legacy-review-requests",label:"Altyapı yorum kaldırma talepleri",target:"/requests/review-remove",status:"legacy"},
    {id:"legacy-update-requests",label:"Altyapı ürün güncelleme talepleri",target:"/requests/product-update",status:"legacy"},
    {id:"legacy-return-requests",label:"Altyapı iade talepleri",target:"/requests/return",status:"legacy"},
    {id:"legacy-category-requests",label:"Altyapı kategori başvuruları",target:"/requests/product-category",status:"legacy"},
    {id:"legacy-collection-requests",label:"Altyapı koleksiyon başvuruları",target:"/requests/product-collection",status:"legacy"},
    {id:"legacy-settings",label:"Altyapı ve mağaza ayarları",target:"/settings",status:"legacy"},
  ]},
]
const normalize = (text: string) => text.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/ı/g,"i").trim()
export function searchPopitryOperations(query: string) {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  return POPITRY_OPERATION_GROUPS.map(group => ({ ...group, operations: group.operations.filter(operation =>
    words.every(word => normalize([operation.label, operation.keywords || "", operation.note || "", group.name].join(" ")).includes(word))
  ) })).filter(group => group.operations.length)
}

export const POPITRY_OPERATION_LIMITATIONS = [
  {title:"Marka kataloğu ve ürün soru-cevap yönetimi",note:"Bu merkezde ayrı marka CRUD veya ürün soru-cevap moderasyon ekranı doğrulanmadı.",keywords:"marka brand soru cevap q&a moderasyon"},
  {title:"Banner güncelleme/silme ve tam kayıt sayfalaması",note:"Banner ekleme var. Ürün ve sipariş dahil listelerin tüm sayfalarını yönetmek ayrıca tamamlanmalı.",keywords:"banner düzenle sil sayfa pagination ürün sipariş liste"},
  {title:"Finansal sağlayıcı ve hakediş işlemleri",note:"Finans özeti ve kayıtlar var; gerçek kart tahsilatı, iade ve hakediş mutabakatı kanıtlanmadı.",keywords:"ödeme finans iade hakediş komisyon mutabakat"},
  {title:"Yönetici rolü ve yetki düzenleme",note:"Mevcut personeli yönetme kontrolü var; tüm özel rol ve izinleri bu merkezden düzenleme doğrulanmadı.",keywords:"yetki rol izin kullanıcı personel rbac"},
  {title:"AI, otomatik bildirim ve dış mesajlaşma",note:"Model cevabı, gerçek otomatik tetikleme ve TalkJS bağlantısı ayrıca doğrulanmalı.",keywords:"ai yapay zeka popi otomasyon bildirim talkjs mesaj"},
  {title:"Mobil istemci ve güvenli yayın kontrolü",note:"Flutter görünüm etkisi ve panel içinden sağlayıcı dağıtım/geri alma yetkisi doğrulanmadı.",keywords:"mobil flutter yayın deploy github cloudflare render rollback"},
] as const
export function searchPopitryLimitations(query: string) {
  const words = normalize(query).split(/\s+/).filter(Boolean)
  return POPITRY_OPERATION_LIMITATIONS.filter(item => words.every(word => normalize([item.title,item.note,item.keywords].join(" ")).includes(word)))
}
