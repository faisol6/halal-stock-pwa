export type PanelView = "loading" | "ready" | "empty" | "error";

export function resolvePanelView({
  loading,
  error,
  hasData,
}: {
  loading: boolean;
  error: boolean;
  hasData: boolean;
}): PanelView {
  if (error) return "error";
  if (loading) return "loading";
  return hasData ? "ready" : "empty";
}
