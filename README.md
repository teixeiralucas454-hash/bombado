# Bombado: treino em casa verificado pela câmara

App web (PWA) para telemóvel. Plano empurrar/puxar/pernas com peso corporal e barra de porta, bonecos animados de demonstração, contagem de repetições pela câmara (MediaPipe Pose, corre no telemóvel, nada sai do dispositivo) e sistema de recompensas.

## Correr

```powershell
npm install        # instala e copia o modelo de pose para public/
npm run dev        # https://<IP-do-PC>:5173 no telemóvel (mesma rede Wi-Fi)
```

No telemóvel abre `https://<IP-do-PC>:5173`, aceita o aviso de certificado (é local) e autoriza a câmara.

Outros comandos: `npm test` (testes), `npm run build` (versão final em `dist/`), `node scripts/e2e.cjs` (teste num telemóvel emulado, com `npm run preview` a correr).

## Estrutura

| Pasta | O quê |
|---|---|
| `src/data/exercises.ts` | 24 exercícios: instruções, regras de deteção e bonecos |
| `src/data/plan.ts` | Plano, escadas de progressão e sobrecarga progressiva |
| `src/pose/engine.ts` | Motor de verificação (repetições e isometrias), puro e testado |
| `src/pose/camera.ts` | Câmara + MediaPipe Pose Landmarker |
| `src/game/` | XP, níveis, combos, streaks, escudos, baús, conquistas, sons |
| `src/ui/` | Ecrãs (sem framework) |

## Regras anti-batota

Uma repetição só conta se: o corpo estiver visível, o ângulo passar do repouso ao pico e voltar, a técnica se mantiver (ex. corpo direito nas flexões, queixo acima da barra nas elevações) e não for demasiado rápida. Isometrias só contam o tempo em posição correta.
