// SPDX-License-Identifier: GPL-3.0-or-later
// Starts the INSTALLED Chrome or Firefox, headless and without sound.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { Builder, type WebDriver } from 'selenium-webdriver';
import openContext from 'selenium-webdriver/bidi/browsingContext.js';
import openScripts from 'selenium-webdriver/bidi/scriptManager.js';
import openLog from 'selenium-webdriver/bidi/logInspector.js';
import chrome from 'selenium-webdriver/chrome.js';
import firefox from 'selenium-webdriver/firefox.js';

export type BrowserName = 'chrome' | 'firefox';

export interface Browser {
  name: BrowserName;
  driver: WebDriver;
  /** Errors from the console and uncaught exceptions. */
  errors: string[];
  /** Runs this function in each new page before its own scripts. Returns the way to stop that. */
  beforePage(script: string): Promise<() => Promise<void>>;
  /** Sets the inner size of the page, also below the smallest window size. */
  resize(width: number, height: number): Promise<void>;
  close(): Promise<void>;
}

export function wantedBrowser(): BrowserName {
  const name = process.env['E2E_BROWSER'] ?? 'chrome';
  if (name !== 'chrome' && name !== 'firefox') throw new Error(`Unknown E2E_BROWSER: ${name}`);
  return name;
}

function firstFile(what: string, paths: (string | undefined)[]): string {
  const found = paths.find((path) => path !== undefined && existsSync(path));
  if (found === undefined)
    throw new Error(`${what} is not installed. Looked at: ${paths.join(', ')}`);
  return found;
}

function versionOf(program: string): string {
  const text = execFileSync(program, ['--version'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return /\d+(\.\d+)+/.exec(text)?.[0] ?? 'unknown';
}

/** proxy: host:port of a proxy, or null for direct access to the internet. */
export async function startBrowser(name: BrowserName, proxy: string | null): Promise<Browser> {
  const env = process.env;
  const program =
    name === 'chrome'
      ? firstFile('Chrome', [env['E2E_CHROME'], '/usr/bin/google-chrome-stable'])
      : firstFile('Firefox', [env['E2E_FIREFOX'], '/usr/bin/firefox']);
  const driverProgram =
    name === 'chrome'
      ? firstFile('chromedriver', [env['E2E_CHROMEDRIVER'], '/usr/bin/chromedriver'])
      : (['/usr/bin/geckodriver'].find((path) => existsSync(path)) ??
        execFileSync('scripts/install-tool.sh', ['geckodriver'], { encoding: 'utf8' })
          .trim()
          .split('\n')
          .at(-1) ??
        '');
  const version = versionOf(program);
  const driverVersion = versionOf(driverProgram);
  console.log(`${name}: ${program} ${version}, driver ${driverProgram} ${driverVersion}`);
  const major = (text: string): string => text.split('.')[0] ?? '';
  if (name === 'chrome' && major(version) !== major(driverVersion)) {
    throw new Error(`chromedriver ${driverVersion} does not fit Chrome ${version}`);
  }

  const driver = await (name === 'chrome'
    ? startChrome(program, driverProgram, proxy)
    : startFirefox(program, driverProgram, proxy));
  try {
    await driver.manage().setTimeouts({ pageLoad: 30_000, script: 30_000 });
    const context = await openContext(driver, {
      browsingContextId: await driver.getWindowHandle(),
    });
    const errors: string[] = [];
    const log = await openLog(driver);
    await log.onLog((entry) => {
      if (entry.level === 'error') errors.push(entry.text);
    });
    return {
      name,
      driver,
      errors,
      beforePage: async (script) => {
        const scripts = await openScripts(
          await driver.getWindowHandle(),
          driver as unknown as Parameters<typeof openScripts>[1],
        );
        // The published types want a function, but the command sends a text.
        const id = await scripts.addPreloadScript(script as unknown as () => void);
        return async () => {
          await scripts.removePreloadScript(id);
        };
      },
      resize: (width, height) => context.setViewport(width, height),
      close: () => driver.quit(),
    };
  } catch (error) {
    await driver.quit();
    throw error;
  }
}

function startChrome(program: string, service: string, proxy: string | null): Promise<WebDriver> {
  const options = new chrome.Options();
  options.setChromeBinaryPath(program);
  options.addArguments('--headless=new', '--mute-audio', '--no-first-run', '--lang=de-DE');
  // Without this the page could offer the language of the machine.
  options.setUserPreferences({ 'intl.accept_languages': 'de-DE,de' });
  if (proxy !== null) options.addArguments(`--proxy-server=http://${proxy}`);
  // Pictures of the map may load slowly. The tests wait for what they need.
  options.setPageLoadStrategy('eager');
  options.enableBidi();
  return Promise.resolve(
    new Builder()
      .forBrowser('chrome')
      .setChromeOptions(options)
      .setChromeService(new chrome.ServiceBuilder(service))
      .build(),
  );
}

function startFirefox(program: string, service: string, proxy: string | null): Promise<WebDriver> {
  const options = new firefox.Options();
  options.setBinary(program);
  options.addArguments('-headless');
  options.setPreference('media.volume_scale', '0.0');
  options.setPreference('intl.accept_languages', 'de-DE, de');
  if (proxy !== null) {
    const [host = '', port = ''] = proxy.split(':');
    options.setPreference('network.proxy.type', 1);
    for (const kind of ['http', 'ssl']) {
      options.setPreference(`network.proxy.${kind}`, host);
      options.setPreference(`network.proxy.${kind}_port`, Number(port));
    }
  }
  // Pictures of the map may load slowly. The tests wait for what they need.
  options.setPageLoadStrategy('eager');
  options.enableBidi();
  return Promise.resolve(
    new Builder()
      .forBrowser('firefox')
      .setFirefoxOptions(options)
      .setFirefoxService(new firefox.ServiceBuilder(service))
      .build(),
  );
}
