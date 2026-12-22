# Bombado

Treino em casa contado pela câmara. Cada repetição dá minutos de TikTok e Reels; sem saldo, a app Android bloqueia-os.

```powershell
npm install        # instala e copia o modelo de pose para public/
npm run dev        # https://<IP-do-PC>:5173 no telemóvel, na mesma rede
npm test
npm run android    # gera o APK (precisa do JDK 21)
```

| Pasta | O quê |
|---|---|
| `src/data` | Exercícios (regras de deteção, bonecos) e plano de treino |
| `src/pose` | Câmara, contagem de repetições e análise do físico |
| `src/game` | Minutos, XP, sono, missões e recompensas |
| `src/ui` | Ecrãs |
| `src/native` + `android/` | Bloqueio, despertador, widget e voz |
| `src/cloud` + `supabase/` | Conta e cópia do progresso |
| `scripts/` | Testes no browser (ver `CLAUDE.md`) |
