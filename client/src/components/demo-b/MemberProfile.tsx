import { CardStage, InDrawer } from "../cards/CardStage";
import { lazy, useContext, Suspense, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import "./MemberProfile.css";

const MemberProfileCard = lazy(()=>import("./MemberProfileCard"));

// Only the button mounts with the Inbox. No profile lookup until the member asks.
export default function MemberProfile({username,children}:{username:string;children:ReactNode}) {
  const {user} = useAuth();
  const [open,setOpen] = useState(false);
  const drawer = useContext(InDrawer);
  if (!user) return null;
  const content = <Dialog.Content className="b-profile" aria-describedby={undefined}>
        <Dialog.Title className="sr-only">Profile of @{username}</Dialog.Title>
        <Dialog.Close className="b-profile-close" aria-label="Close profile"><X size={20} aria-hidden/></Dialog.Close>
        <Suspense fallback={<p role="status">Loading profile…</p>}>
          <MemberProfileCard key={user.id+":"+username} viewer={user} username={username} close={()=>setOpen(false)}/>
        </Suspense>
      </Dialog.Content>;
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger className="b-profile-trigger" aria-label={"View profile of @"+username}>{children}</Dialog.Trigger>
    {drawer ? open && <CardStage className="inbox-profile-stage" onClose={() => setOpen(false)}>
      <Dialog.Overlay className="b-profile-cover"/>
      {content}
    </CardStage> : <Dialog.Portal>
      <Dialog.Overlay className="b-profile-cover"/>
      {content}
    </Dialog.Portal>}
  </Dialog.Root>;
}
