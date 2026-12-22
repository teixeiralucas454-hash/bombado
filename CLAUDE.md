# Bombado

App pessoal do Lucas para ganhar músculo a treinar em casa: a câmara conta as reps, as reps dão minutos de TikTok e Reels, e o Android bloqueia essas apps quando o saldo acaba. TypeScript sem framework (Vite) + Capacitor para o APK. Só ele a usa, num Android; a versão web é a mesma app sem bloqueio nem despertador.

Textos em português de Portugal, curtos e sem travessões. Sem APIs pagas. As fotos do físico nunca saem do telemóvel.

## O que não se vê no código

- **WebView do Android:** não tem `speechSynthesis` nem outras APIs do Chrome. Um erro ao fechar a sessão já prendeu a app duas versões seguidas. Os scripts de teste apagam essa API de propósito.
- **Plugins do Capacitor:** nunca resolver uma Promise com um plugin (o Proxy responde a `then` e ela fica pendurada). Usar `plainPlugin()`, em `src/native/plugin.ts`, e `within()` à volta do que possa não responder.
- **Testes sem DOM:** o que os testes importam não pode importar `src/ui/dom.ts`. É por isso que `refreshScreen` está em `src/ui/refresh.ts`.
- **Datas:** o histórico guarda ISO em UTC. Para saber o dia, usar `dayOf()` ou `dayKey()`, nunca cortar o texto.
- **Assinatura do APK:** é a chave de debug deste PC (`~/.android/debug.keystore`). Gerado noutro sítio, o Android recusa instalar por cima.
- **Código nativo:** não há emulador nem telemóvel ligado aqui. Compilar não prova que funciona: dizer ao Lucas o que ficou por testar.
- **Cada push para `main` publica** a versão web (GitHub Pages). O APK entrega-se à parte.

## Verificar

`npm test`, `npx tsc --noEmit` e, com `npm run build` feito e `npx vite preview --port 4173 --strictPort` a correr, os scripts em `scripts/`: `modes.cjs` (minutos em cada modo e despertador, com flexões simuladas), `buttons.cjs`, `photos.cjs`, `mock-native.cjs`, `e2e.cjs` e `crawl.cjs` (todos os botões e exercícios; lento, aceita `botoes`, `exercicios` ou `desbloqueio`).

APK: `npm run android` com o JDK 21 em `JAVA_HOME`. A versão muda em `package.json`, `package-lock.json` e `android/app/build.gradle`.
