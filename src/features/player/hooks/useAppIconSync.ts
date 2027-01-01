import { useEffect } from "react";
import { useTheme } from "next-themes";
import logoUrl from "@/assets/logo.webp";

interface IconLayout {
  canvas: number;
  inset: number;
  radius: number;
  logo: { x: number; y: number; width: number; height: number };
  shadow: boolean;
}

// geometry presets: macOS gets the inset dock tile with a shadow, every other
// platform gets the full-bleed square
const MAC_DOCK_LAYOUT: IconLayout = {
  canvas: 1024,
  inset: 100,
  radius: 185,
  logo: { x: 280.25, y: 331.75, width: 463.5, height: 360.5 },
  shadow: true,
};

const FULL_BLEED_LAYOUT: IconLayout = {
  canvas: 512,
  inset: 0,
  radius: 112,
  logo: { x: 112, y: 144, width: 288, height: 224 },
  shadow: false,
};

const ICON_PALETTES = {
  light: {
    background: "#f5f5f7",
    border: "rgba(0, 0, 0, 0.08)",
  },
  dark: {
    background: "#0d0d10",
    border: "rgba(255, 255, 255, 0.08)",
  },
};

const LOGO_LOAD_ERROR = "Failed to load logo for icon";
const CORS_MODE = "anonymous";
const CANVAS_2D = "2d";
const EMPTY_DATA_URL = "";
const SHADOW_COLOR = "rgba(0, 0, 0, 0.3)";
const SHADOW_BLUR = 24;
const SHADOW_OFFSET_Y = 10;
const BORDER_WIDTH = 2;
const TRANSPARENT = "transparent";
const LOGO_INVERT_FILTER = "invert(1)";
const PNG_MIME = "image/png";
const LIGHT_THEME = "light";
const DARWIN_PLATFORM = "darwin";
const FAVICON_SELECTOR = "link[rel~='icon']";
const FAVICON_REL = "icon";

function loadLogo(): Promise<HTMLImageElement> {
  const logoImage = new Image();
  logoImage.crossOrigin = CORS_MODE;
  return new Promise((resolve, reject) => {
    logoImage.onload = () => resolve(logoImage);
    logoImage.onerror = () => reject(new Error(LOGO_LOAD_ERROR));
    logoImage.src = logoUrl;
  });
}

function ensureFaviconLink(): HTMLLinkElement {
  let link = document.querySelector<HTMLLinkElement>(FAVICON_SELECTOR);
  if (!link) {
    link = document.createElement("link");
    link.rel = FAVICON_REL;
    document.head.appendChild(link);
  }
  return link;
}

function paintIconPlate(
  context: CanvasRenderingContext2D,
  layout: IconLayout,
  lightVariant: boolean,
) {
  const side = layout.canvas - layout.inset * 2;
  context.beginPath();
  if (typeof context.roundRect === "function") {
    context.roundRect(layout.inset, layout.inset, side, side, layout.radius);
  } else {
    context.rect(layout.inset, layout.inset, side, side);
  }
  if (layout.shadow) {
    context.shadowColor = SHADOW_COLOR;
    context.shadowBlur = SHADOW_BLUR;
    context.shadowOffsetY = SHADOW_OFFSET_Y;
  }
  const palette = lightVariant ? ICON_PALETTES.light : ICON_PALETTES.dark;
  context.fillStyle = palette.background;
  context.fill();
  context.shadowColor = TRANSPARENT;

  context.lineWidth = BORDER_WIDTH;
  context.strokeStyle = palette.border;
  context.stroke();
}

async function renderIconDataUrl(
  lightVariant: boolean,
  layout: IconLayout,
): Promise<string> {
  const iconCanvas = document.createElement("canvas");
  iconCanvas.width = layout.canvas;
  iconCanvas.height = layout.canvas;
  const context = iconCanvas.getContext(CANVAS_2D);
  if (!context) return EMPTY_DATA_URL;

  paintIconPlate(context, layout, lightVariant);

  const logoImage = await loadLogo();
  if (lightVariant) {
    context.filter = LOGO_INVERT_FILTER;
  }
  const {
    x: logoX,
    y: logoY,
    width: logoWidth,
    height: logoHeight,
  } = layout.logo;
  context.drawImage(logoImage, logoX, logoY, logoWidth, logoHeight);
  return iconCanvas.toDataURL(PNG_MIME);
}

export function useAppIconSync() {
  const { theme, resolvedTheme } = useTheme();

  useEffect(() => {
    const lightVariant = (resolvedTheme || theme) === LIGHT_THEME;
    let isActive = true;

    const iconLayout =
      window.airElectron?.platform === DARWIN_PLATFORM
        ? MAC_DOCK_LAYOUT
        : FULL_BLEED_LAYOUT;

    const applyIcon = async () => {
      const dataUrl = await renderIconDataUrl(lightVariant, iconLayout);
      if (!isActive || !dataUrl) return;

      if (window.airElectron?.setAppIcon) {
        window.airElectron.setAppIcon(dataUrl, {
          isDefault: true,
        });
      }

      ensureFaviconLink().href = dataUrl;
    };

    void applyIcon();

    return () => {
      isActive = false;
    };
  }, [theme, resolvedTheme]);
}
