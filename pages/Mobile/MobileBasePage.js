import { execSync, spawn } from 'child_process';
import { remote } from 'webdriverio';

// Base class for mobile automation using Appium and WebDriverIO
export class MobileBasePage {
  constructor() {
    this.driver = null;
    this.capsOverride = {};
    this.autoDismissPopups = true;
  }

  // Method to execute adb commands and return the output as a string
  adb(cmd) {
    return execSync(`adb ${cmd}`, { encoding: 'utf8' });
  }

  // Method to extract keywords from a given label or description, ignoring common stop words and focusing on meaningful terms
  extractTarget(label) {
    const quoted = label.match(/"([^"]+)"/);
    if (quoted) return quoted[1].trim();
    const stopWords = new Set([
      'the', 'a', 'an', 'on', 'in', 'at', 'to', 'for', 'of', 'with', 'from', 'near',
      'button', 'btn', 'field', 'input', 'box', 'text', 'tab', 'icon', 'option', 'link',
      'card', 'tile', 'radio', 'checkbox', 'dropdown', 'menu', 'item', 'section', 'panel',
      'area', 'banner', 'switch', 'language', 'screen', 'page', 'header', 'footer',
      'bottom', 'top', 'left', 'right', 'center', 'middle', 'popup', 'dialog', 'modal'
    ]);
    const words = label.replace(/[^\w\s+-]/g, ' ').split(/\s+/).filter((w) => w && !stopWords.has(w.toLowerCase()));
    return words.length > 0 ? words.join(' ') : label.trim();
  }

  // method to build a selector based on the target text, considering various attributes like text, content-desc, and hint for Android elements
  buildSelector(target) {
    if (target.startsWith('//') || target.startsWith('~') || target.startsWith('android=')) return target;
    const clean = this.extractTarget(target).toLowerCase();
    return `//*[contains(translate(@text,"ABCDEFGHIJKLMNOPQRSTUVWXYZ","abcdefghijklmnopqrstuvwxyz"),"${clean}") or contains(translate(@content-desc,"ABCDEFGHIJKLMNOPQRSTUVWXYZ","abcdefghijklmnopqrstuvwxyz"),"${clean}") or contains(translate(@hint,"ABCDEFGHIJKLMNOPQRSTUVWXYZ","abcdefghijklmnopqrstuvwxyz"),"${clean}")]`;
  }

  // Method to dismiss common system popups (like permission requests) that may appear during test execution
  async dismissSystemPopups() {
    if (!this.autoDismissPopups || !this.driver) return;
    for (const btn of ['Allow', 'While using the app', 'ALLOW', 'OK']) {
      try {
        const el = await this.driver.$(`//*[@text="${btn}" or @content-desc="${btn}"]`);
        if (await el.isDisplayed()) {
          await el.click();
          await new Promise((r) => setTimeout(r, 300));
        }
      } catch (_) { }
    }
  }

  // Method to reset the app (clear data) using adb command
  async resetApp(pkg) {
    try { this.adb(`shell pm clear ${pkg.replace(/^package:/i, '').trim()}`); } catch (_) { }
  }

  //Method to stop the app and close the Appium or app session
  async stopApp(pkg) {
    try { this.adb(`shell am force-stop ${pkg.replace(/^package:/i, '').trim()}`); } catch (_) { }
    if (this.driver) {
      await this.driver.deleteSession().catch(() => { });
      this.driver = null;
    }
  }

  //Method to ensure Appium server is running before starting the test
  async ensureAppiumRunning() {
    const isUp = async () => {
      try { return (await fetch('http://127.0.0.1:4723/status')).ok; } catch (_) { return false; }
    };
    if (await isUp()) return;
    const isWin = process.platform === 'win32';
    const proc = spawn(isWin ? 'cmd.exe' : 'appium', isWin ? ['/c', 'appium', '--port', '4723'] : ['--port', '4723'], {
      detached: !isWin, windowsHide: true, stdio: 'ignore'
    });
    if (!isWin) proc.unref();
    for (let i = 0; i < 45; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      if (await isUp()) return;
    }
    throw new Error('Appium server failed to start on port 4723');
  }

  // Method to connect to the mobile app using Appium and WebDriverIO, setting up the desired capabilities for the session
  async connect(pkg) {
    await this.ensureAppiumRunning();
    const cleanPkg = pkg.replace(/^package:/i, '').trim();
    if (this.driver) await this.driver.deleteSession().catch(() => { });
    this.driver = await remote({
      hostname: '127.0.0.1',
      port: 4723,
      path: '/',
      logLevel: 'error',
      connectionRetryTimeout: 60000,
      connectionRetryCount: 2,
      capabilities: {
        platformName: 'Android',
        'appium:automationName': 'UiAutomator2',
        'appium:appPackage': cleanPkg,
        'appium:appActivity': '.MainActivity',
        'appium:noReset': true,
        'appium:autoGrantPermissions': true,
        'appium:uiautomator2ServerLaunchTimeout': 60000,
        'appium:newCommandTimeout': 180,
        ...this.capsOverride,
      },
    });
    await new Promise((r) => setTimeout(r, 1500));
    await this.dismissSystemPopups();
  }

  // Method to wait for an element with the expected text to be displayed, with a configurable timeout
  async waitFor(expectedText, timeoutSec = 20) {
    await this.dismissSystemPopups();
    const el = await this.driver.$(this.buildSelector(expectedText));
    await el.waitForDisplayed({ timeout: timeoutSec * 1000 });
  }

  // Method to assert that an element with the expected text is visible on the screen
  async assertNotVisible(text) {
    const el = await this.driver.$(this.buildSelector(text));
    if (await el.isDisplayed().catch(() => false)) {
      throw new Error(`Expected element NOT to be visible, but it was found: "${text}"`);
    }
  }

  // Method to assert that an element with the expected text is visible on the screen
  async click(desc) {
    await this.dismissSystemPopups();
    const el = await this.driver.$(this.buildSelector(desc));
    await el.waitForDisplayed({ timeout: 10000 });
    await el.click();
  }

  // Method to attempt clicking an element, ignoring errors if the element is not found or not clickable
  async tryClick(desc) {
    try {
      const el = await this.driver.$(this.buildSelector(desc));
      if (await el.isDisplayed()) await el.click();
    } catch (_) { }
  }

  // Method to type text into an input field identified by the description, waiting for the field to be visible before typing
  async type(value, desc) {
    const clean = this.extractTarget(desc).toLowerCase();
    const selector = desc.startsWith('//')
      ? desc
      : `//android.widget.EditText[contains(translate(@text,"ABCDEFGHIJKLMNOPQRSTUVWXYZ","abcdefghijklmnopqrstuvwxyz"),"${clean}") or contains(translate(@hint,"ABCDEFGHIJKLMNOPQRSTUVWXYZ","abcdefghijklmnopqrstuvwxyz"),"${clean}") or contains(translate(@content-desc,"ABCDEFGHIJKLMNOPQRSTUVWXYZ","abcdefghijklmnopqrstuvwxyz"),"${clean}")]`;
    let el = await this.driver.$(selector);
    if (!(await el.isExisting())) el = await this.driver.$('//android.widget.EditText');
    await el.waitForDisplayed({ timeout: 10000 });
    await el.click();
    await el.setValue(String(value));
  }

  // Method to type text into an input field using adb shell input command, replacing spaces with %s for proper input
  async typeRaw(text) {
    this.adb(`shell input text "${String(text).replace(/ /g, '%s')}"`);
  }

  // Method to clear the first EditText field found on the screen, if it exists
  async clearField() {
    const el = await this.driver.$('//android.widget.EditText');
    if (await el.isExisting()) await el.clearValue();
  }

  // Method to hide the on-screen keyboard, ignoring errors if the keyboard is not present 
  async hideKeyboard() {
    try { await this.driver.hideKeyboard(); } catch (_) { }
  }

  // Method to perform a swipe down gesture on the screen, useful for scrolling through content
  async swipeDown() {
    const { width, height } = await this.driver.getWindowSize();
    await this.driver.performActions([{
      type: 'pointer', id: 'finger1', parameters: { pointerType: 'touch' },
      actions: [
        { type: 'pointerMove', duration: 0, x: Math.round(width / 2), y: Math.round(height * 0.7) },
        { type: 'pointerDown', button: 0 },
        { type: 'pause', duration: 200 },
        { type: 'pointerMove', duration: 400, x: Math.round(width / 2), y: Math.round(height * 0.3) },
        { type: 'pointerUp', button: 0 },
      ],
    }]);
  }

  // Method to perform a swipe up gesture on the screen, useful for scrolling through contenty
  async do(step) { await this.click(step); }

  // Method to take a screenshot of the current screen and return it as a Buffer, or null if the driver is not initialized
  async screenshot() {
    if (!this.driver) return null;
    try { return Buffer.from(await this.driver.takeScreenshot(), 'base64'); } catch (_) { return null; }
  }
}
