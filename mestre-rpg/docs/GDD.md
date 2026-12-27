# Documento de Design: RPG de Texto com Mestre de IA

> Nome provisório do projeto: **mestre-rpg**. Tema 1: Fantasia Clássica.
> Versão 0.1 (dezembro de 2026)

---

## 1. Visão

Um RPG de texto para celular em que você joga **campanhas escritas com cuidado**, com dados, ficha e escolhas que importam, e onde um **Mestre de IA** entra quando você quer fazer algo que o roteiro não previu.

**A diferença em relação aos concorrentes** (Master of Dungeon, AI Dungeon, Everweave):

| Problema deles | Nossa resposta |
|---|---|
| Poucas ações grátis por dia (≈20) | **Sem limite de jogadas**, nem nas ações prontas nem no texto livre. |
| O narrador esquece acordos | **Estado estruturado no banco** (acordos, relações, fatos), enviado à IA a cada jogada |
| A história não anda e fica repetitiva | **Roteiro com marcos.** A IA faz desvios curtos e devolve o jogador ao roteiro. |
| Bugs que travam ("continuar" não funciona) | **Ponto de salvamento a cada jogada, estado imutável, validador de campanha e teste de estresse** |
| Perdeu a conta ao reinstalar | **Login anônimo automático + vínculo com Google/Apple** oferecido desde cedo |
| Custo de IA alto, que obriga a cobrar por clique | **IA só onde é insubstituível** (texto livre), com 3 degraus de economia |

## 2. Pilares

1. **Fluido:** nunca esperar por IA para seguir a história. O botão é sempre instantâneo.
2. **Justo:** quem decide é o dado, não a IA. A chance aparece antes ("Furtividade +5 · 70%").
3. **Livre quando você quer:** escreva o que quiser. O Mestre responde dentro da história.
4. **Seu herói fica:** XP, itens, companheiros e reputação passam de uma campanha para outra.
5. **Grátis de verdade:** dá para jogar por semanas sem pagar. Quem paga ganha mais história, não menos espera.

## 3. Loop de jogo

```
 Cena (texto pronto) ──▶ Escolha
                          ├─ Botão (grátis, ilimitado) ──▶ [teste de dado?] ──▶ Consequência
                          ├─ Botão exclusivo de classe/raça ──▶ ...
                          └─ Texto livre (limitado) ──▶ MESTRE IA ──▶ desvio curto ──▶ volta ao roteiro
 Consequência ──▶ próxima cena / combate / final
 Final ──▶ XP, ouro, itens ──▶ herói evolui ──▶ próxima campanha
```

**Sessão típica:** uma campanha grátis leva de 20 a 40 minutos. Uma paga, de 2 a 5 horas, dividida em capítulos.

## 4. Regras (motor d20 simplificado, compatível com o SRD)

- **Atributos:** FOR, DES, CON, INT, SAB, CAR. Modificador = (valor − 10) ÷ 2.
- **Teste:** d20 + modificador + proficiência (+2 se treinado) ≥ CD. O 20 natural sempre passa e o 1 natural sempre falha.
- **CD de referência:** 8 fácil · 12 médio · 15 difícil · 18 muito difícil.
- **Falha não encerra a história:** ela muda o rumo (o guarda acorda, você é capturado...).
- **Combate:** por turnos, 100% local, sem IA. Ataque = d20 + atributo + proficiência contra a Defesa do alvo. Dano = dado da arma + atributo, e o crítico dobra o dado. Ações: atacar, poção, fugir (fugir pede um teste de Acrobacia CD 12). Perder a luta leva a uma cena de consequência, nunca a "game over".
- **Progressão:** XP por cena e por final. Níveis curtos no começo (a primeira campanha já sobe 1 nível).
- **Criação de herói:** distribuição padrão de atributos (sem rolagem: ninguém começa "azarado") + bônus da raça + perícias da classe e da raça.

## 5. Conteúdo

### 5.1 Classes e raças

| | Grátis | Premium (desbloqueio) |
|---|---|---|
| Classes | Guerreiro, Ladino, Mago, Clérigo | Bruxo, Paladino, Patrulheiro, Bardo |
| Raças | Humano, Anão, Elfo, Halfling | Draconato, Tiefling, Meio-Orc (+ raças originais nossas) |

**Como o premium vale a pena sem custar IA:** cada campanha tem **opções exclusivas escritas antes** para classes e raças (`[Bardo] Cantar para acalmar os goblins`, `[Anão] Ler as runas`). Na tela, quem não tem a classe vê a opção **com cadeado**, e isso funciona como vitrine. O conteúdo já está pronto, então o custo de IA é zero.

### 5.2 Campanhas

| | Grátis | Paga |
|---|---|---|
| Duração | 20–40 min | 2–5 h, em capítulos |
| Cenas | 15–25 | 60–150 |
| Finais | 3–4 | 5+ e consequências entre capítulos |
| Texto livre | Em cenas-chave | Em quase todas as cenas, com notas do Mestre mais ricas |
| Extras | n/a | Arte por capítulo, companheiro exclusivo, item lendário, chefe |

**Lançamento:** campanha tutorial + 3 grátis + 1 paga. Depois, **1 grátis e 1 paga por mês** (as grátis trazem jogadores de volta, as pagas trazem receita).

### 5.3 Formato de campanha
Arquivo JSON (`content/campaigns/*.json`), com tipos em `packages/engine/src/types.ts`. Cada cena tem texto, opções (com testes, requisitos e efeitos), combate opcional, final opcional e **configuração de texto livre**:

```json
"freeText": {
  "dmNotes": "Segredos e fatos que a IA precisa saber (o jogador não vê).",
  "returnTo": ["cena-a", "cena-b"]
}
```

**Validador obrigatório antes de publicar** (`npm run validar`). Ele pega: cena inexistente, beco sem saída, cena onde todas as opções têm requisito (jogador preso), perícia/item/NPC com nome errado, cena inalcançável e loop sem caminho até um final.

**Fluxo de criação:** roteiro em tópicos → a IA rascunha as cenas no formato JSON (custo único) → revisão humana → validador → teste de estresse → publicação.

**Inimigo com sopro** (dragão, cão infernal, quimera): `"sopro": { "tipo": "fogo", "dano": "2d4", "cd": 12 }`. Tipos: fogo, gelo, raio, veneno, acido, sombra. Não olha a Defesa; o validador confere tipo, dado e CD.

### 5.4 Acervo de regras (tudo que tem desenho tem ficha)

`packages/engine/src/rules/fantasia-acervo.ts`: 107 monstros, 92 armas, 32 peças de mão esquerda, 60 armaduras e 18 itens de combate, com o mesmo id da arte. A campanha só cita: `"grakk": { "base": "goblin-chefe", "name": "Grakk", "hp": 15 }` (o que vier escrito vence a ficha).

| Peça | Regra |
|---|---|
| Monstro | nível 1 a 8 e papel (comum, bruto, ágil, couraça, mágico) dão os números; família dá fraqueza (x1,5) e resistência (metade) |
| Arma | leve acerta mais; machado e pesada batem mais e erram mais; as de esmagar furam Defesa alta; haste dá +1 de Defesa; duas mãos anula o escudo |
| Quem usa magia | o dano é o da classe; cajado e varinha mudam o tipo e dão bônus |
| Escudo | +1 de Defesa; os pesados +2 e -1 no acerto; instrumento e orbe dão +1 no acerto só à classe certa |
| Arma especial | item da campanha com `"arma": "<id>", "bonus": 2`; sem o item, a peça vale o comum |
| Item | `uso`: cura, dano (um ou todos) ou efeito por rodadas; gasta a vez |

**Item novo:** desenho na biblioteca + uma linha na tabela + `npm run regras` (frase do criador). O teste `acervo.test.ts` falha se faltar regra ou desenho.

**Cena que lembra** (`variacoes`): parágrafos extras que só aparecem se a condição valer. **Resultado que desvia** (`desvios`): a primeira condição verdadeira troca o destino; é assim que a cena `saida` escolhe entre os finais. O validador confere os dois.

**Fim de partida:** `view.ending.resumo` traz números, promessas e opiniões. Recomeçar (`POST /partidas/:campanha/recomecar`) usa o mesmo herói no nível 1, com o visual em que foi criado.

**Equilíbrio** (`npm run equilibrio`, medido em 26/12/2026, 400 lutas por caso, herói do mesmo nível, sozinho e sem poção): vitória média de 91% no nível 1, 88% no 2, 79% no 3, 75% no 4, 79% no 5, 74% no 6, 34% no 7 e 5% no 8. Os níveis 7 e 8 são chefes: com armadura +3, arma +2 e quatro poções fortes, sobe para 63% a 100%. O herói vai só até o nível 6.

**Combate por turnos, habilidades e nível** (27/12/2026, `combate.ts`, `rules/fantasia-habilidades.ts`): iniciativa no começo da luta, alvo à escolha, uma habilidade inicial por classe e outra a cada nível, com usos que voltam a cada luta. Níveis em 40, 120, 240, 400 e 600 XP; cada um dá +2 num atributo e uma habilidade.
Medido com 300 partidas por classe, jogador simulado que usa as habilidades (`npm run percursos`): nível 3,5 no fim, 3,3 a 3,8 lutas por partida, 80% de vitória contra Grakk e 88% contra a Guardiã (PV de 30 para 42).
As porcentagens de 26/12 acima são de antes das habilidades. Remedido com 200 lutas por monstro: média de 93% a 98% nos níveis 1 a 6. **Os monstros fora da Mina ficaram fáceis demais e precisam de novo ajuste antes da próxima campanha.**

## 6. O Mestre de IA

### 6.1 Os 4 degraus do texto livre (sem limite de jogadas, em todas as cenas)
1. **Encaixar** (local, grátis): se o que o jogador escreveu equivale a uma opção existente, ela é executada. Hoje usa palavras e radicais; em produção, pode usar embeddings.
2. **Reaproveitar** (cache): mesma cena + mesma intenção + mesmo estado relevante → resposta já gerada. O prompt proíbe usar o nome do herói na narração para permitir esse reaproveitamento.
3. **Improvisar** (IA): gera a resposta e pode levar o jogador a uma das cenas de `returnTo`.
4. **Mestre local** (`mestre/local.ts`): sem IA, com erro dela ou com o teto de gasto do dia atingido, responde com frases prontas e teste de perícia. O jogador nunca é barrado. Limite: reconhece o tipo da ação por palavras-chave, não os detalhes.

Em luta, o texto vira a ação mais parecida (habilidade, item, fuga ou ataque).

### 6.2 Regras que a IA segue (e que o motor confere)
- A IA **não decide** sucesso: ela pede teste (perícia + CD) e escreve **sucesso e falha numa chamada só**. O motor rola.
- **Validação de tudo que volta:** cena de retorno fora da lista vira "ficar"; relação limitada a ±10; ouro de −10 a +5; PV de −4 a 0 (a IA não cura); flags só as listadas em `aiAllowedFlags`; itens só podem ser **gastos**, nunca criados; NPC precisa existir; narração com limite de tamanho.
- **Sem prêmio infinito:** XP e relação do Mestre local só nas 2 primeiras ações livres de cada visita à cena; ouro da IA também. As jogadas continuam livres.
- **Erro da IA não aparece para o jogador:** são 2 tentativas e depois responde o Mestre local.

### 6.3 Memória (a correção do "narrador esquece")
A cada jogada o prompt leva: ficha do herói, inventário, **acordos ativos/cumpridos/quebrados**, **relação com cada NPC (−100 a +100)**, fatos que já aconteceram (flags), cena atual + notas secretas do Mestre e só os 6 últimos acontecimentos. A memória fica no **banco**, não no histórico do chat, então não se perde e o custo por chamada não cresce.

### 6.4 Provedores (trocáveis)
- **Fase 1:** API barata (linha Flash do Gemini ou Haiku do Claude). Já implementado: `GeminiProvider`, `AnthropicProvider` e `MockProvider` (simulado, para testes).
- **Fase 2:** modelo próprio (7–14B) treinado só para mestrar, usando as boas narrações da fase 1 (com consentimento nos termos de uso). Só vale quando o volume tornar a GPU fixa mais barata que a API. Ponto de atenção: modelos pequenos são mais fracos em português, então é preciso medir antes de trocar.
- **Regra de ouro:** a chave da IA mora **só no servidor**.

## 7. Economia e monetização

### 7.1 O que é grátis e o que é pago

| Item | Grátis | Pago (sugestão de preço, a validar) |
|---|---|---|
| Ações rápidas | Ilimitadas | n/a |
| Texto livre | Ilimitado | n/a |
| Campanhas | Tutorial + curtas | R$ 9,90 a R$ 19,90 cada; pacote de temporada com desconto |
| Classes/raças premium | 4 + 4 | R$ 7,90 cada ou R$ 24,90 o pacote |
| Ações especiais (refazer uma rolagem, "Intervenção divina") | 1 por campanha | Pacotes pequenos |
| Retrato do herói (IA) | 1 | Novas versões e estilos |
| Assinatura "Aventureiro" (opcional, depois) | n/a | Mestre com IA melhor + 1 campanha paga por mês |

**Ordem de compra esperada:** jogador experimenta → termina 2 ou 3 campanhas grátis → gosta do herói → compra uma campanha ou uma classe.

### 7.2 Controle de custo (não pagar para os outros jogarem)
- Gasto de IA contado **no servidor**. Decisão de 27/12/2026: o teto protege o caixa, não limita o jogador; ao atingir, entra o Mestre local.
- **Teto de gasto de IA por usuário por dia**, mesmo para quem pagou (proteção contra bug e abuso).
- Limite de 400 caracteres na entrada e de tamanho na resposta.
- Combate e botões **nunca** chamam IA.
- Encaixe e cache cortam boa parte das chamadas.
- **Fórmula de custo mensal** (preencher com os preços da API no dia):
  `custo = jogadores_ativos × textos_livres_por_dia × (1 − taxa_encaixe − taxa_cache) × custo_por_chamada × 30`
  Uma chamada típica gasta ~3 mil tokens de entrada + ~400 de saída. Num modelo barato, isso dá frações de centavo de dólar.
- **Alerta automático** se o custo diário passar de um limite definido.

### 7.3 Imagens
- **Arte de campanha, cenas e retratos-base:** criadas **durante o desenvolvimento** (o plano pago do Gemini serve aqui). Custo zero por jogador.
- **Retrato do herói no app:** padrão = **montado com peças prontas** (raça + classe + cabelo + cor). Retrato gerado por IA = 1 grátis, e os outros pagos. No servidor, isso usa a **API** de imagens (cobrada por imagem). A assinatura de consumidor não pode atender os usuários do app.
- Definir **um estilo de arte único** antes de produzir (guia de estilo com paleta, traço e iluminação) para tudo ficar consistente.

## 8. Retenção
- **Primeiros 5 minutos:** herói pronto em 3 toques, a primeira cena já tem um teste de dado e uma escolha com consequência, e o texto livre é apresentado logo na primeira cena.
- **Herói persistente:** nível, itens, companheiros e títulos ("Herói de Pedravale") passam entre campanhas.
- **Estalagem (base):** baú entre heróis, ferreiro, companheiros.
- **Eventos sazonais** com recompensas cosméticas (o concorrente faz isso bem).
- **Notificações com moderação:** "campanha nova".
- **Depois:** companheiros com cenas pessoais, relacionamentos, cooperativo assíncrono (até 4 jogadores, rodadas que esperam todos).

## 9. Vários temas (fantasia → paranormal → ...)
O motor não sabe o que é "fantasia". Tudo que é temático fica num **Ruleset** (`packages/engine/src/rules/`): atributos, perícias, classes e raças. Um tema novo = **um arquivo de regras + campanhas + arte**. Exemplo para o paranormal: atributos com "Sanidade", perícias como "Ocultismo" e "Tecnologia", classes como "Investigador" e "Médium", e um efeito novo de "estresse". O motor, o Mestre de IA, a loja e o app continuam os mesmos.

## 10. Arquitetura técnica

```
 App (React Native + Expo, TypeScript)
   └─ usa o MESMO pacote do motor (packages/engine) para jogar offline/instantâneo
 Servidor (Supabase: login, Postgres, Edge Functions em TypeScript)
   ├─ save do jogo (estado JSON por herói/campanha, a cada jogada)
   ├─ teto de gasto de IA, compras (Google Play Billing / App Store)
   ├─ Mestre de IA (Edge Function → provedor de IA); cache em tabela
   └─ conferência de rolagens (dados com semente: dá para reproduzir qualquer jogada)
 Conteúdo: campanhas JSON + arte, baixadas pelo app (atualiza sem nova versão na loja)
```

- **Por que TypeScript em tudo:** o mesmo código de regras roda no celular (resposta instantânea) e no servidor (confere, evita trapaça).
- **Anti-trapaça:** botões podem rodar no app; texto livre, compras e recompensas são sempre decididos no servidor.
- **Salvar:** estado imutável. Cada jogada gera um estado novo, e se algo falhar, o anterior continua salvo. Isso evita de vez o bug do "continuar" que trava.

## 11. Jurídico
- Usar só o **SRD 5.1/5.2** (licença CC-BY-4.0), com o crédito exigido nos créditos do app.
- **Proibido:** o nome "Dungeons & Dragons", cenários oficiais e criaturas/raças fora do SRD. Raças extras = criação nossa.
- Compras digitais: obrigatoriamente pelo sistema da loja (Google Play Billing / App Store).
- LGPD: termos e política de privacidade; consentimento para usar textos dos jogadores em melhoria de modelo; exclusão de conta pelo app.
- Classificação etária: a IA tem regra de tom (sem conteúdo explícito) e o servidor aplica filtro de moderação no texto livre.

## 12. Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Custo de IA explodir | Teto por usuário, alerta de custo, encaixe + cache, combate sem IA |
| Qualidade da IA em PT-BR | Medir na fase 1, guardar bons exemplos, escolher o modelo pela qualidade em PT |
| Pouco conteúdo (campanha escrita dá trabalho) | Pipeline com IA rascunhando + validador; campanhas grátis curtas |
| Jogador "quebrar" a história pelo texto livre | Validação de efeitos, `returnTo`, flags permitidas |
| Bugs de progresso | Validador, teste de estresse, estado imutável, save por jogada |

## 13. Roadmap

| Fase | Entrega | Status |
|---|---|---|
| 0 | Motor + formato de campanha + validador + Mestre de IA (3 degraus) + campanha de exemplo + jogo no terminal + testes | ✅ feito |
| 1 | App Expo jogável offline com a campanha de exemplo (telas: herói, cena, combate, ficha, acordos) | próximo |
| 2 | Supabase: login anônimo, save na nuvem, teto de IA no servidor, Edge Function do Mestre com IA real | |
| 3 | Guia de arte + retratos por peças + arte da campanha | |
| 4 | Loja (campanha paga, classes/raças) | |
| 5 | Campanha tutorial + 3 grátis + 1 paga → teste fechado (beta) | |
| 6 | Lançamento; depois companheiros, cooperativo assíncrono e o tema 2 (paranormal) | |

## 14. Métricas para acompanhar
Retenção D1/D7/D30 · campanhas grátis concluídas por jogador · % que usa texto livre · taxa de encaixe e de cache · custo de IA por usuário ativo por dia · conversão (primeira compra) · receita por usuário ativo · avaliações na loja.
