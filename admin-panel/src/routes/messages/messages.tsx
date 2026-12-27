import { useCallback } from "react";
import { Button, Container, Heading, Text } from "@medusajs/ui";
import { Inbox, Session } from "@talkjs/react";
import Talk from "talkjs";
import { useTalkJS } from "@hooks/api/messages";

export const Messages = () => {
  const { app_id, isLoading, isError, isFetching, refetch } = useTalkJS();

  // The existing vendor chats target the shared admin participant. Preserve
  // that address; creating a new participant would orphan existing messages.
  // Only open the provider when the authenticated backend returns a real App ID.
  const syncUser = useCallback(() => new Talk.User({ id: "admin", name: "Admin" }), []);

  return (
    <Container>
      <Heading>Mesajlar</Heading>
      <div className="h-[600px] py-4">
        {isLoading ? (
          <div className="flex h-full items-center justify-center">Mesaj servisi kontrol ediliyor…</div>
        ) : isError ? (
          <div className="flex h-full flex-col items-center justify-center gap-y-3 text-center">
            <Heading level="h2">Mesaj servisine bağlanılamadı</Heading>
            <Text className="text-ui-fg-subtle">Yönetim bağlantısı veya servis yanıtı doğrulanamadı. Bu durum mesajların boş olduğu anlamına gelmez.</Text>
            <Button variant="secondary" size="small" isLoading={isFetching} onClick={() => void refetch()}>Tekrar kontrol et</Button>
          </div>
        ) : app_id ? (
          <Session appId={app_id} syncUser={syncUser}>
            <Inbox className="h-full" />
          </Session>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-y-3 text-center">
            <Heading level="h2">Mesaj servisi yapılandırılmadı</Heading>
            <Text className="text-ui-fg-subtle">Yönetim API'si erişilebilir, ancak TalkJS App ID dönmedi. Mevcut TalkJS bağlantısı yapılandırılmadan gerçek mesajlar gösterilemez.</Text>
            <Button variant="secondary" size="small" isLoading={isFetching} onClick={() => void refetch()}>Tekrar kontrol et</Button>
          </div>
        )}
      </div>
    </Container>
  );
};
