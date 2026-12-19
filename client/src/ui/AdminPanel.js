import { DEFAULT_SERVER_URL } from '../config.js';

export const secureGame = 'https://game.mohsen.loc.cc';
const apiOrigin = DEFAULT_SERVER_URL.replace('wss:', 'https:');
const localOrigin = 'http://localhost:3000';

export class AdminPanel {
  constructor(ui) {
    this.ui = ui;
    this.token = '';
  }

  async request(action, body = {}) {
    const origin = location.origin === localOrigin ? localOrigin : apiOrigin;
    const response = await fetch(origin + '/api/admin/' + action, {
      method: 'POST', redirect: 'error',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + this.token },
      body: JSON.stringify(body)
    });
    if (!response.ok) throw Error(response.status === 429 ? 'یک دقیقه دیگر تلاش کنید.' :
      response.status === 401 ? 'مشخصات نادرست است یا نشست منقضی شده.' : 'سرویس در دسترس نیست.');
    return response.json();
  }

  open() {
    if (![secureGame, apiOrigin, localOrigin].includes(location.origin)) {
      location.assign(secureGame + '/#admin');
      return;
    }
    this.ui._showPanel(`<div class="panel small"><h2>مدیریت بازی</h2>
      <form id="adminLogin" class="field">
        <input dir="ltr" required autocomplete="username" placeholder="نام کاربری مدیر">
        <input dir="ltr" required type="password" autocomplete="current-password" placeholder="رمز مدیر">
        <button class="btn cyan">ورود به پنل</button>
      </form><p role="status"></p><button class="btn" id="exitAdmin">بازگشت</button></div>`);
    const form = document.getElementById('adminLogin');
    document.getElementById('exitAdmin').onclick = () => this.close();
    form.onsubmit = async event => {
      event.preventDefault();
      const password = form.elements[1].value;
      form.elements[1].value = '';
      try {
        const result = await this.request('login', { name: form.elements[0].value, password });
        if (!form.isConnected) return;
        this.token = result.token;
        this.expiry = setTimeout(() => this.close(), 900000);
        this.dashboard();
      } catch (e) { form.nextElementSibling.textContent = e.message; }
    };
  }

  close() {
    clearTimeout(this.expiry);
    if (this.token) this.request('logout').catch(() => {});
    this.token = '';
    history.replaceState(null, '', location.pathname);
    this.ui.showLobby();
  }

  dashboard() {
    this.ui._showPanel(`<div class="panel" id="adminStats">
      <div class="profile-bar"><h2>فعالیت راننده‌ها</h2>
        <button class="btn cyan" id="reloadStats">به‌روزرسانی</button>
        <button class="btn" id="exitAdmin">خروج از مدیریت</button></div>
      <div class="profile-meta"><b class="chip cyan"></b><b class="chip gold"></b><b class="chip"></b></div>
      <p role="status"></p>
      <div class="field"><input type="search" placeholder="جست‌وجو در ۵۰۰ ردیف اخیر"></div>
      <div style="overflow:auto;max-height:45vh"><table style="width:100%;white-space:nowrap;text-align:right">
        <thead><tr><th>راننده</th><th>نوع</th><th>شروع</th><th>امتیاز آنلاین</th><th>برد</th><th>آخرین شروع</th></tr></thead>
        <tbody></tbody></table></div>
      <small>شروع تک‌نفره فقط با اتصال اینترنت ثبت می‌شود. مهمان‌های هم‌نام در یک ردیف هستند.</small></div>`);
    const root = document.getElementById('adminStats');
    const search = root.querySelector('input'), table = root.querySelector('tbody');
    const status = root.querySelector('[role=status]');
    const chips = root.querySelectorAll('.chip');
    const dates = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short', timeStyle: 'short' });
    let rows = [];
    const render = () => {
      table.replaceChildren();
      for (const item of rows) {
        if (!item.name.toLowerCase().includes(search.value.trim().toLowerCase())) continue;
        const row = table.insertRow();
        for (const text of [item.name + (item.guest ? ' (مهمان)' : ''), item.solo ? 'تک‌نفره' : 'آنلاین',
          item.starts, item.score ?? '—', item.wins ?? '—', dates.format(new Date(item.last_start))]) {
          const cell = row.insertCell();
          cell.textContent = text;
          cell.style.padding = '9px';
        }
      }
    };
    search.oninput = render;
    document.getElementById('exitAdmin').onclick = () => this.close();
    const refresh = document.getElementById('reloadStats');
    refresh.onclick = async () => {
      refresh.disabled = true;
      try {
        const result = await this.request('list');
        rows = result.rows;
        chips[0].textContent = 'در حال بازی آنلاین ' + result.active.length;
        chips[1].textContent = 'شروع آنلاین ' + (rows[0]?.online || 0);
        chips[2].textContent = 'شروع تک‌نفره ' + (rows[0]?.offline || 0);
        status.textContent = result.active.join(' · ') || 'مسابقه آنلاین فعالی وجود ندارد.';
        render();
      } catch (e) { status.textContent = e.message; }
      finally { refresh.disabled = false; }
    };
    refresh.click();
  }
}
