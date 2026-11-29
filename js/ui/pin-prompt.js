// ui/pin-prompt.js — ขอ PIN ก่อนทำสิ่งที่เป็นความลับ (เช่น กดตาเพื่อดูเงินเดือน)
// ตรวจ PIN ด้วย Firebase (reauthenticate) จึงต้องต่ออินเทอร์เน็ต
// ใส่ผิดครบ 3 ครั้งใช้ตัวนับล็อกเดียวกับหน้าล็อกอิน/หน้าล็อกแอป

import { verifyPin, authErrorMessage, isWrongPin } from '../auth.js';
import { lockRemaining, recordFail, clearFails, formatWait } from '../lockout.js';
import { t } from '../i18n.js';
import { html, mount, $ } from './dom.js';
import { createPinPad } from './pinpad.js';

/**
 * แสดงแป้น PIN แบบ sheet
 * @returns Promise<boolean> true = PIN ถูก, false = กดยกเลิก/ปิด
 */
export function askPin({ username, title, storage = globalThis.localStorage }) {
  return new Promise((resolve) => {
    let ok = false;
    const dlg = document.createElement('dialog');
    dlg.className = 'sheet';
    dlg.setAttribute('aria-labelledby', 'pp-title');
    mount(dlg, html`
      <div class="sheet__form">
        <div class="sheet__grip" aria-hidden="true"></div>
        <h2 class="sheet__title" id="pp-title">${title}</h2>
        <div id="pp-pad"></div>
        <p class="login__msg" id="pp-msg" role="alert"></p>
        <button type="button" class="btn btn--ghost" id="pp-cancel">${t('common.cancel')}</button>
      </div>`);
    document.body.append(dlg);

    const msg = $('#pp-msg', dlg);
    let lockTimer = null;
    let pad = null;
    const showLock = () => {
      pad.lock(true);
      clearInterval(lockTimer);
      const tick = () => {
        const ms = lockRemaining(storage, username);
        if (!ms) { clearInterval(lockTimer); pad.lock(false); msg.textContent = ''; return; }
        msg.textContent = t('login.locked', { time: formatWait(ms) });
      };
      tick();
      lockTimer = setInterval(tick, 1000);
    };

    pad = createPinPad($('#pp-pad', dlg), {
      async onComplete(pin) {
        if (lockRemaining(storage, username)) { showLock(); return; }
        msg.textContent = t('cp.checking');
        try {
          await verifyPin(pin);
        } catch (e) {
          console.error(e);
          msg.textContent = authErrorMessage(e);
          if (isWrongPin(e)) {
            const r = recordFail(storage, username);
            pad.shake();
            if (r.lockedMs) showLock(); else msg.textContent = t('login.wrongLeft', { n: r.left });
          } else if (e?.code === 'auth/too-many-requests') pad.shake();
          else pad.reset();
          return;
        }
        clearFails(storage, username);
        ok = true;
        dlg.close();
      },
    });

    $('#pp-cancel', dlg).addEventListener('click', () => dlg.close());
    dlg.addEventListener('close', () => {
      clearInterval(lockTimer);
      pad.destroy();
      dlg.remove();
      resolve(ok);
    });
    dlg.showModal();
    if (lockRemaining(storage, username)) showLock();
  });
}
