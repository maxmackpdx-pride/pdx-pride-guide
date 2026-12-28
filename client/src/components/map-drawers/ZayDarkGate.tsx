import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { apiRequest, parseApiError } from "@/lib/queryClient";
import ZayDarkAvatarSettings from "./ZayDarkAvatarSettings";

const base = "/api/maps/v1/zaydark";

// Same entry point from the map and the drawer. Never mount People, City
// Chat or Groups until a fresh check finishes for the current account.
export default function ZayDarkGate({
  userId,
  children,
}: {
  userId: number;
  children: (alias: string) => ReactNode;
}) {
  const { refreshUser } = useAuth();
  const [birthDate, setBirthDate] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [alias, setAlias] = useState("");
  const [bio, setBio] = useState("");
  const access = useQuery({
    queryKey: [base + "/entry", userId],
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: async () => {
      const { signedIn, adultOptIn } = await apiRequest("GET", base + "/consent").then((r) => r.json());
      const card =
        signedIn && adultOptIn ? await apiRequest("GET", base + "/alias").then((r) => r.json()) : null;
      return { signedIn, adultOptIn, alias: card?.alias as string | undefined };
    },
  });
  const enter = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", base + "/consent", { confirmed18: true });
      const check = await access.refetch();
      if (!check.isError && check.data?.adultOptIn) setConfirmed(true);
    },
  });
  const create = useMutation({
    mutationFn: () => apiRequest("POST", base + "/alias", { alias, bio, birthDate }),
    onSuccess: async () => {
      setBirthDate("");
      await access.refetch();
    },
  });

  if (access.isError)
    return (
      <p role="alert">
        Couldn’t check access.{" "}
        <button type="button" className="zd-button" onClick={() => void access.refetch()}>
          Retry
        </button>
      </p>
    );
  if (!access.isFetchedAfterMount || !access.data) return <p role="status">Checking access…</p>;
  if (!access.data.signedIn)
    return (
      <button type="button" className="zd-button" onClick={() => void refreshUser()}>
        Refresh account
      </button>
    );
  if (access.data.adultOptIn && access.data.alias) return <><ZayDarkAvatarSettings key={userId} account={userId}/>{children(access.data.alias)}</>;

  const today = new Date();
  const latest =
    String(today.getFullYear() - 18) +
    "-" +
    String(today.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(today.getDate()).padStart(2, "0");
  if (!confirmed || !access.data.adultOptIn)
    return (
      <form
        className="zd-entry"
        onSubmit={(e) => {
          e.preventDefault();
          if (birthDate && birthDate <= latest && !enter.isPending) enter.mutate();
        }}
      >
        <h2>Before you enter</h2>
        <p>ZayDark is for adults 18 and over. Stay off the map while you browse.</p>
        <label>
          Date of birth
          <input
            type="date"
            required
            autoComplete="bday"
            max={latest}
            value={birthDate}
            onChange={(e) => setBirthDate(e.currentTarget.value)}
          />
        </label>
        <small>Your birth date isn’t saved in your ZayDark profile.</small>
        {birthDate > latest && <p role="alert">You need to be 18 or older to continue.</p>}
        {enter.isError && <p role="alert">{parseApiError(enter.error, "Couldn’t check your access.")}</p>}
        <button className="zd-button zd-primary" disabled={!birthDate || birthDate > latest || enter.isPending}>
          I’m 18 or older
        </button>
        <Link className="zd-button" href="/b">
          Back to Hub
        </Link>
      </form>
    );
  return (
    <form
      className="zd-entry"
      onSubmit={(e) => {
        e.preventDefault();
        if (alias.trim() && !create.isPending) create.mutate();
      }}
    >
      <h2>Your ZayDark alias</h2>
      <p>This name appears in City Chat and Groups. Your public profile stays separate.</p>
      <label>
        Alias
        <input
          type="text"
          placeholder="@Nico503"
          autoComplete="off"
          autoCapitalize="none"
          maxLength={40}
          required
          value={alias}
          onChange={(e) => setAlias(e.currentTarget.value)}
        />
      </label>
      <label>
        About me · optional
        <textarea rows={2} value={bio} maxLength={320} onChange={(e) => setBio(e.currentTarget.value)} />
      </label>
      <small>You stay hidden until you go live.</small>
      {create.isError && <p role="alert">{parseApiError(create.error, "Couldn’t save your alias.")}</p>}
      <button className="zd-button zd-primary" disabled={!alias.trim() || create.isPending}>
        Save alias and continue
      </button>
      <button
        className="zd-button"
        type="button"
        disabled={create.isPending}
        onClick={() => setConfirmed(false)}
      >
        Back
      </button>
    </form>
  );
}
