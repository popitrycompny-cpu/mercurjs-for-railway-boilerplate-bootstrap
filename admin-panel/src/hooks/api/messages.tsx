import { useQuery } from "@tanstack/react-query";
import { sdk } from "../../lib/client";
import { talkJsAppId } from "../../lib/talkjs-configuration";

export const useTalkJS = () => {
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["talk-js"],
    // The app is hosted on a static Pages site. fetch("/admin/talk-js")
    // returns its SPA HTML rather than the protected backend JSON route.
    // Keep the same authenticated SDK transport used by all admin requests.
    queryFn: async () => talkJsAppId(await sdk.client.fetch<unknown>("/admin/talk-js", { method: "GET" })),
    retry: false,
  });

  return { app_id: data, isLoading, isError, isFetching, refetch };
};
