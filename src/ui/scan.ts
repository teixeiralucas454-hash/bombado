// Código de barras: câmara de trás, ou o número escrito à mão.
import { lookup, portion, validCode, type Product } from '../data/product';
import { $, esc, modal, report } from './dom';

interface Food { name: string; g: number; kcal: number }
/** byHand recebe o nome, se se souber, quando o produto não está na lista. */
export function scanSheet(add: (f: Food) => void, byHand: (name: string) => void) {
  let stream: MediaStream | null = null, busy = false;
  const stop = () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  };
  const m = modal('<div id="sc"></div>', stop);
  const box = $('#sc', m.el), open = () => m.el.isConnected;

  function start(msg = '') {
    busy = false;
    box.innerHTML = `<h2>Código de barras</h2><div class="scan"><video playsinline muted></video><i></i></div>
      <p class="muted small" id="scMsg" role="status">${esc(msg || 'Aponta ao código, a um palmo de distância.')}</p>
      <form class="scan-f"><input name="code" inputmode="numeric" autocomplete="off" maxlength="13" placeholder="Ou escreve o número" aria-label="Número do código de barras"><button class="btn secondary">Procurar</button></form>
      <button class="btn text" data-close>Cancelar</button>`;
    $<HTMLFormElement>('form', box).onsubmit = (e) => {
      e.preventDefault();
      const c = $<HTMLInputElement>('input', box).value.replace(/\D/g, '');
      if (validCode(c)) void found(c);
      else $('#scMsg', box).textContent = 'Esse número não está certo. Confirma todos os algarismos.';
    };
    void film();
  }

  async function film() {
    const video = $<HTMLVideoElement>('video', box);
    try {
      const [{ readCode }, s] = await Promise.all([
        import('../pose/barcode'),
        navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }),
      ]);
      if (!open() || busy || !video.isConnected) return s.getTracks().forEach((t) => t.stop());
      stream = s;
      video.srcObject = s;
      await video.play();
      const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
      let last = '', turn = false;
      const look = () => {
        if (!open()) return stop(); // o ecrã mudou por baixo
        if (busy || stream !== s) return;
        const w = video.videoWidth, h = video.videoHeight;
        if (w && !document.hidden) {
          // Só a moldura, dentro da parte 4:3 que se vê. Cada barra fina precisa de uns 3 píxeis: não reduzir muito.
          const cw = Math.round(Math.min(w, (h * 4) / 3) * 0.9), ch = Math.round(Math.min(h, (w * 3) / 4) * 0.6), k = Math.min(1, 1100 / cw);
          c.width = Math.round(cw * k);
          c.height = Math.round(ch * k);
          g.drawImage(video, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, c.width, c.height);
          const code = readCode(g.getImageData(0, 0, c.width, c.height), turn);
          // Duas leituras iguais: uma só pode sair errada numa imagem tremida.
          if (code && code === last) return void found(code);
          if (code) last = code;
          else turn = !turn;
        }
        setTimeout(look, 120);
      };
      look();
    } catch (e) {
      stop();
      report('código de barras', e);
      if (video.isConnected) {
        video.parentElement!.remove();
        $('#scMsg', box).textContent = 'A câmara não abriu. Escreve o número que está por baixo das barras.';
      }
    }
  }

  async function found(code: string) {
    if (busy) return;
    busy = true;
    stop();
    if (navigator.vibrate) navigator.vibrate(40);
    box.innerHTML = '<div class="loading inline"><div class="spinner"></div><p>A procurar o produto…</p></div><button class="btn text" data-close>Cancelar</button>';
    try {
      const p = await lookup(code);
      if (!open()) return;
      if (p?.amount) return amount(p);
      box.innerHTML = `<h2>${p ? esc(p.name) : 'Não está na lista'}</h2><p>${p ? 'Este produto está na lista, mas sem a proteína ou as calorias.' : 'Ninguém juntou ainda este produto.'} Escreve o que diz o rótulo: fica guardado para a próxima.</p>
        <button class="btn primary" id="scHand">Escrever à mão</button><button class="btn text" id="scAgain">Ler outro</button>`;
      $('#scHand', box).onclick = () => (m.close(), byHand(p?.name ?? ''));
    } catch (e) {
      if (!open()) return;
      box.innerHTML = `<h2>Não deu</h2><p>${esc((e as Error).message)}</p><button class="btn primary" id="scAgain">Tentar outra vez</button><button class="btn text" data-close>Fechar</button>`;
    }
    $('#scAgain', box).onclick = () => start();
  }

  function amount(p: Product) {
    box.innerHTML = `<h2>${esc(p.name)}</h2><form class="edit"><label class="field">Quanto comeste (${p.unit})<input name="n" type="number" inputmode="decimal" min="1" max="2000" step="1" value="${p.amount}" required></label>
      <p class="scan-v" aria-live="polite"></p><button class="btn primary">Juntar ao dia</button></form><button class="btn text" data-close>Cancelar</button>
      <p class="muted small">Valores do Open Food Facts, escritos por voluntários. Se não baterem com o rótulo, corrige depois de juntar.</p>`;
    const inp = $<HTMLInputElement>('input', box), now = () => portion(p, Math.min(2000, Math.max(0, Math.round(Number(inp.value) || 0))));
    const draw = () => ($('.scan-v', box).innerHTML = `<b>${now().g} g</b> de proteína, ${now().kcal} kcal`);
    inp.oninput = draw;
    draw();
    $<HTMLFormElement>('form', box).onsubmit = (e) => {
      e.preventDefault();
      m.close();
      add(now());
    };
  }
  start();
}
