import { describe, it, before, after, afterEach } from 'node:test';
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import * as PB from '@puppeteer/browsers';
import * as chromiumResolver from '../../src/chromium-resolver';

describe('chromium-resolver', function () {
  let tmpDir: string;
  let existingExecutablePath: string;
  let missingExecutablePath: string;

  before(function () {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-pdf-chromium-resolver-'));
    existingExecutablePath = path.join(tmpDir, 'chromium');
    fs.writeFileSync(existingExecutablePath, '#!/bin/sh\nexit 0\n', 'utf-8');
    missingExecutablePath = path.join(tmpDir, 'missing-chromium');
  });

  after(function () {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe('findChromiumFromUserSetting', function () {
    it('should return the path when it exists', function () {
      assert.strictEqual(chromiumResolver.findChromiumFromUserSetting(existingExecutablePath), existingExecutablePath);
    });

    it('should return null when path does not exist', function () {
      assert.strictEqual(chromiumResolver.findChromiumFromUserSetting(missingExecutablePath), null);
    });

    it('should return null for empty string', function () {
      assert.strictEqual(chromiumResolver.findChromiumFromUserSetting(''), null);
    });
  });

  describe('findChromiumFromSystem', function () {
    it('should return a string or null', function () {
      const result = chromiumResolver.findChromiumFromSystem();
      assert.ok(typeof result === 'string' || result === null);
    });
  });

  describe('getExpectedBuildId', function () {
    it('should return a non-empty build id string', function () {
      const buildId = chromiumResolver.getExpectedBuildId();
      assert.strictEqual(typeof buildId, 'string');
      assert.match(buildId, /^\d+\.\d+\.\d+\.\d+$/);
    });
  });

  describe('cleanupOldChromium', function () {
    it('should not reject when the cache directory does not exist', async function () {
      await chromiumResolver.cleanupOldChromium('/nonexistent/cache/dir', 'keep-this-id');
    });

    it('should uninstall only old Chromium entries', async function () {
      const uninstallCalls: unknown[] = [];

      chromiumResolver.setBrowsersForTesting({
        getInstalledBrowsers: async function () {
          return [
            { browser: PB.Browser.CHROME, buildId: 'keep-this-id', platform: PB.BrowserPlatform.LINUX },
            { browser: PB.Browser.CHROME, buildId: 'old-chrome-id', platform: PB.BrowserPlatform.LINUX },
            { browser: PB.Browser.FIREFOX, buildId: 'old-firefox-id', platform: PB.BrowserPlatform.LINUX }
          ] as unknown as Awaited<ReturnType<typeof PB.getInstalledBrowsers>>;
        },
        uninstall: async function (options: unknown) {
          uninstallCalls.push(options);
        }
      });

      try {
        await chromiumResolver.cleanupOldChromium('/tmp/chromium-cache', 'keep-this-id');
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }

      assert.deepStrictEqual(uninstallCalls, [
        {
          browser: PB.Browser.CHROME,
          buildId: 'old-chrome-id',
          cacheDir: '/tmp/chromium-cache',
          platform: 'linux'
        }
      ]);
    });
  });

  describe('findLatestCachedChromium', function () {
    it('should return the executable path of the highest-version Chrome build', async function () {
      chromiumResolver.setBrowsersForTesting({
        getInstalledBrowsers: async function () {
          return [
            { browser: PB.Browser.CHROME, buildId: '130.0.6723.91', platform: 'linux', executablePath: '/cache/chrome/130' },
            { browser: PB.Browser.CHROME, buildId: '131.0.6778.85', platform: 'linux', executablePath: '/cache/chrome/131' },
            { browser: PB.Browser.FIREFOX, buildId: '999.0.0.0', platform: 'linux', executablePath: '/cache/firefox/999' }
          ] as unknown as Awaited<ReturnType<typeof PB.getInstalledBrowsers>>;
        }
      });

      try {
        const result = await chromiumResolver.findLatestCachedChromium('/cache');
        assert.strictEqual(result, '/cache/chrome/131');
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }
    });

    it('should return null when no Chrome builds exist', async function () {
      chromiumResolver.setBrowsersForTesting({
        getInstalledBrowsers: async function () {
          return [
            { browser: PB.Browser.FIREFOX, buildId: '1.0.0.0', platform: 'linux', executablePath: '/cache/firefox' }
          ] as unknown as Awaited<ReturnType<typeof PB.getInstalledBrowsers>>;
        }
      });

      try {
        const result = await chromiumResolver.findLatestCachedChromium('/cache');
        assert.strictEqual(result, null);
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }
    });

    it('should return null when getInstalledBrowsers throws (missing cache dir)', async function () {
      chromiumResolver.setBrowsersForTesting({
        getInstalledBrowsers: async function () {
          throw new Error('ENOENT');
        }
      });

      try {
        const result = await chromiumResolver.findLatestCachedChromium('/nonexistent');
        assert.strictEqual(result, null);
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }
    });
  });

  describe('hasAnyCachedChromiumSync', function () {
    let cacheTmp: string;

    before(function () {
      cacheTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-pdf-has-cached-'));
    });

    after(function () {
      fs.rmSync(cacheTmp, { recursive: true, force: true });
    });

    it('should return false when cache dir does not exist', function () {
      const missingCache = path.join(cacheTmp, 'does-not-exist');
      assert.strictEqual(chromiumResolver.hasAnyCachedChromiumSync(missingCache), false);
    });

    it('should return false when <cacheDir>/chrome exists but is empty', function () {
      const cacheDir = path.join(cacheTmp, 'empty-chrome');
      fs.mkdirSync(path.join(cacheDir, 'chrome'), { recursive: true });
      assert.strictEqual(chromiumResolver.hasAnyCachedChromiumSync(cacheDir), false);
    });

    it('should return false when <cacheDir>/chrome contains only a dotfile', function () {
      const cacheDir = path.join(cacheTmp, 'dotfile-chrome');
      fs.mkdirSync(path.join(cacheDir, 'chrome'), { recursive: true });
      fs.writeFileSync(path.join(cacheDir, 'chrome', '.DS_Store'), '');
      assert.strictEqual(chromiumResolver.hasAnyCachedChromiumSync(cacheDir), false);
    });

    it('should return true when <cacheDir>/chrome contains a real subdirectory', function () {
      const cacheDir = path.join(cacheTmp, 'real-chrome');
      fs.mkdirSync(path.join(cacheDir, 'chrome', 'linux-130.0.6723.116'), { recursive: true });
      assert.strictEqual(chromiumResolver.hasAnyCachedChromiumSync(cacheDir), true);
    });
  });

  describe('fetchLatestStableBuildId', function () {
    afterEach(function () {
      chromiumResolver.resetLatestBuildIdCache();
    });

    it('should return the version from channels.Stable.version', async function () {
      let calls = 0;
      chromiumResolver.setJsonFetcherForTesting(async function () {
        calls++;
        return { channels: { Stable: { version: '131.0.6778.85' } } };
      });

      const result = await chromiumResolver.fetchLatestStableBuildId();
      assert.strictEqual(result, '131.0.6778.85');
      assert.strictEqual(calls, 1);
    });

    it('should memoize successful results across calls in the same session', async function () {
      let calls = 0;
      chromiumResolver.setJsonFetcherForTesting(async function () {
        calls++;
        return { channels: { Stable: { version: '131.0.6778.85' } } };
      });

      const a = await chromiumResolver.fetchLatestStableBuildId();
      const b = await chromiumResolver.fetchLatestStableBuildId();
      assert.strictEqual(a, '131.0.6778.85');
      assert.strictEqual(b, '131.0.6778.85');
      assert.strictEqual(calls, 1);
    });

    it('should return null on network error and not retry within the same session', async function () {
      let calls = 0;
      chromiumResolver.setJsonFetcherForTesting(async function () {
        calls++;
        throw new Error('ECONNREFUSED');
      });

      const a = await chromiumResolver.fetchLatestStableBuildId();
      const b = await chromiumResolver.fetchLatestStableBuildId();
      assert.strictEqual(a, null);
      assert.strictEqual(b, null);
      assert.strictEqual(calls, 1);
    });

    it('should return null on schema mismatch', async function () {
      chromiumResolver.setJsonFetcherForTesting(async function () {
        return { unexpected: 'shape' };
      });
      assert.strictEqual(await chromiumResolver.fetchLatestStableBuildId(), null);
    });

    it('should return null on malformed version string', async function () {
      chromiumResolver.setJsonFetcherForTesting(async function () {
        return { channels: { Stable: { version: 'not-a-version' } } };
      });
      assert.strictEqual(await chromiumResolver.fetchLatestStableBuildId(), null);
    });

    it('should fetch again after resetLatestBuildIdCache()', async function () {
      let calls = 0;
      chromiumResolver.setJsonFetcherForTesting(async function () {
        calls++;
        return { channels: { Stable: { version: '131.0.6778.85' } } };
      });

      await chromiumResolver.fetchLatestStableBuildId();
      chromiumResolver.resetLatestBuildIdCache();
      // After reset, fetcher returns to default, so re-install our test fetcher
      chromiumResolver.setJsonFetcherForTesting(async function () {
        calls++;
        return { channels: { Stable: { version: '131.0.6778.85' } } };
      });
      await chromiumResolver.fetchLatestStableBuildId();
      assert.strictEqual(calls, 2);
    });
  });

  describe('ensureChromiumDownloaded', function () {
    it('should call PB.install with the given buildId', async function () {
      const installCalls: unknown[] = [];

      chromiumResolver.setBrowsersForTesting({
        computeExecutablePath: function () {
          // Return a path that does not exist so accessSync throws and we fall through to install
          return path.join(tmpDir, 'chrome-missing');
        },
        install: async function (opts: unknown) {
          installCalls.push(opts);
          return { executablePath: path.join(tmpDir, 'chrome-installed') } as unknown as Awaited<ReturnType<typeof PB.install>>;
        } as unknown as typeof PB.install,
        getInstalledBrowsers: async function () { return []; }
      });

      try {
        const result = await chromiumResolver.ensureChromiumDownloaded(tmpDir, '131.0.6778.85');
        assert.strictEqual(result, path.join(tmpDir, 'chrome-installed'));
        assert.strictEqual(installCalls.length, 1);
        assert.strictEqual((installCalls[0] as { buildId: string }).buildId, '131.0.6778.85');
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }
    });
  });

  describe('resolveChromiumPath', function () {
    let originalPlatform: PropertyDescriptor | undefined;

    before(function () {
      // Force getEdgeAndChromiumCandidates() to return [] so the system-detection
      // fallback never accidentally hits a real binary on the dev machine.
      originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
      Object.defineProperty(process, 'platform', { configurable: true, value: 'aix' });
    });

    after(function () {
      if (originalPlatform) {
        Object.defineProperty(process, 'platform', originalPlatform);
      }
    });

    afterEach(function () {
      chromiumResolver.resetLatestBuildIdCache();
    });

    it('should return user setting path immediately when valid', async function () {
      let installCalled = false;
      chromiumResolver.setBrowsersForTesting({
        install: async function () {
          installCalled = true;
          return { executablePath: 'x' } as unknown as Awaited<ReturnType<typeof PB.install>>;
        } as unknown as typeof PB.install
      });

      try {
        const result = await chromiumResolver.resolveChromiumPath(existingExecutablePath, '/cache', { autoDownload: true });
        assert.ok(result.ok);
        if (result.ok) {
          assert.strictEqual(result.path, existingExecutablePath);
          assert.strictEqual(result.source, 'user-setting');
        }
        assert.strictEqual(installCalled, false);
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }
    });

    it('should download latest build id when autoDownload=true and cache misses', async function () {
      const installCalls: unknown[] = [];
      chromiumResolver.setBrowsersForTesting({
        computeSystemExecutablePath: function () { throw new Error('not found'); },
        computeExecutablePath: function () { return '/cache/chrome/missing'; },
        getInstalledBrowsers: async function () { return []; },
        install: async function (opts: unknown) {
          installCalls.push(opts);
          return { executablePath: '/cache/chrome/installed-latest' } as unknown as Awaited<ReturnType<typeof PB.install>>;
        } as unknown as typeof PB.install
      });
      chromiumResolver.setJsonFetcherForTesting(async function () {
        return { channels: { Stable: { version: '131.0.6778.85' } } };
      });

      try {
        const result = await chromiumResolver.resolveChromiumPath('', tmpDir, { autoDownload: true });
        assert.ok(result.ok);
        if (result.ok) {
          assert.strictEqual(result.path, '/cache/chrome/installed-latest');
          assert.strictEqual(result.source, 'latest');
        }
        assert.strictEqual(installCalls.length, 1);
        assert.strictEqual((installCalls[0] as { buildId: string }).buildId, '131.0.6778.85');
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }
    });

    it('should return cached path when autoDownload=true and JSON fetch fails but cache has builds', async function () {
      let installCalled = false;

      chromiumResolver.setBrowsersForTesting({
        computeSystemExecutablePath: function () { throw new Error('not found'); },
        getInstalledBrowsers: async function () {
          return [
            { browser: PB.Browser.CHROME, buildId: '130.0.6723.91', platform: 'linux', executablePath: '/cache/chrome/130' }
          ] as unknown as Awaited<ReturnType<typeof PB.getInstalledBrowsers>>;
        },
        install: async function () {
          installCalled = true;
          return { executablePath: 'x' } as unknown as Awaited<ReturnType<typeof PB.install>>;
        } as unknown as typeof PB.install
      });
      chromiumResolver.setJsonFetcherForTesting(async function () {
        throw new Error('ECONNREFUSED');
      });

      try {
        const result = await chromiumResolver.resolveChromiumPath('', '/cache', { autoDownload: true });
        assert.ok(result.ok);
        if (result.ok) {
          assert.strictEqual(result.path, '/cache/chrome/130');
          assert.strictEqual(result.source, 'cached');
        }
        assert.strictEqual(installCalled, false);
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }
    });

    it('should fall back to bundled puppeteer-core build when JSON fetch fails and cache is empty', async function () {
      const installCalls: unknown[] = [];

      chromiumResolver.setBrowsersForTesting({
        computeSystemExecutablePath: function () { throw new Error('not found'); },
        getInstalledBrowsers: async function () { return []; },
        computeExecutablePath: function () { return '/cache/chrome/missing'; },
        install: async function (opts: unknown) {
          installCalls.push(opts);
          return { executablePath: '/cache/chrome/bundled' } as unknown as Awaited<ReturnType<typeof PB.install>>;
        } as unknown as typeof PB.install
      });
      chromiumResolver.setJsonFetcherForTesting(async function () {
        throw new Error('ECONNREFUSED');
      });

      try {
        const result = await chromiumResolver.resolveChromiumPath('', tmpDir, { autoDownload: true });
        assert.ok(result.ok);
        if (result.ok) {
          assert.strictEqual(result.path, '/cache/chrome/bundled');
          assert.strictEqual(result.source, 'bundled-fallback');
        }
        assert.strictEqual(installCalls.length, 1);
        assert.strictEqual((installCalls[0] as { buildId: string }).buildId, chromiumResolver.getExpectedBuildId());
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }
    });

    it('should return cached path when autoDownload=false and cache has builds', async function () {
      let installCalled = false;
      let fetchCalled = false;

      chromiumResolver.setBrowsersForTesting({
        computeSystemExecutablePath: function () { throw new Error('not found'); },
        getInstalledBrowsers: async function () {
          return [
            { browser: PB.Browser.CHROME, buildId: '130.0.6723.91', platform: 'linux', executablePath: '/cache/chrome/130' }
          ] as unknown as Awaited<ReturnType<typeof PB.getInstalledBrowsers>>;
        },
        install: async function () {
          installCalled = true;
          return { executablePath: 'x' } as unknown as Awaited<ReturnType<typeof PB.install>>;
        } as unknown as typeof PB.install
      });
      chromiumResolver.setJsonFetcherForTesting(async function () {
        fetchCalled = true;
        return { channels: { Stable: { version: '131.0.6778.85' } } };
      });

      try {
        const result = await chromiumResolver.resolveChromiumPath('', '/cache', { autoDownload: false });
        assert.ok(result.ok);
        if (result.ok) {
          assert.strictEqual(result.path, '/cache/chrome/130');
          assert.strictEqual(result.source, 'cached');
        }
        assert.strictEqual(installCalled, false);
        assert.strictEqual(fetchCalled, false);
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }
    });

    it('should return null when autoDownload=false and nothing is available', async function () {
      let installCalled = false;

      chromiumResolver.setBrowsersForTesting({
        computeSystemExecutablePath: function () { throw new Error('not found'); },
        getInstalledBrowsers: async function () { return []; },
        install: async function () {
          installCalled = true;
          return { executablePath: 'x' } as unknown as Awaited<ReturnType<typeof PB.install>>;
        } as unknown as typeof PB.install
      });

      try {
        const result = await chromiumResolver.resolveChromiumPath('', '/cache', { autoDownload: false });
        assert.ok(!result.ok);
        if (!result.ok) {
          assert.strictEqual(result.reason, 'autodownload-disabled');
        }
        assert.strictEqual(installCalled, false);
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }
    });

    it('should return reason "network" when the latest download fails with a network error', async function () {
      chromiumResolver.setBrowsersForTesting({
        computeSystemExecutablePath: function () { throw new Error('not found'); },
        computeExecutablePath: function () { return '/cache/chrome/missing'; },
        getInstalledBrowsers: async function () { return []; },
        install: async function () { throw new Error('connect ETIMEDOUT 1.2.3.4:443'); }
      });
      chromiumResolver.setJsonFetcherForTesting(async function () {
        return { channels: { Stable: { version: '131.0.6778.85' } } };
      });

      try {
        const result = await chromiumResolver.resolveChromiumPath('', tmpDir, { autoDownload: true });
        assert.ok(!result.ok);
        if (!result.ok) {
          assert.strictEqual(result.reason, 'network');
        }
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }
    });

    it('should return reason "download-failed" for a non-network download error', async function () {
      chromiumResolver.setBrowsersForTesting({
        computeSystemExecutablePath: function () { throw new Error('not found'); },
        computeExecutablePath: function () { return '/cache/chrome/missing'; },
        getInstalledBrowsers: async function () { return []; },
        install: async function () { throw new Error('unexpected install failure'); }
      });
      chromiumResolver.setJsonFetcherForTesting(async function () {
        return { channels: { Stable: { version: '131.0.6778.85' } } };
      });

      try {
        const result = await chromiumResolver.resolveChromiumPath('', tmpDir, { autoDownload: true });
        assert.ok(!result.ok);
        if (!result.ok) {
          assert.strictEqual(result.reason, 'download-failed');
        }
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }
    });

    it('should propagate a JSON-fetch network failure to reason "network" even if the bundled download fails non-network', async function () {
      chromiumResolver.setBrowsersForTesting({
        computeSystemExecutablePath: function () { throw new Error('not found'); },
        computeExecutablePath: function () { return '/cache/chrome/missing'; },
        getInstalledBrowsers: async function () { return []; },
        install: async function () { throw new Error('unexpected install failure'); }
      });
      // JSON fetch fails with a network error -> latestBuildId null -> bundled fallback path.
      chromiumResolver.setJsonFetcherForTesting(async function () {
        throw new Error('ECONNREFUSED');
      });

      try {
        const result = await chromiumResolver.resolveChromiumPath('', tmpDir, { autoDownload: true });
        assert.ok(!result.ok);
        if (!result.ok) {
          assert.strictEqual(result.reason, 'network');
        }
      } finally {
        chromiumResolver.setBrowsersForTesting(null);
      }
    });
  });

  describe('isNetworkError', function () {
    it('returns true for network error codes', function () {
      for (const code of ['ETIMEDOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNRESET']) {
        const e = new Error('x');
        (e as NodeJS.ErrnoException).code = code;
        assert.strictEqual(chromiumResolver.isNetworkError(e), true);
      }
    });
    it('returns true via message token', function () {
      assert.strictEqual(chromiumResolver.isNetworkError(new Error('connect ETIMEDOUT 1.2.3.4:443')), true);
      assert.strictEqual(chromiumResolver.isNetworkError(new Error('getaddrinfo ENOTFOUND example.com')), true);
    });
    it('returns false for non-network errors', function () {
      const e = new Error('disk full');
      (e as NodeJS.ErrnoException).code = 'ENOSPC';
      assert.strictEqual(chromiumResolver.isNetworkError(e), false);
      assert.strictEqual(chromiumResolver.isNetworkError(new Error('totally unrelated')), false);
    });
    it('returns false for non-Error values', function () {
      assert.strictEqual(chromiumResolver.isNetworkError(null), false);
      assert.strictEqual(chromiumResolver.isNetworkError('a string'), false);
    });
  });
});
