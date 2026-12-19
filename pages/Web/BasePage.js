export class BasePage {
  constructor(page) {
    this.page = page;
  }

  // Method to extract keywords from a given phrase, ignoring common stop words and focusing on meaningful terms
  extractKeywords(phrase) {
    const quoted = [...phrase.matchAll(/"([^"]+)"/g)].map((m) => m[1].trim());
    if (quoted.length > 0) return quoted;

    const stopWords = new Set([
      'the', 'a', 'an', 'on', 'in', 'at', 'to', 'for', 'of', 'with', 'from', 'near', 'inside', 'into',
      'button', 'btn', 'field', 'input', 'box', 'text', 'tab', 'icon', 'option', 'link', 'image', 'img',
      'dropdown', 'select', 'menu', 'item', 'section', 'panel', 'area', 'screen', 'page', 'header', 'footer',
      'card', 'modal', 'popup', 'dialog', 'toast', 'alert', 'notification', 'message', 'bar', 'sidebar',
      'right', 'left', 'side', 'top', 'bottom', 'center', 'middle', 'first', 'last',
      'is', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have', 'had',
      'visible', 'displayed', 'shown', 'loaded', 'present', 'appeared', 'appears', 'clearly', 'successfully',
      'and', 'or', 'that', 'this', 'it', 'its', 'user', 'should', 'must', 'can', 'will'
    ]);

    // Clean the phrase by removing non-word characters (except @, ., and -), splitting into words, and filtering out stop words and single-character words
    const words = phrase
      .replace(/[^\w\s@.-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1 && !stopWords.has(w.toLowerCase()));

    return words.length > 0 ? [words.join(' '), ...words] : [phrase.trim()];
  }

  //  Method to extract the first keyword from a given label or description, ignoring common stop words and focusing on meaningful terms
  extractTarget(label) {
    return this.extractKeywords(label)[0];
  }

  // Method to build a selector based on the target text, considering various attributes like text, content-desc, and hint for Android elements
  async open(url) {

    // Disable smooth-scroll bounce & CSS shake/transition loops during test execution
    await this.page.addStyleTag({
      content: `
        *, *::before, *::after {
          scroll-behavior: auto !important;
          transition-duration: 0s !important;
          animation-duration: 0s !important;
        }
      `
    }).catch(() => { });

    // Navigate to the specified URL and wait for the DOM content to be fully loaded, with a timeout of 30 seconds
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

    await this.page.addStyleTag({
      content: `
        *, *::before, *::after {
          scroll-behavior: auto !important;
          transition-duration: 0s !important;
          animation-duration: 0s !important;
        }
      `
    }).catch(() => { });
  }

  // Method to wait for the page to fully load, including network idle and DOM content loaded states
  async resolveInput(description) {
    const clean = this.extractTarget(description);
    const rx = new RegExp(clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const candidates = [
      this.page.getByLabel(rx),
      this.page.getByPlaceholder(rx),
      this.page.locator(`input[name*="${clean}" i], input[id*="${clean}" i], input[type*="${clean}" i], textarea[name*="${clean}" i]`),
    ];
    for (const loc of candidates) {
      const visible = loc.locator('visible=true');
      if ((await visible.count()) > 0) return visible.first();
    }
    return this.page.locator('input:visible, textarea:visible').first();
  }

  // Method to resolve a clickable element based on the description, considering various scenarios like modals, logout buttons, close icons, and standard buttons or links
  async resolveClickable(description) {
    // 1. Eye / Show / Hide password icon
    if (/\b(eye|toggle|show|hide)\b/i.test(description) && /\bpassword\b/i.test(description)) {
      const pwInput = this.page.locator('input[type="password"], input[name*="pass" i], input[id*="pass" i]').first();
      const parentIcon = pwInput.locator('..').locator('button, [role="button"], svg, i, span').last();
      if ((await parentIcon.count()) > 0) return parentIcon;
      const grandParentIcon = pwInput.locator('../..').locator('button, [role="button"], svg').last();
      if ((await grandParentIcon.count()) > 0) return grandParentIcon;
    }

    // 2. If a modal/dialog is currently open, search inside the modal first so background never scrolls/shakes
    const openModal = this.page.locator('[role="dialog"], [aria-modal="true"], .modal.show, .swal2-popup, .ant-modal').locator('visible=true');
    const searchScope = (await openModal.count()) > 0 ? openModal.last() : this.page;

    // 3. Logout / Sign out variations
    if (/\b(logout|log\s*out|sign\s*out)\b/i.test(description)) {
      const logoutLoc = searchScope.locator(
        'button:has-text("Logout"), button:has-text("Log out"), a:has-text("Logout"), a:has-text("Log out"), [title*="logout" i], [title*="log out" i], [aria-label*="logout" i], [aria-label*="log out" i]'
      ).locator('visible=true');
      if ((await logoutLoc.count()) > 0) return logoutLoc.last();
    }

    // 4. Close / Dismiss icons
    if (/\b(close|dismiss|cross|x)\b/i.test(description)) {
      const closeBtn = searchScope.locator('button[aria-label*="close" i], [data-dismiss], button:has-text("×"), button:has-text("X")').locator('visible=true');
      if ((await closeBtn.count()) > 0) return closeBtn.first();
    }

    // 5. Standard buttons, links, tabs, labels, title attributes, or visible text
    const keywords = this.extractKeywords(description);
    for (const kw of keywords) {
      const rx = new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const candidates = [
        searchScope.getByRole('button', { name: rx }),
        searchScope.getByRole('link', { name: rx }),
        searchScope.getByRole('tab', { name: rx }),
        searchScope.locator(`[title*="${kw}" i], [aria-label*="${kw}" i]`),
        searchScope.getByText(rx),
      ];
      for (const loc of candidates) {
        const visible = loc.locator('visible=true');
        if ((await visible.count()) > 0) return visible.last();
      }
    }

    return searchScope.getByText(keywords[0]).first();
  }

  // Method to type text into an input field based on the field description, waiting for the field to be visible before filling it
  async type(text, fieldDescription) {
    const input = await this.resolveInput(fieldDescription);
    await input.waitFor({ state: 'visible', timeout: 10000 });
    await input.fill(String(text));
  }

  // Method to click on an element based on the description, waiting for the element to be visible before clicking it
  async click(elementDescription) {
    const target = await this.resolveClickable(elementDescription);
    await target.waitFor({ state: 'visible', timeout: 10000 });
    await target.click();
  }

  // Method to select an option from a dropdown based on the option text and dropdown description, handling both standard select elements and custom dropdowns
  async selectOption(optionText, dropdownDescription) {
    const clean = this.extractTarget(dropdownDescription);
    const rx = new RegExp(clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const selectEl = this.page.getByLabel(rx).or(this.page.locator(`select[name*="${clean}" i], select[id*="${clean}" i]`));
    if ((await selectEl.count()) > 0) {
      await selectEl.first().selectOption({ label: optionText });
      return;
    }
    await this.click(dropdownDescription);
    await this.click(`"${optionText}"`);
  }

  // Method to verify that an element or page state matches the expected assertion description, handling URL checks and visible text checks
  async verify(assertionDescription) {
    const urlMatch = assertionDescription.match(/url\s+(?:contains|includes|is|has)\s+["']?([^\s"']+)["']?/i);
    if (urlMatch) {
      await this.page.waitForURL((u) => u.href.toLowerCase().includes(urlMatch[1].toLowerCase()), { timeout: 15000 });
      return;
    }

    const keywords = this.extractKeywords(assertionDescription);
    for (const kw of keywords) {
      const rx = new RegExp(kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const loc = this.page.getByText(rx).locator('visible=true').first();
      if ((await loc.count()) > 0) {
        await loc.waitFor({ state: 'visible', timeout: 15000 });
        return;
      }
    }

    await this.page.getByText(new RegExp(keywords[0], 'i')).first().waitFor({ state: 'visible', timeout: 15000 });
  }

  // Method to wait for a specified number of seconds, useful for adding delays in test execution
  async assert(assertionDescription) {
    await this.verify(assertionDescription);
  }

  // Method to wait for a specified number of seconds, useful for adding delays in test execution
  async wait(seconds) {
    await this.page.waitForTimeout(Number(seconds) * 1000);
  }

  // Method to perform an action based on a step description, handling various scenarios like selecting options, pressing keys, scrolling, and clicking elements
  async do(stepDescription) {
    const selectMatch = stepDescription.match(/^Select\s+"([^"]+)"\s+(?:from|in)\s+(?:the\s+)?(.+)$/i);
    if (selectMatch) {
      await this.selectOption(selectMatch[1], selectMatch[2]);
      return;
    }

    const pressMatch = stepDescription.match(/^Press\s+([a-zA-Z0-9+]+)$/i);
    if (pressMatch) {
      await this.page.keyboard.press(pressMatch[1]);
      return;
    }

    if (/^Scroll\s+down/i.test(stepDescription)) {
      await this.page.mouse.wheel(0, 600);
      return;
    }

    if (/^Scroll\s+up/i.test(stepDescription)) {
      await this.page.mouse.wheel(0, -600);
      return;
    }

    await this.click(stepDescription);
  }
}
