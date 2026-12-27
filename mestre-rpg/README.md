# mestre-rpg

RPG de texto com **Mestre de IA** e narrativa híbrida: campanhas escritas antes (botões ilimitados, sem custo de IA) + texto livre limitado, que a IA resolve e devolve para o roteiro.

- 🧭 Comece por aqui: [`docs/HISTORICO.md`](docs/HISTORICO.md) e [`docs/CONTINUAR.md`](docs/CONTINUAR.md)
- 📄 Documento de design: [`docs/GDD.md`](docs/GDD.md)
- 🎲 Motor: [`packages/engine/src`](packages/engine/src)
- 🗺️ Campanha de exemplo: [`content/campaigns/a-mina-silenciosa.json`](content/campaigns/a-mina-silenciosa.json)

## Rodar

```bash
npm install
npm run jogar                 # joga no terminal (Mestre local, sem custo)
npm run jogar -- --desbloquear   # libera classes/raças premium para testar
npm run jogar -- --continuar     # continua o último save
npm run validar               # valida todas as campanhas
npm run equilibrio            # simula lutas do acervo (cerca de 1 min)
npm run percursos [n]         # joga n partidas ao acaso por classe: duração, finais, lutas e cenas pouco vistas
npm run apk                   # monta dist/mestre-rpg-teste.apk (jogo inteiro no celular, sem servidor; ver tools/apk/montar.sh)
npm run regras                # atualiza as frases de regra do criador
npm test                      # testes (inclui estresse de 400 partidas)
```

Para usar uma IA de verdade no texto livre, defina **uma** das variáveis antes de jogar:

```bash
npm run jogo-ia                             # no navegador, com IA grátis (chave: ver tools/jogar-com-ia.sh)
OPENROUTER_API_KEY=... npm run jogar        # no terminal; OPENROUTER_MODEL=a,b troca a fila de modelos
GEMINI_API_KEY=...    npm run jogar   # opcional: GEMINI_MODEL=<nome do modelo>
ANTHROPIC_API_KEY=... npm run jogar   # opcional: ANTHROPIC_MODEL=<nome do modelo>
```

## Estrutura

```
packages/engine/src/
  types.ts            formato de campanha, estado do jogo, regras
  dice.ts             dados com semente (reproduzíveis)
  hero.ts             criação de herói, perícias, níveis
  engine.ts           cenas, opções, efeitos, testes
  combate.ts          turnos, iniciativa, habilidades, itens
  validate.ts         validador de campanha
  rules/              temas (fantasia-classica.ts; futuro: paranormal.ts)
  mestre/
    matcher.ts        degrau 1: encaixar texto livre numa opção
    cache.ts          respostas reaproveitadas (degrau 2)
    local.ts          Mestre sem IA, sempre disponível (degrau 4)
    prompt.ts         prompt com o estado estruturado (memória)
    protocol.ts       formato da resposta da IA + validação/limites
    providers.ts      Gemini, Claude e simulado
    freeText.ts       orquestra os 4 degraus
content/              catálogo de temas e campanhas (JSON)
cli/                  jogo no terminal e validador
```
