import "./MizzedRenewButton.css";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

export function MizzedRenewButton({postId}: {postId: number}) {
  const client = useQueryClient();
  const {toast} = useToast();
  const renew = useMutation({
    mutationFn: () => apiRequest("POST", "/api/missed-connections/" + postId + "/renew"),
    onSuccess: async () => {
      toast({title: "Connection renewed for 30 days"});
      await Promise.all(["/api/missed-connections", "/api/missed-connections/mine",
        "/api/outz/wall", "/api/outz/board", "/api/outz/board/counts"].map(path =>
        client.invalidateQueries({ queryKey: [path] })));
    },
    onError: error => toast({title: parseApiError(error, "Couldn’t renew this post."), variant: "destructive"}),
  });
  return <button type="button" className="mizzed-renew-button" disabled={renew.isPending || renew.isSuccess}
    onClick={() => renew.mutate()}>{renew.isPending ? "Renewing…" : renew.isSuccess ? "Renewed" : "Renew for 30 days"}</button>;
}
