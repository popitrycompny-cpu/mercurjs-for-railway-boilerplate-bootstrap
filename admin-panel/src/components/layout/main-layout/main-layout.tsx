import {
  BottomToTop,
  BuildingStorefront,
  Buildings,
  ChatBubble,
  ChevronDownMini,
  CogSixTooth,
  CurrencyDollar,
  EllipsisHorizontal,
  MagnifyingGlass,
  MinusMini,
  OpenRectArrowOut,
  ReceiptPercent,
  Shopping,
  ShoppingCart,
  SquaresPlus,
  Tag,
  Users,
} from "@medusajs/icons";
import { Avatar, Divider, DropdownMenu, Text, clx } from "@medusajs/ui";
import { Collapsible as RadixCollapsible } from "radix-ui";
import { useTranslation } from "react-i18next";

import { useStore } from "../../../hooks/api/store";
import { Skeleton } from "../../common/skeleton";
import { INavItem, NavItem } from "../../layout/nav-item";
import { Shell } from "../../layout/shell";

import { Link, useLocation, useNavigate } from "react-router-dom";
import { useLogout } from "../../../hooks/api";
import { queryClient } from "../../../lib/query-client";
import { sdk } from "../../../lib/client";
import { useExtension } from "../../../providers/extension-provider";
import { useSearch } from "../../../providers/search-provider";
import { UserMenu } from "../user-menu";
import { useDocumentDirection } from "../../../hooks/use-document-direction";
import { POPITRY_WORKSPACES, popitryWorkspaceForHash } from "../../../lib/popitry-admin-workspaces";
import { useSidebar } from "../../../providers/sidebar-provider";

export const MainLayout = () => {
  return (
    <Shell>
      <MainSidebar />
    </Shell>
  );
};

const MainSidebar = () => {
  return (
    <aside className="flex flex-1 flex-col justify-between overflow-y-auto">
      <div className="flex flex-1 flex-col">
        <div className="bg-ui-bg-subtle sticky top-0">
          <Header />
          <div className="px-3">
            <Divider variant="dashed" />
          </div>
        </div>
        <div className="flex flex-1 flex-col justify-between">
          <div className="flex flex-1 flex-col">
            <CoreRouteSection />
          </div>
        </div>
        <div className="bg-ui-bg-subtle sticky bottom-0">
          <UserSection />
        </div>
      </div>
    </aside>
  );
};

const Logout = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const { mutateAsync: logoutMutation } = useLogout();

  const handleLogout = async () => {
    // Revoke the linked Popitry/Canvas bearer session before ending the Mercury session.
    // The token is tab-scoped and is never written to localStorage.
    const popitryToken =
      typeof window !== "undefined"
        ? window.sessionStorage.getItem("popitry_adminium_sso_token")
        : null;

    if (popitryToken) {
      try {
        await sdk.client.fetch("/admin/popitry/sso/revoke", {
          method: "POST",
          body: { token: popitryToken },
        });
      } catch (error) {
        console.warn("Popitry editor session revoke failed during logout.", error);
      } finally {
        window.sessionStorage.removeItem("popitry_adminium_sso_token");
      }
    }

    await logoutMutation(undefined, {
      onSuccess: () => {
        /**
         * When the user logs out, we want to clear the query cache
         */
        queryClient.clear();
        navigate("/login");
      },
    });
  };

  return (
    <DropdownMenu.Item onClick={handleLogout}>
      <div className="flex items-center gap-x-2">
        <OpenRectArrowOut className="text-ui-fg-subtle" />
        <span>{t("app.menus.actions.logout")}</span>
      </div>
    </DropdownMenu.Item>
  );
};

const Header = () => {
  const { t } = useTranslation();
  const { store, isPending, isError, error } = useStore();
  const direction = useDocumentDirection();
  const name = store?.name === "Medusa Store" ? "Popitry" : store?.name;
  const fallback = "P";

  const isLoaded = !isPending && !!store && !!name && !!fallback;

  if (isError) {
    throw error;
  }

  return (
    <div className="w-full p-3">
      <DropdownMenu dir={direction}>
        <DropdownMenu.Trigger
          disabled={!isLoaded}
          className={clx(
            "bg-ui-bg-subtle transition-fg grid w-full grid-cols-[24px_1fr_15px] items-center gap-x-3 rounded-md p-0.5 pe-2 outline-none",
            "hover:bg-ui-bg-subtle-hover",
            "data-[state=open]:bg-ui-bg-subtle-hover",
            "focus-visible:shadow-borders-focus"
          )}
        >
          {fallback ? (
            <Avatar variant="squared" size="xsmall" fallback={fallback} />
          ) : (
            <Skeleton className="h-6 w-6 rounded-md" />
          )}
          <div className="block overflow-hidden text-start">
            {name ? (
              <Text
                size="small"
                weight="plus"
                leading="compact"
                className="truncate"
              >
                Popitry
              </Text>
            ) : (
              <Skeleton className="h-[9px] w-[120px]" />
            )}
          </div>
          <EllipsisHorizontal className="text-ui-fg-muted" />
        </DropdownMenu.Trigger>
        {isLoaded && (
          <DropdownMenu.Content className="w-[var(--radix-dropdown-menu-trigger-width)] min-w-0">
            <div className="flex items-center gap-x-3 px-2 py-1">
              <Avatar variant="squared" size="small" fallback={fallback} />
              <div className="flex flex-col overflow-hidden">
                <Text
                  size="small"
                  weight="plus"
                  leading="compact"
                  className="truncate"
                >
                  {name}
                </Text>
                <Text
                  size="xsmall"
                  leading="compact"
                  className="text-ui-fg-subtle"
                >
                  {t("app.nav.main.store")}
                </Text>
              </div>
            </div>
            <DropdownMenu.Separator />
            <DropdownMenu.Item className="gap-x-2" asChild>
              <Link to="/settings/store">
                <BuildingStorefront className="text-ui-fg-subtle" />
                Mağaza ayarları
              </Link>
            </DropdownMenu.Item>
            <DropdownMenu.Separator />
            <Logout />
          </DropdownMenu.Content>
        )}
      </DropdownMenu>
    </div>
  );
};

const useCoreRoutes = (): Omit<INavItem, "pathname">[] => {
  return [
    {
      icon: <SquaresPlus />,
      label: "Popitry Yönetim Paneli",
      to: "/popitry",
    },
    {
      icon: <SquaresPlus />,
      label: "Görsel Düzenleyici",
      to: "/popitry/editor",
    },
    {
      icon: <ShoppingCart />,
      label: "Siparişler",
      to: "/orders",
      items: [
        // TODO: Enable when domin is introduced
        // {
        //   label: t("draftOrders.domain"),
        //   to: "/draft-orders",
        // },
      ],
    },
    {
      icon: <Tag />,
      label: "Ürünler",
      to: "/products",
      items: [
        {
          label: "Koleksiyonlar",
          to: "/collections",
        },
        {
          label: "Kategoriler",
          to: "/categories",
        },
        // TODO: Enable when domin is introduced
        // {
        //   label: t("giftCards.domain"),
        //   to: "/gift-cards",
        // },
      ],
    },
    {
      icon: <Buildings />,
      label: "Stok Yönetimi",
      to: "/inventory",
      items: [
        {
          label: "Stok Rezervasyonları",
          to: "/reservations",
        },
      ],
    },
    {
      icon: <Users />,
      label: "Müşteriler",
      to: "/customers",
      items: [
        {
          label: "Müşteri Grupları",
          to: "/customer-groups",
        },
      ],
    },
    {
      icon: <Shopping />,
      label: "Satıcılar",
      to: "/sellers",
    },
    {
      icon: <ReceiptPercent />,
      label: "Kampanyalar",
      to: "/promotions",
      items: [
        {
          label: "Kampanya Yönetimi",
          to: "/campaigns",
        },
      ],
    },
    {
      icon: <CurrencyDollar />,
      label: "Fiyat Listeleri",
      to: "/price-lists",
    },
    {
      icon: <BottomToTop />,
      label: "Başvurular",
      to: "requests/seller",
      items: [
        {
          label: "Satıcı Başvuruları",
          to: "/requests/seller",
        },
        {
          label: "Ürün Başvuruları",
          to: "/requests/product/",
        },
        {
          label: "Etiket Başvuruları",
          to: "/requests/product-tag",
        },
        {
          label: "Ürün Türü Başvuruları",
          to: "/requests/product-type",
        },
        {
          label: "Yorum Kaldırma Talepleri",
          to: "/requests/review-remove",
        },
        {
          label: "Ürün Güncelleme Talepleri",
          to: "/requests/product-update",
        },
        {
          label: "İade Talepleri",
          to: "/requests/return",
        },
        {
          label: "Kategori Başvuruları",
          to: "/requests/product-category",
        },
        {
          label: "Koleksiyon Başvuruları",
          to: "/requests/product-collection",
        },
      ],
    },
    {
      icon: <ChatBubble />,
      label: "Mesajlar",
      to: "/messages",
    },
  ];
};

const Searchbar = () => {
  const { t } = useTranslation();
  const { toggleSearch } = useSearch();

  return (
    <div className="px-3">
      <button
        onClick={toggleSearch}
        className={clx(
          "bg-ui-bg-subtle text-ui-fg-subtle flex w-full items-center gap-x-2.5 rounded-md px-2 py-1 outline-none",
          "hover:bg-ui-bg-subtle-hover",
          "focus-visible:shadow-borders-focus"
        )}
      >
        <MagnifyingGlass />
        <div className="flex-1 text-start">
          <Text size="small" leading="compact" weight="plus">
            {t("app.search.label")}
          </Text>
        </div>
        <Text size="small" leading="compact" className="text-ui-fg-muted">
          ⌘K
        </Text>
      </button>
    </div>
  );
};

const CoreRouteSection = () => {
  const coreRoutes = useCoreRoutes();
  const location = useLocation();
  const isTechnical = location.pathname !== "/" && !location.pathname.startsWith("/popitry");
  const { mobile, toggle } = useSidebar();
  const isDirectory = (location.pathname === "/popitry" || location.pathname === "/popitry/") && location.hash === "#all-actions";
  const active = isDirectory ? null : location.pathname === "/popitry" || location.pathname === "/popitry/" ? popitryWorkspaceForHash(location.hash) : location.pathname.startsWith("/popitry/editor") ? "site" : null;
  const primaryIcons = { overview: <SquaresPlus />, orders: <ShoppingCart />, catalog: <Tag />, site: <BuildingStorefront />, system: <CogSixTooth />, develop: <BottomToTop /> };

  const { getMenu } = useExtension();

  const menuItems = getMenu("coreExtensions");

  menuItems.forEach((item) => {
    if (item.nested) {
      const route = coreRoutes.find((route) => route.to === item.nested);
      if (route) {
        route.items?.push(item);
      }
    }
  });

  return (
    <nav className="flex flex-col gap-y-1 py-3">
      <nav aria-label="Popitry çalışma alanları" className="flex flex-col gap-1 px-3">
        {POPITRY_WORKSPACES.map(item => (
          <Link key={item.id} to={{ pathname: "/popitry", hash: item.hash }} aria-current={active === item.id ? "page" : undefined}
            onClick={() => { if (mobile) toggle("mobile") }}
            className={clx("flex items-center gap-2 rounded-md px-2 py-2 text-sm font-medium outline-none focus-visible:shadow-borders-focus", active === item.id ? "bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest" : "text-ui-fg-subtle hover:bg-ui-bg-subtle-hover")}>
            <span className="flex size-5 items-center justify-center text-ui-fg-muted" aria-hidden="true">{primaryIcons[item.id]}</span><span>{item.label}</span>
          </Link>
        ))}
      </nav>
      <div className="px-3">
        <Link to={{pathname:"/popitry",hash:"#all-actions"}} aria-current={isDirectory ? "page" : undefined} onClick={() => {if(mobile) toggle("mobile")}} className={clx("flex items-center gap-2 rounded-md px-2 py-2 text-sm font-medium",isDirectory ? "bg-ui-bg-base text-ui-fg-base shadow-elevation-card-rest" : "text-ui-fg-subtle hover:bg-ui-bg-subtle-hover")}> <MagnifyingGlass className="size-5 text-ui-fg-muted" aria-hidden="true" /> Tüm işlemler</Link>
      </div>
      <RadixCollapsible.Root key={String(isTechnical)} defaultOpen={isTechnical}>
        <RadixCollapsible.Trigger className="flex w-full items-center justify-between rounded-md px-4 py-2 text-start text-xs text-ui-fg-subtle hover:bg-ui-bg-subtle">
          Gelişmiş sistem araçları <ChevronDownMini />
        </RadixCollapsible.Trigger>
        <RadixCollapsible.Content>
          <Text size="xsmall" className="mx-4 mb-2 text-ui-fg-muted">Mevcut Medusa altyapı ekranları; Popitry üretim verileri için merkezi paneli kullan.</Text>
          <Searchbar />
          {coreRoutes.filter(route => route.to !== "/popitry").map(route => <NavItem key={route.to} {...route} />)}
          <ExtensionRouteSection />
          <UtilitySection />
        </RadixCollapsible.Content>
      </RadixCollapsible.Root>
    </nav>
  );
};

const ExtensionRouteSection = () => {
  const { t } = useTranslation();
  const { getMenu } = useExtension();

  const menuItems = getMenu("coreExtensions").filter((item) => !item.nested);

  if (!menuItems.length) {
    return null;
  }

  return (
    <div>
      <div className="px-3">
        <Divider variant="dashed" />
      </div>
      <div className="flex flex-col gap-y-1 py-3">
        <RadixCollapsible.Root defaultOpen={false}>
          <div className="px-4">
            <RadixCollapsible.Trigger asChild className="group/trigger">
              <button className="text-ui-fg-subtle flex w-full items-center justify-between px-2">
                <Text size="xsmall" weight="plus" leading="compact">
                  {t("app.nav.common.extensions")}
                </Text>
                <div className="text-ui-fg-muted">
                  <ChevronDownMini className="group-data-[state=open]/trigger:hidden" />
                  <MinusMini className="group-data-[state=closed]/trigger:hidden" />
                </div>
              </button>
            </RadixCollapsible.Trigger>
          </div>
          <RadixCollapsible.Content>
            <nav className="flex flex-col gap-y-0.5 py-1 pb-4">
              {menuItems.map((item, i) => {
                return (
                  <NavItem
                    key={i}
                    to={item.to}
                    label={item.label}
                    icon={item.icon ? item.icon : <SquaresPlus />}
                    items={item.items}
                    type="extension"
                  />
                );
              })}
            </nav>
          </RadixCollapsible.Content>
        </RadixCollapsible.Root>
      </div>
    </div>
  );
};

const UtilitySection = () => {
  const location = useLocation();

  return (
    <div className="flex flex-col gap-y-0.5 py-3">
      <NavItem
        label="Ayarlar"
        to="/settings"
        from={location.pathname}
        icon={<CogSixTooth />}
      />
    </div>
  );
};

const UserSection = () => {
  return (
    <div>
      <div className="px-3">
        <Divider variant="dashed" />
      </div>
      <UserMenu />
    </div>
  );
};
