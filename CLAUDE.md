# Bombado

App pessoal do Lucas para ganhar músculo a treinar em casa: a câmara conta as reps, as reps dão minutos de TikTok e Reels, e o Android bloqueia essas apps quando o saldo acaba. TypeScript sem framework (Vite) + Capacitor para o APK. Só ele a usa, num Android; a versão web é a mesma app sem bloqueio nem despertador.

Textos em português de Portugal, curtos e sem travessões. Sem APIs pagas. As fotos do físico ficam no telemóvel; só saem quando o Lucas as manda avaliar pela IA, depois do aviso, ou partilha o vídeo da evolução.

## Onde está cada coisa

Cinco áreas na barra (Hoje, Treino, Reels, Sono, Corpo). A Comida e o Progresso são separadores do Corpo (`bodyHead`), com os endereços de sempre (`#/food`, `#/progress`); Procurar e Definições abrem do Hoje. O Hoje mostra um só cartão conforme a hora: a noite dormida, o treino, os minutos ganhos, deitar (`nightNow`). Treinar tem um só caminho, `#/workout/<treino>`, com as dores e a lista; o voltar vai dar a `getOrigin()`. Cada função vive num só sítio; os outros ecrãs só apontam para lá. Uma área por ficheiro em `src/ui/`, e as peças comuns (cabeçalho, folha de edição, anular, calendário) em `shell.ts`. Tudo o que se regista tem de se poder corrigir, apagar e anular.

Visual: chão escuro, giz (`--acc`) para o que se toca, verde (`--ok`) só para o que está feito ou bem. A cor forte é a do disco de cada treino (`.k-push` vermelho, `.k-pull` azul, `.k-legs` amarelo, `.k-full` verde, `--k` e `--on`), e só aparece onde quer dizer esse treino. Ícones e abertura saem de `public/icon.svg` com `node scripts/icons.cjs`.

## O que não se vê no código

- **Apagar registos:** passa por `src/game/records.ts`, que deixa uma marca em `state.deleted`. Sem ela, a cópia na nuvem traz o registo de volta.
- **Dados guardados:** tudo o que se lê passa por `cleanState` (`src/game/clean.ts`), que tira os registos partidos; um campo novo em `State` que seja lista ou mapa entra lá. O original vai para `bombado.bad`.
- **Nuvem:** nada se envia antes de juntar o que lá está (`merged`, em `src/cloud/sync.ts`). Repor uma cópia deixa `bombado.force`, para mandar este telemóvel; sem isso a nuvem desfazia a reposição.
- **IA (Gemini):** a chave é do Lucas e vive só em `localStorage['bombado.gemini']`: nunca no estado, na nuvem, nas cópias, nos registos de erros ou no repo. A foto do corpo pede confirmação a cada envio. Sem chave, tudo tem alternativa. Os nomes dos modelos estão em `src/ai/gemini.ts` e a Google muda-os.
- **Código de barras:** lido no telemóvel (`src/pose/barcode.ts`, ZXing) e procurado no Open Food Facts (`src/data/product.ts`), que só recebe o número. Os valores são de voluntários: fichas impossíveis contam como vazias.
- **Alternar exercícios:** a ordem das séries sai de `sequence()` (`src/game/sequence.ts`), nunca de `items` em fila; o rascunho guarda `alternate` para continuar na série certa.
- **Pausa de 10 s antes dos reels:** é desenhada pelo serviço (`BlockOverlay.showPause`) e cala o som do telemóvel; qualquer caminho que a feche tem de passar por `hide()`, que o devolve.
- **Despertador:** escolher flexões ou frase cala logo o som por completo (volume 0) e dá um tempo contado para cumprir (`giveTime`); só volta a tocar se o tempo acabar, e cada rep ou letra certa dá mais 20 s. `WHY`, `WHY_MIN` e `WHY_DAYS` guardam porque tocou: aparece no ecrã do alarme e no Diagnóstico. Um alarme de uma vez cuja hora passou sem tocar desliga-se em `schedule()`; antes ficava para o dia seguinte. Nas férias os alarmes da semana calam-se (`Alarms.away`, com `awayRing` para tocarem na mesma).
- **Avisos no Hoje:** saem de `problemsOf()` (`src/native/health.ts`) e cada botão abre logo o sítio do Android que o resolve. Com as férias livres não se mostra o que só interessa ao bloqueio.
- **Soneca:** `Alarms.nap` toca como um teste (um botão chega) e deixa `napFrom`/`napAt`; quem regista é `settleNap()`, que limpa os dois para não contar duas vezes.
- **Modo foco:** `BlockerPrefs.focus` fecha tudo até uma hora, com saldo, fora de casa e nas férias. Só se cancela nos primeiros 2 min, e só abre com a emergência ou o desbloqueio de testes. Não conta como mudar o bloqueio (24 h).
- **Férias:** `state.away` tem `from` e `until`, e pode começar no futuro: usar `awayNow()`. Nesses dias os reels ficam livres, a não ser que ele ligue `away.block`; abri-los já hoje conta como mudar o bloqueio (24 h). O Android recebe as datas e `vacationFree`, e o tempo visto em dias livres não se mede.

- **WebView do Android:** não tem `speechSynthesis` nem outras APIs do Chrome. Um erro ao fechar a sessão já prendeu a app duas versões seguidas. Os scripts de teste apagam essa API de propósito.
- **Plugins do Capacitor:** nunca resolver uma Promise com um plugin (o Proxy responde a `then` e ela fica pendurada). Usar `plainPlugin()`, em `src/native/plugin.ts`, e `within()` à volta do que possa não responder.
- **Números do JavaScript para o Java:** chegam como `Integer`; `call.getLong()` devolve sempre o valor por defeito (deixou o saldo de minutos preso a 0 até à 1.3). Usar `getInt` ou `getDouble`.
- **Fila única dos plugins:** todas as chamadas do Capacitor passam pela mesma thread; uma presa bloqueia as outras. Por isso o despertador cala-se também por `window.BombadoAlarm` (`stopRinging()` em `src/native/alarm.ts`), que confirma com o Android antes de sair do ecrã. Calar vem sempre antes de festa, voz ou gravação.
- **Browser:** o serviço só ouve os browsers com a opção `web` ligada (`BlockerService.listen`) e lê a barra de endereço. Lá bloquear é voltar atrás, porque sair deixava o browser preso nessa página. O Robolectric não procura por id: os testes simulam `byId`.
- **Quando bloqueia:** o Wi-Fi manda. Rede de casa = casa; outra rede, ou Wi-Fi ligado sem rede = fora; só com o Wi-Fi desligado ou o nome escondido é que conta o horário de casa (`HomeNetwork.wifiSays`). Nas férias nunca há bloqueio à noite, e treinar dá minutos na mesma.
- **Treino do dia:** o que se propõe sai de `todayKind()`, que salta o treino cujo exercício principal está a descansar (ginásio, dores); `nextKind()` é só a rotação. `coach()` recebe o treino, para não falar do que ele não tem.
- **Treinos dele e desafio:** `state.routines` (`src/ui/own.ts`) corre com `kind: 'custom'`, sem mexer nos níveis, e só conta como treino do dia com 6 séries. O desafio de 1 minuto marca `SetLog.c`: tem recorde próprio (`challengeBest`) e nunca entra em `bests` nem nas comparações, porque pode ter pausas. O relógio dele só arranca com a calibração feita.
- **Procurar e Novidades:** uma função nova entra em `ITEMS` (`src/ui/search.ts`), com as palavras por que ele a procuraria. A linha de novidades no Hoje aparece quando `NOW` muda em `src/ui/news.ts`: mudar só quando houver algo que ele precise de encontrar.
- **Retrospetiva:** `src/game/recap.ts` faz as contas e `src/ui/recap.ts` os ecrãs. Só se oferece no Hoje na passagem de ano e nos primeiros 3 dias do mês. Peso e sono não vão na imagem partilhada.
- **Mochila:** no topo de uma escada o alvo troca-se por quilos (`slots[].kg`, `SetLog.w`). Reps com pesos diferentes nunca se comparam, e a mini-série e o teste do mês são sem peso. Só entram em `PACK` exercícios em que a mochila não tapa o corpo à câmara.
- **Escadas de exercícios:** `slots[].idx` fica guardado. Mudar a ordem de uma `chain` exige migração (ver `fixChains`).
- **Câmara:** o Lucas treina sempre de frente, câmara frontal, telemóvel na vertical e pouco espaço. Mãos, pés ou anca ficam muitas vezes tapados: a deteção não pode depender deles. `src/tests/camera.test.ts` projeta um corpo em 3D para cada exercício: um exercício novo tem de entrar lá.
- **Ecrã ligado:** `keepAwake()` (`src/native/awake.ts`) segura-o no aquecimento e no treino. No Android é a janela (`MainActivity.training`), porque a WebView pode recusar o wake lock sem avisar.
- **Sem ir ao telemóvel:** uma mão no ar (`HandRaise`) começa a série ou salta o descanso, e a série fecha sozinha 17 s depois da última rep. `GapCounter.early` conta quem começa antes de a calibração acabar.
- **Fase de testes:** `BlockerPrefs.TEST_PHASE` liga o desbloqueio de emergência sem limite. Só se tira quando o Lucas disser.
- **Saldo de minutos:** `maxBank` é um máximo a sério (`capBank`), aplicado ao abrir e no fim de cada treino. O que não coube vai em `Summary.lost` e tem de se ver, senão parece que o treino deu 0.
- **Treino interrompido:** o rascunho (`src/game/draft.ts`) só espera pela resposta no Hoje e durante 2 h. Em qualquer outro ecrã fecha-se logo, porque no de bloqueio os minutos fazem falta.
- **Testes sem DOM:** o que os testes importam não pode importar `src/ui/dom.ts`. É por isso que `refreshScreen` está em `src/ui/refresh.ts`.
- **Datas:** o histórico guarda ISO em UTC. Para saber o dia, usar `dayOf()` ou `dayKey()`, nunca cortar o texto.
- **Avisos e widget:** os lembretes de treino são datas soltas para três semanas (`trainReminders`), refeitas a cada gravação, para não tocarem num dia já treinado ou de férias. O widget leva o texto de sete dias e o Android escolhe o de hoje.
- **Assinatura do APK:** é a chave de debug deste PC (`~/.android/debug.keystore`). Gerado noutro sítio, o Android recusa instalar por cima.
- **Código nativo:** não há telemóvel ligado aqui e o emulador não arranca sem um controlador de sistema. `npm run test:android` corre o serviço de bloqueio e o despertador verdadeiros com o Android simulado (Robolectric); as horas vêm de `Now.ms()`, nunca de `System.currentTimeMillis()`. Permissões, marcas de telemóvel, câmara e som a sério ficam por testar: dizer ao Lucas.
- **Cada push para `main` publica** a versão web (GitHub Pages). O APK entrega-se à parte.

## Verificar

O Lucas pediu menos testes: em cada versão corre-se só o que cobre o que mudou, e tudo de três em três (o último completo foi na 2.17).

`npm test`, `npm run test:android`, `npx tsc --noEmit` e, com `npm run build` feito e `npx vite preview --port 4173 --strictPort` a correr, os scripts em `scripts/`: `modes.cjs` (minutos em cada modo e despertador, com flexões simuladas, e o plano do dia até ao saldo), `screens.cjs` (registos, férias, IA simulada e fotografia de todos os ecrãs), `resume.cjs` (continuar um treino, corrigir a série, alternar, férias), `hands.cjs` (mão no ar, série que fecha sozinha, ecrã ligado), `cloud.cjs` (conta com a nuvem simulada, repor, apagar tudo), `own.cjs` (montar um treino, o desafio de 1 minuto e as refeições guardadas), `buttons.cjs`, `photos.cjs`, `mock-native.cjs`, `scale.cjs` (dois anos de uso, dados estragados, telemóvel sem espaço), `a11y.cjs` (contraste, letra mínima de 12 px, alvos de toque), `figures.cjs` (fotografa os bonecos), `e2e.cjs` e `crawl.cjs` (todos os botões e exercícios; lento, aceita `botoes`, `exercicios` ou `desbloqueio`).

APK: `npm run android` com o JDK 21 em `JAVA_HOME`. A versão muda em `package.json`, `package-lock.json` e `android/app/build.gradle`.
