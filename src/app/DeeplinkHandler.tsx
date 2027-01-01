import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, toClientTrack } from "@/shared/api";
import { playerEngine } from "@/features/player";
import { useAuthStore } from "@/features/auth";
import {
  onOpenProfileRequest,
  requestOpenOwnProfile,
} from "@/shared/utils/openProfile";
import { onOpenSharedRequest } from "@/shared/utils/openShared";

interface DeeplinkTarget {
  type: "artist" | "album" | "playlist" | "track" | "profile";
  id: string;
}

function encodedPath(path: string, id: string): string {
  return `${path}${encodeURIComponent(id)}`;
}

// opens shared entities arriving via air:// deeplinks (main pre-validates)
export default function DeeplinkHandler() {
  const navigate = useNavigate();
  const location = useLocation();
  // a shared profile opens as a modal over whatever page is showing, so it is not a route
  const [profileUsername, setProfileUsername] = useState<string | null>(null);
  const [hasOpenedProfile, setHasOpenedProfile] = useState(false);
  if (profileUsername && !hasOpenedProfile) setHasOpenedProfile(true);

  useEffect(() => {
    setProfileUsername(null);
  }, [location.key]);

  const openProfile = useCallback((username: string) => {
    const mine = useAuthStore.getState().user?.username;
    if (mine && mine.toLowerCase() === username.toLowerCase()) {
      setProfileUsername(null);
      requestOpenOwnProfile();
      return;
    }
    setProfileUsername(username);
  }, []);

  useEffect(() => {
    const open = (target: DeeplinkTarget) => {
      void (async () => {
        try {
          if (target.type !== "profile") setProfileUsername(null);
          switch (target.type) {
            case "artist":
              navigate(encodedPath("/artist?id=", target.id));
              break;
            case "album":
              navigate(encodedPath("/collection?type=album&id=", target.id));
              break;
            case "playlist":
              navigate(encodedPath("/collection?type=playlist&id=", target.id));
              break;
            case "track": {
              const track = toClientTrack(await api.getTrack(target.id));
              playerEngine.playTrack(
                track,
                [track],
                track.artists,
                track.coverUrl,
              );
              navigate("/player");
              break;
            }
            case "profile":
              break; // Phase 1: public profiles hidden (old backend)
          }
        } catch {
          return;
        }
      })();
    };
    const off = window.airElectron?.onDeeplink(open);
    const offShared = onOpenSharedRequest(open);
    void window.airElectron?.takeDeeplink().then((target) => {
      if (target) open(target);
    });
    return () => {
      off?.();
      offShared();
    };
  }, [navigate, openProfile]);

  useEffect(() => onOpenProfileRequest(openProfile), [openProfile]);

  return null;
}
