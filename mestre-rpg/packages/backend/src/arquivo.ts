/**
 * SaveStore em disco: uma gravação por usuário e campanha, em JSON.
 * Sobrevive a reinício do processo (o `MemorySaveStore` não sobrevive).
 *
 * Garantias:
 * - Escrita atômica: grava num arquivo temporário e troca com rename. Queda no meio não corrompe a partida anterior.
 * - Controle otimista igual ao da memória: `write` só grava se a versão atual for a esperada.
 * - Filas por chave: dentro do processo, duas gravações da mesma partida não se intercalam.
 * - Arquivo corrompido NÃO é ignorado: `load` lança erro, para não sobrescrever uma partida por engano.
 *
 * Limite: é um único processo. Duas instâncias do backend apontando para o mesmo diretório não se coordenam.
 */
import { mkdirSync } from "node:fs";
import { readFile, rename, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import type { GameState } from "../../engine/src/index.ts";
import { ConflictError, type SaveRecord, type SaveStore } from "./store.ts";

export class FileSaveStore implements SaveStore {
  private filas = new Map<string, Promise<unknown>>();

  constructor(private dir: string) {
    mkdirSync(dir, { recursive: true });
  }

  private chave(userId: string, campaignId: string) {
    return `${userId}::${campaignId}`;
  }

  /** Nome de arquivo seguro: codifica tudo, então nenhum id escapa do diretório. */
  private caminho(userId: string, campaignId: string) {
    return join(this.dir, `${encodeURIComponent(userId)}__${encodeURIComponent(campaignId)}.json`);
  }

  /** Executa `tarefa` depois das anteriores da mesma chave. */
  private naFila<T>(chave: string, tarefa: () => Promise<T>): Promise<T> {
    const anterior = this.filas.get(chave) ?? Promise.resolve();
    const atual = anterior.then(tarefa, tarefa);
    // A fila continua mesmo se esta tarefa falhar.
    const guarda = atual.catch(() => undefined);
    this.filas.set(chave, guarda);
    void guarda.then(() => {
      if (this.filas.get(chave) === guarda) this.filas.delete(chave);
    });
    return atual;
  }

  private async ler(userId: string, campaignId: string): Promise<SaveRecord | undefined> {
    let texto: string;
    try {
      texto = await readFile(this.caminho(userId, campaignId), "utf8");
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw erro;
    }
    // Sem try aqui de propósito: JSON inválido deve estourar, não virar "sem partida".
    return JSON.parse(texto) as SaveRecord;
  }

  async load(userId: string, campaignId: string) {
    return this.naFila(this.chave(userId, campaignId), () => this.ler(userId, campaignId));
  }

  async write(userId: string, campaignId: string, expectedVersion: number, state: GameState) {
    return this.naFila(this.chave(userId, campaignId), async () => {
      const atual = (await this.ler(userId, campaignId))?.version ?? 0;
      if (atual !== expectedVersion) throw new ConflictError(atual);
      const proxima = atual + 1;
      const registro: SaveRecord = { userId, campaignId, version: proxima, state };
      const destino = this.caminho(userId, campaignId);
      const temporario = `${destino}.tmp`;
      try {
        await writeFile(temporario, JSON.stringify(registro), { encoding: "utf8", flag: "w" });
        await rename(temporario, destino);
      } catch (erro) {
        await unlink(temporario).catch(() => undefined);
        throw erro;
      }
      return proxima;
    });
  }
}
