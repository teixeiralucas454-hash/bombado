// Foto do físico com temporizador: o telemóvel fica pousado e a foto anterior ajuda a repetir a posição.
import { fx, speak } from '../game/fx';
import { keepAwake } from '../native/awake';
import { getPhoto } from '../photos';
import { report } from './dom';
import { icon } from './icons';

const W = 3, H = 4;
let wait = 10;

/** Devolve a foto, ou null se desistiu. `prev` é a foto anterior do mesmo ângulo; `other` abre a câmara do telemóvel. */
export function shoot(legs: boolean, prev: string | undefined, other: () => void): Promise<Blob | null> {
  return new Promise((res) => {
    const box = document.createElement('div');
    box.className = 'shoot';
    box.innerHTML = `<header><button class="icon" data-s="close" aria-label="Fechar">✕</button><b>Foto do corpo</b></header>
      <div class="shoot-frame"><video playsinline muted></video><b class="shoot-n" aria-live="assertive"></b></div>
      <footer></footer>`;
    document.body.append(box);
    const video = box.querySelector('video')!, frame = box.querySelector<HTMLElement>('.shoot-frame')!, foot = box.querySelector('footer')!, num = box.querySelector('.shoot-n')!;
    const release = keepAwake();
    let stream: MediaStream | null = null, timer = 0, open = true, shot: Blob | null = null, seen = '';
    const stop = () => {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    };
    const end = (b: Blob | null) => {
      if (!open) return;
      open = false;
      clearInterval(timer);
      stop();
      release();
      if (seen) URL.revokeObjectURL(seen);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('hashchange', gone);
      box.remove();
      res(b);
    };
    const gone = () => end(null);
    // A app foi para trás: fecha, para não ficar uma foto do corpo na lista de apps recentes.
    const hidden = () => document.hidden && end(null);
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('hashchange', gone);

    const ready = () => {
      num.textContent = '';
      foot.innerHTML = `<p>${legs ? 'Pousa o telemóvel à altura da anca e afasta-te até se verem as pernas da cintura aos joelhos.' : 'Pousa o telemóvel à altura do peito e afasta-te até caberes da cintura para cima.'}</p>
        <div class="seg three">${[5, 10, 15].map((n) => `<button data-s="wait" data-n="${n}" class="${n === wait ? 'on' : ''}">${n} s</button>`).join('')}</div>
        <button class="btn primary" data-s="go">Tirar em ${wait} s</button>
        ${prev ? `<button class="btn secondary" data-s="ghost">${frame.querySelector('.ghost') ? 'Esconder a anterior' : 'Pôr a anterior por cima'}</button>` : ''}`;
    };
    const start = async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } } });
        if (!open) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        video.srcObject = s;
        await video.play();
        ready();
      } catch (e) {
        if (!open) return;
        report('câmara da foto', e);
        stop();
        foot.innerHTML = '<p>Não consegui abrir a câmara aqui.</p><button class="btn primary" data-s="other">Usar a câmara do telemóvel</button>';
      }
    };
    /** Corta como se vê no ecrã, mas sem o espelho. */
    const take = () => {
      const vw = video.videoWidth, vh = video.videoHeight;
      if (!vw) return ready();
      const w = Math.min(vw, (vh * W) / H), h = (w * H) / W, c = document.createElement('canvas');
      c.width = Math.round(w);
      c.height = Math.round(h);
      c.getContext('2d')!.drawImage(video, (vw - w) / 2, (vh - h) / 2, w, h, 0, 0, c.width, c.height);
      fx.go();
      c.toBlob((b) => {
        if (!open || !b) return open ? ready() : undefined;
        shot = b;
        seen = URL.createObjectURL(b);
        const img = new Image();
        img.src = seen;
        img.alt = 'A foto que tiraste';
        img.className = 'taken';
        frame.append(img);
        num.textContent = '';
        foot.innerHTML = '<button class="btn primary" data-s="use">Usar esta</button><button class="btn secondary" data-s="again">Tirar outra</button>';
      }, 'image/jpeg', 0.92);
    };
    const count = () => {
      let left = wait;
      foot.innerHTML = '<button class="btn secondary" data-s="stop">Parar</button>';
      num.textContent = String(left);
      speak(`${wait} segundos. ${legs ? 'Pés à largura da anca.' : 'Braços um pouco afastados do corpo.'}`);
      timer = window.setInterval(() => {
        left--;
        num.textContent = left ? String(left) : '';
        if (left > 0 && left <= 3) fx.tick();
        if (left) return;
        clearInterval(timer);
        take();
      }, 1000);
    };
    box.addEventListener('click', async (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-s]');
      switch (b?.dataset.s) {
        case 'close':
          return end(null);
        case 'other':
          end(null);
          return other();
        case 'wait':
          wait = Number(b.dataset.n);
          return ready();
        case 'go':
          return count();
        case 'stop':
          clearInterval(timer);
          return ready();
        case 'use':
          return end(shot);
        case 'again':
          frame.querySelector('.taken')?.remove();
          URL.revokeObjectURL(seen);
          seen = '';
          return ready();
        case 'ghost': {
          const old = frame.querySelector('.ghost');
          if (old) old.remove();
          else {
            const src = await getPhoto(prev!).catch(() => undefined);
            if (!open || frame.querySelector('.ghost')) return;
            if (!src) return void (b.outerHTML = '<p>A foto anterior não está neste telemóvel.</p>');
            const img = new Image();
            img.src = src;
            img.alt = '';
            img.className = 'ghost';
            video.after(img);
          }
          if (foot.querySelector('[data-s=go]')) ready();
        }
      }
    });
    foot.innerHTML = `<p>${icon('camera', 18)} A abrir a câmara…</p>`;
    void start();
  });
}
