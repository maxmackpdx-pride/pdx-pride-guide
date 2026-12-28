import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthPresentationProvider } from "./client/src/context/AuthContext";
import ZayDarkGate from "./client/src/components/map-drawers/ZayDarkGate";
import "./client/src/components/ds/tokens/colors.css";
import "./client/src/components/map-drawers/zaydark-room.css";
const nop=async()=>{};
const value={user:{id:7,displayName:"Test Member",username:"test",email:"test@example.invalid",avatarChoice:1,bio:null,photoUrl:"/synthetic-photo.svg",googleLinked:false},loading:false,login:nop,register:nop,logout:nop,refreshUser:nop};
createRoot(document.getElementById("app")!).render(<QueryClientProvider client={new QueryClient()}><AuthPresentationProvider value={value}>
  <div className="zd-live-room"><ZayDarkGate userId={7}>{alias=><p>Ready: {alias}</p>}</ZayDarkGate></div>
</AuthPresentationProvider></QueryClientProvider>);
