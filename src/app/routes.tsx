import { Activity, useContext, useRef, type ReactElement } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import HomePage from "@/features/home/ui/HomePage";
import LibraryPage from "@/features/library/ui/LibraryPage";
import PlaylistPage from "@/features/library/ui/PlaylistPage";
import {
  CachedTracksPage,
  LocalTracksPage,
  SavedLikesPage,
} from "@/features/library";
import ArtistPage from "@/features/artist/ui/ArtistPage";
import CollectionPage from "@/features/collection/ui/CollectionPage";
import LoginPage from "@/features/auth/ui/LoginPage";
import PlayerPage from "@/features/player/ui/FullscreenPlayer";
import HelpPage from "@/features/help/ui/HelpPage";
import StatsPage from "@/features/stats/ui/StatsPage";
import { FullscreenRouteContext } from "@/features/navigation/fullscreenRouteContext";
import KeepAlivePage from "./KeepAlivePage";

const KEPT_PAGES: ReadonlyArray<{
  path: string;
  render: () => ReactElement;
}> = [
  { path: "/", render: () => <HomePage /> },
  { path: "/library", render: () => <LibraryPage /> },
];

const PLAYER_PATH = "/player";

const SHELL_ROUTES: ReadonlyArray<{ path: string; element: ReactElement }> = [
  { path: "/library/playlist", element: <PlaylistPage /> },
  { path: "/library/local", element: <LocalTracksPage /> },
  { path: "/library/cached", element: <CachedTracksPage /> },
  { path: "/library/saved", element: <SavedLikesPage /> },
  { path: "/artist", element: <ArtistPage /> },
  { path: "/collection", element: <CollectionPage /> },
  { path: "/settings", element: <Navigate to="/" replace /> },
  { path: "/stats", element: <StatsPage /> },
  { path: "/help", element: <HelpPage /> },
  { path: "/help/:doc", element: <HelpPage /> },
  { path: PLAYER_PATH, element: null as unknown as ReactElement },
  { path: "*", element: <Navigate to="/" replace /> },
];

export function AppRoutes() {
  const location = useLocation();
  const inFullscreenOverlay = useContext(FullscreenRouteContext);
  const shellLocationRef = useRef(location);
  if (location.pathname !== PLAYER_PATH) shellLocationRef.current = location;

  if (inFullscreenOverlay) return <PlayerPage />;
  if (location.pathname === "/login") return <LoginPage />;

  const shellLocation = shellLocationRef.current;
  const { pathname, search } = shellLocation;
  const isKept = KEPT_PAGES.some((page) => page.path === pathname);

  return (
    <>
      {KEPT_PAGES.map(({ path, render }) => (
        <Activity key={path} mode={pathname === path ? "visible" : "hidden"}>
          <KeepAlivePage active={pathname === path}>{render()}</KeepAlivePage>
        </Activity>
      ))}
      {!isKept && (
        <div key={`${pathname}?${search}`} className="page-transition">
          <Routes location={shellLocation}>
            {SHELL_ROUTES.map((route) => (
              <Route key={route.path} path={route.path} element={route.element} />
            ))}
          </Routes>
        </div>
      )}
    </>
  );
}
