import { createContext, useContext, useLayoutEffect } from "react";
export { builderHref, type BuilderName } from "@shared/discoveryRooms";

type Close = () => void;
type Register = (handler: Close) => () => void;
export const BuilderCloseContext = createContext<Register | null>(null);

// Composers with a draft or a pending upload own the discard decision.
export function useBuilderClose(handler: Close) {
  const register = useContext(BuilderCloseContext);
  useLayoutEffect(() => register?.(handler), [register, handler]);
}
