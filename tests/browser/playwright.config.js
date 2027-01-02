const { defineConfig, devices } = require('@playwright/test');
const only = (browserName, more) => ({ use: { browserName, viewport: { width: 1280, height: 760 } }, ...more });
module.exports = defineConfig({
  testDir: '.', timeout: 60000, expect: { timeout: 15000 }, workers: 2, retries: 0, forbidOnly: true, reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:8417', trace: 'retain-on-failure' },
  webServer: [
    { command: 'python3 -m http.server 8417 --bind 127.0.0.1', cwd: '../..', url: 'http://127.0.0.1:8417/index.html', stderr: 'ignore' },
    // The real relay code, in Cloudflare's own local runtime. Nothing is deployed and no account is used.
    ...(process.env.WITH_RELAY ? [{ command: 'npx wrangler dev --port 8787 --ip 127.0.0.1 --var ALLOWED_ORIGINS:http://127.0.0.1:8417 --var JOINS_PER_MINUTE:100000', cwd: '../../relay', url: 'http://127.0.0.1:8787/health', timeout: 60000 }] : []),
  ],
  projects: [
    { name: 'chromium', testMatch: /(page|saving|github|features)\.spec\.js/, ...only('chromium') },
    { name: 'firefox', testMatch: /(page|saving|github|features)\.spec\.js/, ...only('firefox') },
    { name: 'webkit', testMatch: /(page|saving|github|features)\.spec\.js/, ...only('webkit') },
    { name: 'live', testMatch: /live\.spec\.js/, ...only('chromium') },
  ],
});
