import { aliases } from '../shared/DriverName.js';
import { DEFAULT_SERVER_URL, resolveServerUrl } from '../config.js';

export class AccountPanel {
  constructor(profile, refresh) {
    this.profile = profile;
    this.refresh = refresh;
  }

  mount(root) {
    const account = this.profile.account;
    if (account) {
      root.innerHTML = `<div class="profile-meta">
        <bdi class="chip cyan"></bdi>
        <span class="chip gold">امتیاز آنلاین ${account.score}</span>
        <span class="chip">رکورد ${account.best}</span>
        <span class="chip">${account.wins} برد از ${account.matches} مسابقه</span>
        <button class="btn" type="button">خروج از حساب</button></div>`;
      root.querySelector('bdi').textContent = account.name;
      root.querySelector('button').onclick = () => {
        fetch(account.url + '/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + account.token } }).catch(() => {});
        this.profile.switchAccount(null);
        this.refresh();
      };
      return;
    }
    const [alias, digits] = this.profile.data.name.split(' ');
    root.innerHTML = `<div class="section-title">نام راننده · لقب و ۳ تا ۶ رقم</div>
      <div class="invite-box">
        <select aria-label="لقب" class="btn" id="driverAlias">${aliases.map(a => '<option>' + a + '</option>').join('')}</select>
        <input aria-label="شماره راننده" id="driverNumber" dir="ltr" inputmode="numeric" maxlength="6" required>
      </div>
      <details><summary style="cursor:pointer;padding:10px 0">ورود یا ساخت حساب برای ثبت امتیاز آنلاین</summary>
        <form class="field">
          <input type="password" autocomplete="current-password" placeholder="رمز عبور ۱۲ تا ۱۲۸ نویسه" minlength="12" maxlength="128" required>
          <div class="btn-row"><button class="btn cyan" value="login">ورود</button>
          <button class="btn" value="register">ساخت حساب</button></div>
        </form>
      </details>
      <div role="status" class="status-line"></div>`;
    const select = root.querySelector('select'), number = root.querySelector('#driverNumber');
    const status = root.querySelector('[role=status]');
    select.value = alias;
    number.value = digits;
    this.validate = () => {
      const ok = this.profile.setName(select.value + ' ' + number.value);
      status.textContent = ok ? '' : 'شماره راننده باید ۳ تا ۶ رقم باشد.';
      return ok;
    };
    select.onchange = number.onchange = this.validate;
    const form = root.querySelector('form');
    const local = ['localhost', '127.0.0.1'].includes(location.hostname);
    const trusted = local ? 'ws://localhost:3000' : DEFAULT_SERVER_URL;
    if (!isSecureContext || resolveServerUrl() !== trusted) {
      form.textContent = 'برای ورود از نسخه HTTPS بازی و سرور اصلی استفاده کنید.';
      return;
    }
    form.onsubmit = async event => {
      event.preventDefault();
      if (!this.validate() || form.dataset.busy) return;
      form.dataset.busy = '1';
      status.textContent = 'در حال اتصال…';
      const url = trusted.replace(/^ws/, 'http') + '/api/account';
      try {
        const response = await fetch(url + '/' + (event.submitter?.value || 'login'), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: this.profile.data.name, password: form.querySelector('input').value }),
          redirect: 'error'
        });
        if (!response.ok) {
          status.textContent = ({ 409: 'این نام قبلاً ثبت شده است.', 401: 'نام یا رمز عبور درست نیست.',
            429: 'یک دقیقه دیگر تلاش کنید.', 503: 'پایگاه داده حساب‌ها در دسترس نیست.' })[response.status] || 'اطلاعات حساب را بررسی کنید.';
          return;
        }
        const data = await response.json();
        if (!form.isConnected) return;
        this.profile.switchAccount({ ...data, url });
        this.refresh();
      } catch {
        status.textContent = 'اتصال به سرور برقرار نشد.';
      } finally {
        delete form.dataset.busy;
      }
    };
  }
}
