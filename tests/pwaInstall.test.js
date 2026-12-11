import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  isStandaloneDisplayMode,
  detectMobileInstallPlatform
} from '../src/utils/pwaInstall.js';

describe('PWA Install & Manifest Configuration', () => {
  it('detects standalone display mode across standard and iOS Safari flags', () => {
    expect(isStandaloneDisplayMode(null)).toBe(false);
    expect(
      isStandaloneDisplayMode({
        matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }),
        navigator: {}
      })
    ).toBe(true);
    expect(
      isStandaloneDisplayMode({
        matchMedia: () => ({ matches: false }),
        navigator: { standalone: true }
      })
    ).toBe(true);
    expect(
      isStandaloneDisplayMode({
        matchMedia: () => ({ matches: false }),
        navigator: { standalone: false }
      })
    ).toBe(false);
  });

  it('detects iOS, iPadOS, Android, and desktop user agents accurately', () => {
    expect(detectMobileInstallPlatform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' })).toBe('ios');
    expect(detectMobileInstallPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 })).toBe('ios');
    expect(detectMobileInstallPlatform({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S918B)' })).toBe('android');
    expect(detectMobileInstallPlatform({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' })).toBe('desktop');
  });

  it('ships valid PWA manifest, PNG icons (192, 512, maskable, apple-touch), and safe service worker', () => {
    const manifestPath = path.resolve('public/manifest.webmanifest');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.lang).toBe('ar');
    expect(manifest.dir).toBe('rtl');
    expect(Array.isArray(manifest.icons)).toBe(true);

    for (const icon of manifest.icons) {
      const iconFile = path.resolve('public', icon.src.replace(/^\//, ''));
      expect(fs.existsSync(iconFile)).toBe(true);
    }

    expect(fs.existsSync(path.resolve('public/icons/apple-touch-icon.png'))).toBe(true);

    const swContent = fs.readFileSync(path.resolve('public/sw.js'), 'utf8');
    expect(swContent).toContain("url.origin !== self.location.origin");
    expect(swContent).toContain("url.pathname.startsWith('/__/')");
    expect(swContent).toContain("request.mode === 'navigate'");
  });
});
