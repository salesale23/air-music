import { useEffect, useState } from "react";
import {
  fetchYoutubeAccounts,
  getYoutubeSessionKey,
  onYoutubeAuthChanged,
  selectedYoutubeAccount,
  type YoutubeAccount,
} from "@/shared/youtube";

export interface YoutubeAccountState {
  signedIn: boolean;
  account: YoutubeAccount | null;
  accounts: YoutubeAccount[];
  loading: boolean;
}

interface AccountSnapshot {
  session: string;
  accounts: YoutubeAccount[];
}

const NO_ACCOUNTS: YoutubeAccount[] = [];

export function useYoutubeAccount(): YoutubeAccountState {
  const [sessionKey, setSessionKey] = useState(getYoutubeSessionKey);
  const [snapshot, setSnapshot] = useState<AccountSnapshot | null>(null);

  useEffect(
    () => onYoutubeAuthChanged(() => setSessionKey(getYoutubeSessionKey())),
    [],
  );

  useEffect(() => {
    if (!sessionKey) return;
    const request = new AbortController();
    const store = (accounts: YoutubeAccount[]) => {
      if (!request.signal.aborted)
        setSnapshot({ session: sessionKey, accounts });
    };
    fetchYoutubeAccounts(request.signal).then(store, () => store([]));
    return () => request.abort();
  }, [sessionKey]);

  // a snapshot only counts for the session it was fetched for
  const fresh =
    sessionKey && snapshot?.session === sessionKey ? snapshot : null;
  const accounts = fresh ? fresh.accounts : NO_ACCOUNTS;
  return {
    signedIn: sessionKey !== null,
    account: selectedYoutubeAccount(accounts),
    accounts,
    loading: sessionKey !== null && fresh === null,
  };
}
