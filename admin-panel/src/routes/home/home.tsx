import { ArrowUpRight, Package, ShoppingCart, Users, Tag, Settings, Store } from "@medusajs/icons"
import { Link } from "react-router-dom"

const shortcuts = [
  {
    title: "Ürünler",
    description: "Ürün kataloğunu, varyantları ve stok bilgilerini yönet.",
    to: "/products",
    icon: Package,
  },
  {
    title: "Siparişler",
    description: "Yeni siparişleri, teslimatları ve iadeleri takip et.",
    to: "/orders",
    icon: ShoppingCart,
  },
  {
    title: "Müşteriler",
    description: "Müşteri kayıtlarını ve hesap detaylarını görüntüle.",
    to: "/customers",
    icon: Users,
  },
  {
    title: "İndirimler",
    description: "Promosyonları ve kampanyaları düzenle.",
    to: "/promotions",
    icon: Tag,
  },
  {
    title: "Satış kanalları",
    description: "Mağaza ve satış kanalı ayarlarını yönet.",
    to: "/sales-channels",
    icon: Store,
  },
  {
    title: "Ayarlar",
    description: "Mağaza yapılandırmasına ve yönetim ayarlarına git.",
    to: "/settings",
    icon: Settings,
  },
]

export const Home = () => {
  return (
    <main className="popitry-dashboard">
      <section className="popitry-dashboard__hero">
        <div>
          <p className="popitry-dashboard__eyebrow">POPITRY • YÖNETİM MERKEZİ</p>
          <h1>Mağazana hoş geldin</h1>
          <p className="popitry-dashboard__intro">
            Popitry operasyonlarını tek bir yerden yönet. Başlamak için bir alan seç.
          </p>
        </div>
        <div className="popitry-dashboard__status">
          <span className="popitry-dashboard__status-dot" />
          Yönetim paneli
        </div>
      </section>

      <section className="popitry-dashboard__section">
        <div className="popitry-dashboard__section-heading">
          <div>
            <h2>Hızlı erişim</h2>
            <p>Günlük mağaza işlemlerine doğrudan ulaş.</p>
          </div>
        </div>
        <div className="popitry-dashboard__grid">
          {shortcuts.map(({ title, description, to, icon: Icon }) => (
            <Link className="popitry-dashboard__card" to={to} key={to}>
              <span className="popitry-dashboard__icon"><Icon /></span>
              <span className="popitry-dashboard__card-copy">
                <strong>{title}</strong>
                <span>{description}</span>
              </span>
              <ArrowUpRight className="popitry-dashboard__arrow" />
            </Link>
          ))}
        </div>
      </section>

      <section className="popitry-dashboard__note">
        <div>
          <strong>Gerçek mağaza verileri</strong>
          <p>
            Satış ve performans rakamları, API bağlantısı doğrulandığında canlı verilerle
            gösterilecektir. Bu ekranda örnek veya uydurma istatistik kullanılmaz.
          </p>
        </div>
        <Link to="/settings">Mağaza ayarlarını aç <ArrowUpRight /></Link>
      </section>
    </main>
  )
}
