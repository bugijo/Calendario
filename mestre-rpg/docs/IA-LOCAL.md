# IA local (reserva do Mestre, desde 27/12/2026)

O jogo pergunta primeiro à IA grátis da internet. Se ela falha ou passa de 3 s, a IA do computador começa também, e vale a primeira resposta. Se nenhuma responder, entram as frases prontas.

| Medido na GTX 1650 SUPER (4 GB), 16 ações na taverna | Tucano 3 4B | Gemma 4 E4B |
|---|---|---|
| Respondeu | 16 de 16 | 16 de 16 |
| Tempo | 3 a 7 s | 3 a 6 s (15 s na primeira) |
| Segue a história | Não | Quase sempre |
| Situação | Reprovado | Em uso como reserva |

Internet e Gemma juntos, uma ação a cada 12 s: 16 de 16 pela IA, de 2,5 a 9,6 s (9 pela internet, 7 pelo Gemma).

- **Ligar:** `tools/jogar-com-ia.sh` (ou `npm run jogo-ia`) liga a reserva sozinho se os arquivos existirem. `SEM_IA_LOCAL=1` não liga. `IA_LOCAL_PASTA` muda a pasta.
- **Arquivos:** `~/.local/share/mestre-ia/` (fora do repositório). `gemma/` e `llama/` em uso; `modelo/` é o Tucano, sem uso.
- **Pedido curto** (`promptCurto` em `mestre/prompt.ts`): o jogo decide teste e efeitos, a IA só narra. As notas secretas não vão para ela.
- **Cena nova:** se o texto cita alguém que não está presente, pôr o id em `longe`. Sem isso, a IA faz a pessoa aparecer.

## Limites
- Repete gestos (balançar a cabeça) e inventa detalhes pequenos.
- Uma pessoa por vez (`-np 1`): serve para testar, não para lançamento.
- O computador precisa estar ligado, com uns 3 GB de vídeo livres.

## Treinar um modelo próprio
Adiado. A placa daqui não basta (QLoRA de 3B pede 3,5 GB livres, documentação do Unsloth lida em 27/12/2026). Seria em placa na nuvem, com exemplos de licença conferida.
