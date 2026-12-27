# Histórico do projeto (tudo o que foi conversado e decidido)

> Este arquivo resume, em ordem, a conversa que deu origem ao projeto (sessão na nuvem, dezembro de 2026).
> A partir daqui, o projeto continua em sessões locais no PC do usuário.
> Ordem de leitura sugerida: este arquivo → `CONTINUAR.md` → `GDD.md` → `ARTE-teste-de-estilo.md`.

---

## 1. Ponto de partida: análise do Master of Dungeon

O usuário mandou o link do app **"Master of Dungeon: AI Text RPG"** (Bitforge Sp. z o.o., Polônia,
`com.bitforge.mastersofdungeon`) e pediu para analisar o app, os concorrentes e pensar nos funcionamentos.
Ele também baixou e testou o app.

**Dados (dezembro de 2026):** mais de 10 mil downloads, nota 4,3 (≈1,1 mil avaliações), Android, iOS e Windows.
Grátis com anúncios e compras. Site: masterofdungeon.com.

**Como o Master of Dungeon funciona:**
- **Turno em 3 partes:** o Mestre (IA) descreve a cena → o jogador toca numa ação sugerida (3 ou 4) ou escreve
  a própria → as regras resolvem e a IA narra a consequência.
- **Regras calculadas pelo jogo e IA só narrando:** d20 + perícia contra uma CD definida pelo Mestre.
  Falha muda a história, não encerra. Ações simples não pedem rolagem.
- **Combate:** por iniciativa e em turnos. Na sua vez: ataque, habilidade ou item.
- **Herói persistente:** 6 classes (Guerreiro, Ladino, Paladino, Monge, Bruxo, Mago) e raças. XP, itens e
  habilidades passam entre aventuras. NPCs lembram do que você fez. O Bruxo tem um medidor de favor com o patrono.
- **Extras:** companheiros domáveis (5 raridades, agem no combate), ferreiro (bônus de acerto), baú na estalagem
  (troca itens entre heróis), dia/noite e clima, eventos sazonais com trilha de recompensas, aventuras criadas
  pelos jogadores, 30 idiomas.
- **Cooperativo assíncrono:** até 4 jogadores por link. A rodada fica aberta até todos agirem ou o tempo acabar.
- **Monetização:** limite diário de ações grátis (cerca de 20), com pacotes e plano Pro.

**Reclamações dos jogadores (avaliações na loja):**
- Poucas ações grátis por dia (a queixa principal).
- O narrador esquece acordos, fica repetitivo e a história não anda.
- Bug: o botão "continuar aventura" travou depois de uma batalha.
- Conta perdida ao reinstalar o app.
- Pedidos: relacionamentos com NPCs, criação de magia mais rápida, pacto do Bruxo mais equilibrado, voz narrada.

**Concorrentes e parecidos:**
- **Com IA:** AI Dungeon (liberdade total, sem regras, só em inglês), Everweave (cobra por mensagem),
  AI Game Master (fichas e assinatura), Friends & Fables (foco em grupo, Discord/web), AI Realm e Hidden Door.
- **Sem IA:** Book of Heroes, Endor Desperta, Duels RPG, OneBit Adventure.
- Os preços dos concorrentes vieram da página comparativa da própria Bitforge (fonte parcial).

**Lições tiradas:**
1. Regras calculadas pelo código e IA só narrando = jogo justo, com menos espaço para a IA inventar.
2. Ações sugeridas + texto livre = jogo rápido no celular.
3. Estado estruturado fora da IA (acordos, relações, inventário no banco) resolve o "narrador esquece".
4. É preciso um "diretor" de ritmo (marcos de história) para a trama andar.
5. Cobrar por ação é o ponto fraco do concorrente.
6. Brechas: relacionamentos, voz, mapa visual, campanhas longas com arco fechado.

## 2. A ideia do usuário (o que ele quer construir)

Resumo do que o usuário pediu, com as palavras dele traduzidas em decisões:
- Criar **a própria versão, melhorada**, com um pouco mais de liberdade.
- **Não ganhar dinheiro com quantidade de ações.** Vender **campanhas**: a pessoa entra na campanha e faz coisas dentro dela.
- **Ações normais** (prontas) + **texto livre com limite de caracteres** + **ações especiais** (vendidas ou limitadas).
- Jogo **fluido**: quem baixa para testar não pode ficar travado em 20 ações por dia. É preciso **dar tempo
  para criar vínculo**: campanhas grátis (menores e mais rápidas) para a pessoa gostar, pegar familiaridade e
  só então comprar uma campanha melhor.
- **Economizar IA nas campanhas:** respostas prontas com ramificações ("se fizer isso, acontece aquilo"),
  com a história praticamente pré-pronta.
- **Texto livre** com limite diário (10–20). A IA analisa a história e o que o jogador escreveu, faz o papel de
  mestre, responde e **devolve o jogador para dentro da história**, direcionando para as ações rápidas de novo.
- Poder **comprar mais texto livre** ou ganhar **1 assistindo anúncio** (escolha do jogador).
- **Personagens prontos grátis** (como no concorrente) + criação de personagem com peças prontas, e a IA gera a
  imagem do personagem.
- **Algumas classes e raças pagas** (o D&D 5e tem muitas raças). Raça/classe diferente pode mudar a história e
  exigir mais IA.
- **Imagens com o Gemini** (o usuário tem plano pago e citou o modelo de imagem mais novo do Gemini).
- Ideia de **rodar uma IA própria** numa GPU de muita memória, pequena e treinada só para mestrar, em alguns idiomas.
- Resolver as reclamações dos concorrentes, sem bugs, mais completo, economizando e dando autonomia, sem
  **gastar dinheiro à toa** pagando para os outros jogarem.

## 3. Recomendações dadas (e aceitas)

- **Narrativa híbrida:** cada campanha é um mapa de cenas escrito antes (com ajuda de IA, custo único).
  Botões = zero de IA e ilimitados. Opções exclusivas de classe/raça também são escritas antes, então o
  conteúdo premium não custa IA (e aparece com cadeado para quem não tem: vitrine).
- **Texto livre em 3 degraus:** (1) encaixar numa opção existente: grátis e sem gastar crédito;
  (2) reaproveitar do cache: outro jogador já fez algo igual no mesmo ponto; (3) improvisar com a IA, que
  devolve ao roteiro com limite de trocas por cena.
- **A IA nunca decide fatos:** pede teste e escreve sucesso e falha numa chamada só. O motor rola e valida tudo
  (não pode pular para o final, criar itens nem dar muito ouro).
- **Economia sugerida:** campanhas grátis curtas (20–40 min) e pagas longas (2–5 h); texto livre 15/dia,
  até 200 caracteres; +1 por anúncio até 5/dia; ações especiais 1 por campanha; 1 retrato de IA grátis.
  Preços sugeridos (a validar) estão no GDD, seção 7.
- **Proteções de custo:** cotas no servidor, teto de gasto de IA por usuário por dia, combate sem IA,
  alerta de custo, fórmula de custo no GDD.
- **Correções das falhas do concorrente:** save a cada jogada, estado imutável, login anônimo + vínculo
  com Google/Apple, medidor de relação com NPCs.

## 4. Alertas importantes já explicados ao usuário

- **Gemini: plano pago ≠ API.** O plano do app serve para criar a arte DURANTE o desenvolvimento.
  Gerar imagens para jogadores dentro do app exige a **API** (cobrada por imagem), porque a assinatura de
  consumidor não pode atender usuários de um app. Por isso: retrato padrão montado com peças prontas
  (custo zero) e retrato gerado por IA só 1 grátis.
- **IA própria:** serviços tipo Colab não servem para manter um jogo no ar (caem, têm limite de sessão e os
  termos não permitem). GPU alugada 24 h custa um valor fixo alto. Caminho: começar com API barata, guardar
  boas narrações (com consentimento), e treinar um modelo pequeno quando o volume justificar. Modelos pequenos
  costumam ser mais fracos em português, então é preciso medir.
- **Jurídico:** usar só o SRD 5.1/5.2 (CC-BY-4.0, com crédito). Proibido usar o nome "Dungeons & Dragons",
  cenários oficiais e criaturas/raças fora do SRD. Raças extras pagas = criação nossa.
  Compras digitais obrigatoriamente pelo Google Play Billing / App Store. LGPD.
- **O conector "Gemini" que apareceu na sessão da nuvem era da corretora de cripto Gemini**, não do Google.
- **A sessão na nuvem não conseguia usar o PC do usuário** (giovanni-A520WPC aparecia, mas as pastas estavam
  indisponíveis para sessões na nuvem). Por isso o projeto passou a continuar numa **sessão local no PC**.

## 5. Decisões tomadas pelo usuário

| Assunto | Decisão |
|---|---|
| Tecnologia | "Você decide." → **TypeScript em tudo; app React Native (Expo); servidor Supabase**; motor compartilhado entre app e servidor |
| Tema | **Fantasia clássica** primeiro. Se der certo, outros temas (ex.: **paranormal**) seguindo o mesmo padrão, só trocando temas e histórias |
| IA para testes | **OpenRouter com modelo grátis** |
| Arte | Escolher o **estilo primeiro**. Gerar no **Gemini pelo navegador**, como num projeto anterior: o Claude abre o Gemini, pede as imagens, clica em baixar (salva sozinho em Downloads, sem travar) e depois organiza as pastas |
| Onde continuar | **Sessão local no PC do usuário**, a partir de agora só por lá |

## 6. O que já foi construído (pasta `mestre-rpg/`)

- `docs/GDD.md`: documento de design completo (pilares, loop, regras, conteúdo, Mestre de IA, economia,
  imagens, retenção, multi-tema, arquitetura, jurídico, riscos, roadmap, métricas).
- `docs/ARTE-teste-de-estilo.md`: 4 estilos × 3 temas com prompts prontos e critérios de escolha.
- **Motor** (`packages/engine/src`): tipos e formato de campanha; dados com semente; criação de herói;
  cenas/opções/efeitos/testes/combate; validador de campanha; regras da fantasia clássica (4 classes e 4 raças
  grátis, 4 + 3 premium).
- **Mestre de IA** (`packages/engine/src/mestre`): encaixe, cache, prompt com estado estruturado, validação
  e limites da resposta, cota diária com anúncios, provedores OpenRouter / Gemini / Claude / simulado.
- **Campanha grátis "A Mina Silenciosa"**: 16 cenas, 4 finais, acordo com a Marta, opções exclusivas de
  Bardo, Anão, Halfling, Clérigo/Paladino e Mago/Bruxo.
- **Jogo no terminal** (`npm run jogar`) e validador (`npm run validar`).
- **18 testes passando**, incluindo um estresse com 400 partidas aleatórias que nunca travam e alcançam os 4 finais.
- Correção feita durante os testes: o dano agora soma o modificador do atributo (antes saía baixo demais).

**Ainda NÃO testado/feito:** chamadas reais às IAs (falta chave), app no celular, servidor, loja, arte.

## 7. Estilo de arte (em aberto: a escolher)

| | Estilo | Observação |
|---|---|---|
| A | Pintura digital de fantasia sombria | Premium, mas comum e difícil de manter consistente |
| B | Tinta e aquarela de livro de histórias | Combina com jogo de texto, diferente dos concorrentes |
| C | Gravura P&B com uma cor de destaque | Único, mas pode parecer sério demais |
| E ⭐ | Graphic novel com cel-shading | Recomendado: legível no celular, consistente, serve para retratos por peças e para o paranormal |

Alternativas citadas: pixel art 16-bit e anime.

## 8. Próximos passos (em ordem)
1. **Teste de estilo:** gerar as 12 imagens no Gemini, organizar em `content/art/teste-estilo/`, montar a
   comparação lado a lado e o usuário escolhe.
2. **Guia de arte** fixo + lista de imagens da campanha 1 + pastas (ver o fim da ficha de arte).
3. **Testar o Mestre com o OpenRouter** (a chave vai numa variável de ambiente, nunca no chat).
4. **Fase 1 do roadmap:** app Expo jogável offline com a campanha de exemplo.
5. Seguir o roadmap do GDD (servidor, loja, campanhas de lançamento, beta).

## 9. Sugestão pendente
Mudar o jogo para um **repositório próprio**. Hoje ele está dentro do repositório do calendário
(`bugijo/calendario`, branch `claude/intelligent-newton-qwspe6`, pasta `mestre-rpg/`). O usuário ainda não respondeu.

## 10. Jogabilidade nova (27/12/2026)
O usuário jogou com o jogo de referência, viu a parada por falta de ações e decidiu: **"não limita jogadas"**. A cota diária, os bônus, o anúncio e o limite por cena, combinados antes neste histórico, deixaram de valer. No mesmo dia entraram tela cheia, dado na tela, combate por turnos com habilidades e subida de nível com escolha.
