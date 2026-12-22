// Contorno por cima da câmara para acertar a posição do telemóvel antes de começar a contar.
const svg = (body: string, text: string) => `<svg viewBox="0 0 100 140" aria-hidden="true">${body}</svg><p>${text}</p>`;

const FLOOR = svg(
  '<circle cx="50" cy="50" r="9"/><path d="M27 66 Q50 58 73 66"/><path d="M27 66 L22 84 L25 102 M73 66 L78 84 L75 102"/><path d="M18 104 H32 M68 104 H82"/><path d="M36 68 Q50 90 64 68"/><path d="M42 84 L40 100 M58 84 L60 100"/>',
  'Cabeça e ombros dentro do contorno. Mãos e pernas ajudam, mas não são obrigatórias.',
);
const STAND = svg(
  '<circle cx="50" cy="20" r="9"/><path d="M33 38 Q50 32 67 38 L62 74 H38 Z"/><path d="M33 38 L27 70 M67 38 L73 70"/><path d="M41 74 L39 126 M59 74 L61 126"/><path d="M32 128 H42 M58 128 H68"/>',
  'Corpo inteiro no contorno, dos ombros aos pés.',
);
const NONE = '<p>Cabe tudo no ecrã? Fica quieto na posição de partida.</p>';
export const frameGuide = (pose: 'floor' | 'stand' | 'none') => ({ floor: FLOOR, stand: STAND, none: NONE })[pose];
