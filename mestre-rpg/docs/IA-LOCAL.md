# IA local (testada em 27/12/2026, desligada por padrão)

**Resultado:** o Tucano 3 4B responde sempre e rápido, mas quebra a história. Não entrou na fila do jogo.

| Medido na GTX 1650 SUPER (4 GB), 16 ações na taverna | Resultado |
|---|---|
| Respondeu | 16 de 16 nas 3 rodadas |
| Tempo | 3 a 7 s (pedido curto); 5 a 17 s (pedido dos modelos grandes) |
| Memória de vídeo | cerca de 2 GB |
| Coerência | Ruim: Tomé (perdido na mina) sentado na taverna, "ele está morto", dois Brunos na cena |

- **Pedido curto** (`promptCurto` em `mestre/prompt.ts`): o jogo decide o teste e a IA só narra. Resolveu ações impossíveis (voar) e segredos da campanha, não a coerência.
- **Limite conhecido:** a lista PESSOAS usa nomes citados no texto da cena, então inclui quem só foi mencionado. Marcar presença na campanha ajudaria.
- **Arquivos:** `~/.local/share/mestre-ia/` (2,4 GB, fora do repositório). Apagar a pasta desfaz tudo.

## Ligar para testar
```bash
cd ~/.local/share/mestre-ia/llama/llama-b13735 && ./llama-server -m ../../modelo/tucano3-4b-q4.gguf --host 127.0.0.1 --port 8796 -c 4096 -np 1 -fa on -ctk q8_0 -ctv q8_0 --offline
```
Em outro terminal, no projeto: `IA_LOCAL_URL=http://127.0.0.1:8796 npm run jogo-ia`.

## Treinar um modelo próprio
- Placa daqui não basta: QLoRA de 3B pede no mínimo 3,5 GB livres (documentação do Unsloth, lida em 27/12/2026). Seria em placa na nuvem.
- Antes: juntar jogadas boas e conferir a licença de cada modelo que gerou as respostas.
