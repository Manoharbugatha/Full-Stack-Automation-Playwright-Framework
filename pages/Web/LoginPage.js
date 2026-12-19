// Child Class (OOP Inheritance) import { BasePage } from './BasePage.js'; export class LoginPage extends BasePage)
//Constructor: Separate constructor ledu—automatic ga parent BasePage constructor (super(page)) ni inherit chesukuntundi.

import { BasePage } from './BasePage.js';

export class LoginPage extends BasePage {
  async login(email, password) {
    await this.type(email, 'Email Address or Username input field');
    await this.type(password, 'Password input field');
    await this.click('Sign In or Login button');
    await this.page.waitForTimeout(3000);
  }

  async verifyDashboard() {
    await this.verify('Verify user is logged in and the login form is no longer displayed');
  }
}