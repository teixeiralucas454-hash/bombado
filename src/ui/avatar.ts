// Boneco do jogador que fica mais musculado com o nível (recompensa visual de todos os dias).
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** g de 0 (nível 1) a 1 (nível 40+). */
export function avatarSvg(level: number, cls = '') {
  const g = Math.min(1, Math.max(0, (level - 1) / 39));
  const sh = lerp(14, 26, g); // meia largura dos ombros
  const wa = lerp(10, 12, g); // meia cintura
  const arm = lerp(4.5, 10, g); // grossura do braço
  const leg = lerp(6, 10, g);
  const chest = lerp(0, 1, g);
  const cx = 50;
  const torso = `M${cx - sh} 34 Q${cx} ${30 - chest * 3} ${cx + sh} 34 L${cx + wa} 66 L${cx - wa} 66 Z`;
  const armL = `M${cx - sh + 1} 35 Q${cx - sh - arm * 1.3} ${46} ${cx - sh - 2} 62`;
  const armR = `M${cx + sh - 1} 35 Q${cx + sh + arm * 1.3} ${46} ${cx + sh + 2} 62`;
  const pecs = g > 0.15 ? `<path d="M${cx - sh * 0.7} 40 Q${cx - sh * 0.35} ${44 + chest * 2} ${cx} 41 Q${cx + sh * 0.35} ${44 + chest * 2} ${cx + sh * 0.7} 40" class="av-line"/>` : '';
  const abs = g > 0.4 ? `<path d="M${cx} 46 V62 M${cx - 4} 50 H${cx + 4} M${cx - 4} 55 H${cx + 4}" class="av-line"/>` : '';
  return `<svg class="av ${cls}" viewBox="0 0 100 100" aria-hidden="true">
    <path d="M${cx - wa + 2} 64 L${cx - 9} 94 M${cx + wa - 2} 64 L${cx + 9} 94" class="av-limb" style="stroke-width:${leg}"/>
    <path d="${armL} ${armR}" class="av-limb" style="stroke-width:${arm}"/>
    <path d="${torso}" class="av-body"/>
    ${pecs}${abs}
    <rect x="${cx - 4}" y="24" width="8" height="8" rx="3" class="av-body"/>
    <circle cx="${cx}" cy="17" r="10" class="av-body"/>
  </svg>`;
}
