import type { Acervo, ArmaDef, EnemyDef, EscudoDef, ItemDef, TipoDano, TipoDeSopro } from "../types.ts";

/**
 * Acervo da Fantasia Clássica: a regra de cada peça que tem desenho em content/art/biblioteca (mesmos ids).
 * A campanha usa com `"base": "<id>"` e troca só o que quiser (nome, vida...).
 * Os números dos monstros saem de NIVEL e PAPEL; quem calibra é `npm run equilibrio`.
 */

// ───────────────────────── Monstros ─────────────────────────

/** Por nível do monstro: vida, Defesa, acerto e dano. Medida: `npm run equilibrio`. Nível 1 e 2 é fraco de propósito (vem em grupo); 7 e 8 é chefe, pede poção e equipamento. */
const NIVEL: Record<number, [vida: number, defesa: number, acerto: number, dano: string]> = {
  1: [15, 12, 4, "1d6+1"],
  2: [21, 12, 5, "1d8+1"],
  3: [25, 13, 5, "1d10+1"],
  4: [30, 13, 6, "1d10+1"],
  5: [34, 13, 6, "2d6"],
  6: [38, 14, 5, "2d6"],
  7: [52, 14, 7, "2d6+1"],
  8: [64, 15, 7, "2d8+1"],
};

/** Papel: vida (x), Defesa (+), acerto (+), dano (+). */
const PAPEL = {
  comum: [1, 0, 0, 0],
  bruto: [1.25, -2, 0, 1],
  agil: [0.8, 2, 1, -1],
  couraca: [0.85, 3, 0, -1],
  magico: [0.8, 0, 1, 1],
} as const;

const SOPRO_DANO: Record<number, string> = { 1: "1d8", 2: "1d10", 3: "2d6", 4: "2d8", 5: "3d6", 6: "3d6", 7: "3d8", 8: "4d8" };

const FAMILIA: Record<string, [fraco: string, resiste: string]> = {
  "-": ["", ""],
  fera: ["fogo", ""],
  osso: ["impacto sagrado", "perfuracao sombra veneno"],
  morto: ["fogo sagrado", "veneno sombra"],
  espirito: ["sagrado", "corte perfuracao impacto sombra"],
  demonio: ["sagrado gelo", "fogo veneno"],
  pedra: ["impacto", "corte perfuracao veneno"],
  planta: ["fogo corte", "impacto"],
  inseto: ["impacto fogo", "perfuracao"],
  aquatico: ["raio", "gelo"],
  gosma: ["fogo gelo", "impacto acido"],
  fogo: ["gelo", "fogo"],
  gelo: ["fogo", "gelo"],
  raio: ["", "raio"],
  veneno: ["", "veneno"],
  acido: ["", "acido"],
  sombra: ["sagrado", "sombra"],
  luz: ["sombra", "sagrado"],
  agua: ["raio gelo", "fogo impacto"],
  ar: ["raio", "corte perfuracao impacto"],
};

// id | nome | nível | papel | tipo do golpe | família | sopro
const MONSTROS = `
rato-gigante|Rato gigante|1|agil|perfuracao|fera
morcego-gigante|Morcego gigante|1|agil|perfuracao|fera
kobold|Kobold|1|agil|perfuracao|-
goblin|Goblin|1|agil|corte|-
goblin-sentinela|Goblin sentinela|1|comum|perfuracao|-
goblin-bombardeiro|Goblin bombardeiro|1|magico|fogo|-
goblin-xama|Goblin xamã|2|magico|raio|-
goblin-lobo|Cavaleiro de lobo|2|agil|perfuracao|-
goblin-chefe|Chefe goblin|3|bruto|impacto|-
diabrete|Diabrete|1|agil|veneno|demonio
esqueleto|Esqueleto|1|comum|corte|osso
esqueleto-arqueiro|Esqueleto arqueiro|1|agil|perfuracao|osso
zumbi|Zumbi|1|bruto|impacto|morto
homem-cogumelo|Homem-cogumelo|1|comum|veneno|planta
espantalho|Espantalho|1|comum|corte|planta
lobo|Lobo|1|agil|perfuracao|fera
javali|Javali|1|bruto|perfuracao|fera
satiro|Sátiro|1|agil|impacto|-
cavalo|Cavalo bravo|1|bruto|impacto|-
kuo-toa|Homem-peixe|1|comum|perfuracao|aquatico
sapo-gigante|Sapo gigante|1|bruto|impacto|aquatico
homem-rato|Homem-rato|2|agil|perfuracao|-
hobgoblin|Hobgoblin|2|couraca|corte|-
orc|Orc|2|bruto|corte|-
gnoll|Gnoll|2|comum|perfuracao|-
homem-lagarto|Homem-lagarto|2|couraca|perfuracao|aquatico
elfo-negro|Elfo das profundezas|3|agil|veneno|sombra
fada-sombria|Fada sombria|2|magico|sombra|sombra
sombra|Sombra|2|agil|sombra|espirito
carnical|Carniçal|2|comum|corte|morto
gosma|Gosma|2|bruto|acido|gosma
mimico|Mímico|2|bruto|acido|-
besouro-gigante|Besouro gigante|2|couraca|corte|inseto
aranha-gigante|Aranha gigante|2|agil|veneno|inseto
cobra-gigante|Cobra gigante|2|agil|veneno|fera
crocodilo|Crocodilo|2|couraca|perfuracao|aquatico
corvo-gigante|Corvo gigante|2|agil|perfuracao|fera
harpia|Harpia|2|agil|corte|-
cocatriz|Cocatriz|2|agil|perfuracao|-
lobo-atroz|Lobo atroz|2|comum|perfuracao|fera
armadura-viva|Armadura viva|2|couraca|corte|pedra
orc-xama|Orc xamã|3|magico|raio|-
orc-berserker|Orc enfurecido|3|bruto|corte|-
bugbear|Bugbear|3|bruto|impacto|-
rastejante|Rastejante das Profundezas|3|couraca|perfuracao|inseto
escorpiao-gigante|Escorpião gigante|3|couraca|veneno|inseto
planta-carnivora|Planta carnívora|3|bruto|acido|planta
aguia-gigante|Águia gigante|3|agil|corte|fera
urso|Urso|3|bruto|corte|fera
tigre-dente-sabre|Tigre-dente-de-sabre|3|agil|perfuracao|fera
centauro|Centauro|3|comum|perfuracao|-
hipogrifo|Hipogrifo|3|agil|corte|fera
pegaso|Pégaso|3|agil|impacto|luz
sereia-guerreira|Sereia guerreira|3|comum|perfuracao|aquatico
mumia|Múmia|3|bruto|sombra|morto
fantasma|Fantasma|3|magico|sombra|espirito
espectro|Espectro|3|magico|sombra|espirito
filhote-dragao|Filhote de dragão|3|comum|perfuracao|fogo|fogo
cao-infernal|Cão infernal|3|agil|perfuracao|demonio|fogo
gargula|Gárgula|3|couraca|corte|pedra
cervo-espectral|Cervo espectral|3|magico|sombra|espirito
ogro|Ogro|4|bruto|impacto|-
troll|Troll|4|bruto|corte|planta
minotauro|Minotauro|4|bruto|perfuracao|-
lobisomem|Lobisomem|4|agil|corte|-
urso-coruja|Urso-coruja|4|bruto|corte|fera
grifo|Grifo|4|agil|corte|-
aranha-humana|Mulher-aranha|4|magico|veneno|inseto
banshee|Banshee|4|magico|sombra|espirito
medusa|Medusa|4|magico|veneno|-
manticora|Mantícora|4|comum|perfuracao|-
basilisco|Basilisco|4|couraca|veneno|veneno
succubus|Súcubo|4|magico|sombra|demonio
cubo-gelatinoso|Cubo gelatinoso|4|bruto|acido|gosma
elemental-fogo|Elemental do fogo|4|magico|fogo|fogo
elemental-agua|Elemental da água|4|bruto|impacto|agua
elemental-terra|Elemental da terra|4|couraca|impacto|pedra
elemental-ar|Elemental do ar|4|agil|raio|ar
golem-carne|Golem de carne|4|bruto|impacto|raio
unicornio|Unicórnio|4|magico|sagrado|luz
golem-pedra|Golem de pedra|5|couraca|impacto|pedra
golem-cristal|Golem de cristal|5|couraca|corte|pedra
quimera|Quimera|5|comum|perfuracao|-|fogo
serpe|Serpe|5|agil|veneno|veneno
ciclope|Ciclope|5|bruto|impacto|-
ente|Ente ancião|5|bruto|impacto|planta
gigante-pedra|Gigante de pedra|5|bruto|impacto|pedra
gigante-gelo|Gigante do gelo|5|bruto|corte|gelo
vampiro|Vampiro|5|magico|sombra|morto
cavaleiro-morte|Cavaleiro da morte|5|couraca|corte|morto
demonio-fogo|Demônio do fogo|5|magico|fogo|demonio
fenix|Fênix|5|magico|fogo|fogo
observador|Olho flutuante|5|magico|raio|-
golem-ferro|Golem de ferro|6|couraca|impacto|pedra
hidra|Hidra|6|bruto|perfuracao|fera
verme-gigante|Verme gigante|6|bruto|acido|inseto
ceifador|Ceifador|6|magico|sombra|espirito
dragao-branco|Dragão branco|6|comum|perfuracao|gelo|gelo
dragao-esqueleto|Dragão esqueleto|6|comum|perfuracao|osso|sombra
dragao-verde|Dragão verde|6|comum|perfuracao|veneno|veneno
dragao-negro|Dragão negro|6|comum|perfuracao|acido|acido
lich|Lich|7|magico|gelo|morto
dragao-azul|Dragão azul|7|comum|perfuracao|raio|raio
kraken|Kraken|7|bruto|impacto|aquatico
dragao-vermelho|Dragão vermelho|7|comum|perfuracao|fogo|fogo
dragao-dourado|Dragão dourado|8|comum|sagrado|fogo|fogo
tita-ancestral|Titã ancestral|8|bruto|impacto|pedra`;

const linhas = (tabela: string) => tabela.trim().split("\n").map((l) => l.split("|"));
const tipos = (texto = "") => texto.split(" ").filter(Boolean) as TipoDano[];

/** Soma no fim do dado: "2d6+1" com -1 vira "2d6". */
function somar(dado: string, mais: number): string {
  const [, base, fixo] = /^(\d+d\d+)([+-]\d+)?$/.exec(dado)!;
  const total = Number(fixo ?? 0) + mais;
  return base! + (total ? (total > 0 ? `+${total}` : String(total)) : "");
}

export function fichaDeMonstro(nome: string, nivel: number, papel: keyof typeof PAPEL, tipoDano: TipoDano, familia: string, sopro?: TipoDeSopro): EnemyDef {
  const [vida, defesa, acerto, dano] = NIVEL[nivel]!;
  const [pv, d, a, x] = PAPEL[papel];
  const [fraco, resiste] = FAMILIA[familia]!;
  return {
    name: nome, nivel, hp: Math.round(vida * pv), defense: defesa + d, attackBonus: acerto + a, damage: somar(dano, x), tipoDano,
    ...(fraco && { fraco: tipos(fraco) }), ...(resiste && { resiste: tipos(resiste) }),
    // Quem sopra bate um pouco mais fraco no resto do tempo: o sopro já é o golpe forte dele.
    ...(sopro && { damage: somar(dano, -1), sopro: { tipo: sopro, dano: SOPRO_DANO[nivel]!, cd: 10 + Math.ceil(nivel / 2) } }),
  };
}

const monstros = Object.fromEntries(
  linhas(MONSTROS).map(([id, nome, nivel, papel, tipo, familia, sopro]) => [id!, fichaDeMonstro(nome!, Number(nivel), papel as keyof typeof PAPEL, tipo as TipoDano, familia!, sopro as TipoDeSopro | undefined)]),
);

// ───────────────────────── Armas ─────────────────────────

/** Cada família tem um ganho e um preço: nenhuma é a melhor em tudo. */
const FAMILIA_ARMA: Record<string, Omit<ArmaDef, "nome" | "tipo">> = {
  leve: { dano: "1d6", acerto: 1, critico: 19, nota: "Acerta mais e tem crítico com 19 ou 20." },
  espada: { dano: "1d8", nota: "Equilibrada." },
  machado: { dano: "1d10", acerto: -1, nota: "Bate mais forte, erra um pouco mais." },
  esmaga: { dano: "1d8", acerto: -1, furaDefesa: 3, nota: "Contra Defesa 15 ou mais, acerta com 3 a mais." },
  haste: { dano: "1d6", defesa: 1, nota: "O alcance dá +1 de Defesa." },
  pesada: { dano: "1d12", acerto: -1, duasMaos: true, nota: "O maior dano, erra um pouco mais. Duas mãos: o escudo não conta." },
  arco: { dano: "1d8", acerto: 1, duasMaos: true, longe: true, nota: "Ataca de longe. Duas mãos: o escudo não conta." },
  mao: { dano: "1d6", acerto: 1, longe: true, nota: "Ataca de longe com uma mão." },
  chicote: { dano: "1d4", acerto: 2, defesa: 1, nota: "Quase nunca erra e segura o inimigo longe (+1 de Defesa), mas machuca pouco." },
  cajado: { dano: "1d6", duasMaos: true, foco: { dano: 1 }, nota: "Na mão de quem usa magia, +1 de dano. Duas mãos: o escudo não conta." },
  varinha: { dano: "1d4", foco: { acerto: 1 }, nota: "Na mão de quem usa magia, +1 no acerto." },
};

// id | nome | família | tipo de dano
const ARMAS = `
adaga|Adaga|leve|perfuracao
punhal-curvo|Punhal curvo|leve|corte
faca-arremesso|Faca de arremesso|leve|perfuracao
adaga-veneno|Adaga venenosa|leve|veneno
adaga-sombras|Adaga das sombras|leve|sombra
adaga-ritual|Adaga ritual|leve|sombra
adaga-elfica|Adaga élfica|leve|perfuracao
espada-curta|Espada curta|leve|perfuracao
gladio|Gládio|leve|perfuracao
machadinha|Machadinha|leve|corte
martelo-leve|Martelo leve|leve|impacto
espada-longa|Espada longa|espada|corte
espada-bastarda|Espada bastarda|espada|corte
rapieira|Rapieira|espada|perfuracao
cimitarra|Cimitarra|espada|corte
sabre|Sabre|espada|corte
katana|Katana|espada|corte
falchion|Falchion|espada|corte
espada-enferrujada|Espada enferrujada|espada|corte
espada-fogo|Espada flamejante|espada|fogo
espada-gelo|Espada de gelo|espada|gelo
espada-relampago|Espada do relâmpago|espada|raio
espada-sagrada|Espada sagrada|espada|sagrado
espada-sombria|Espada sombria|espada|sombra
espada-lunar|Lâmina lunar|espada|sagrado
espada-dragao|Espada do dragão|espada|fogo
espada-osso|Espada de osso|espada|sombra
espada-cristal|Espada de cristal|espada|raio
espada-serrilhada|Espada serrilhada|espada|corte
espada-real|Espada real|espada|corte
espada-runas|Espada rúnica|espada|raio
machado-batalha|Machado de batalha|machado|corte
machado-anao|Machado anão|machado|corte
machado-fogo|Machado de magma|machado|fogo
machado-gelo|Machado glacial|machado|gelo
machado-orc|Machado orc|machado|corte
machado-real|Machado do rei anão|machado|corte
clava|Clava|esmaga|impacto
clava-pregos|Clava com pregos|esmaga|perfuracao
maca|Maça|esmaga|impacto
estrela-manha|Estrela da manhã|esmaga|perfuracao
mangual|Mangual|esmaga|impacto
martelo-guerra|Martelo de guerra|esmaga|impacto
martelo-trovao|Martelo do trovão|esmaga|raio
martelo-forja|Martelo da forja|esmaga|fogo
martelo-pedra|Martelo de pedra|esmaga|impacto
maca-solar|Maça solar|esmaga|sagrado
maca-cranio|Maça da caveira|esmaga|sombra
picareta|Picareta de mineiro|esmaga|perfuracao
lanca|Lança|haste|perfuracao
tridente|Tridente|haste|perfuracao
lanca-dragao|Lança do dragão|haste|fogo
lanca-luz|Lança de luz|haste|sagrado
lanca-tribal|Lança tribal|haste|perfuracao
tridente-mar|Tridente do mar|haste|gelo
azagaia|Azagaia|haste|perfuracao
montante|Montante|pesada|corte
machado-duplo|Machado duplo|pesada|corte
marreta|Marreta|pesada|impacto
alabarda|Alabarda|pesada|corte
alabarda-guarda|Alabarda da guarda real|pesada|corte
glaive|Glaive|pesada|corte
foice-guerra|Foice de guerra|pesada|corte
foice-ceifador|Foice do ceifador|pesada|sombra
chicote|Chicote|chicote|corte
arco-curto|Arco curto|arco|perfuracao
arco-longo|Arco longo|arco|perfuracao
arco-composto|Arco recurvo|arco|perfuracao
arco-elfico|Arco élfico|arco|perfuracao
arco-osso|Arco de osso|arco|sombra
arco-sombrio|Arco sombrio|arco|sombra
arco-fogo|Arco de fogo|arco|fogo
arco-gelo|Arco de gelo|arco|gelo
besta-leve|Besta leve|arco|perfuracao
besta-pesada|Besta pesada|arco|perfuracao
besta-mao|Besta de mão|mao|perfuracao
cajado-carvalho|Cajado de carvalho|cajado|impacto
cajado-natureza|Cajado da natureza|cajado|veneno
cajado-serpente|Cajado da serpente|cajado|veneno
cajado-cristal|Cajado de cristal azul|cajado|raio
cajado-olho|Cajado do olho|cajado|sombra
cajado-caveira|Cajado da caveira|cajado|sombra
cajado-fogo|Cajado do fogo|cajado|fogo
cajado-gelo|Cajado do gelo|cajado|gelo
cajado-sol|Cajado do sol|cajado|sagrado
cajado-lua|Cajado da lua|cajado|sagrado
bordao|Bordão|cajado|impacto
varinha|Varinha simples|varinha|impacto
varinha-estrela|Varinha estelar|varinha|sagrado
varinha-osso|Varinha de osso|varinha|sombra
varinha-dragao|Varinha do dragão|varinha|fogo
cetro|Cetro real|varinha|raio`;

const armas: Record<string, ArmaDef> = Object.fromEntries(linhas(ARMAS).map(([id, nome, familia, tipo]) => [id!, { nome: nome!, ...FAMILIA_ARMA[familia!]!, tipo: tipo as TipoDano }]));

// ───────────────────────── Mão esquerda: escudos, instrumentos e outros ─────────────────────────

// id | nome | Defesa | acerto | resiste | só para (classes) | bônus de dano
const ESCUDOS = `
broquel|Broquel|1|0||
escudo-madeira|Escudo de madeira|1|0||
escudo-viking|Escudo nórdico|1|0||
escudo-heater|Escudo de cavaleiro|1|0||
escudo-gota|Escudo gota|1|0||
escudo-orc|Escudo orc|1|0||
escudo-goblin|Escudo goblin|1|0||
escudo-elfico|Escudo élfico|1|0||
escudo-leao|Escudo do leão|1|0||
escudo-real|Escudo real|1|0||
escudo-torre|Escudo de torre|2|-1||
escudo-anao|Escudo anão|2|-1||
escudo-tartaruga|Escudo de casco|2|-1||
escudo-sagrado|Escudo sagrado|1|0|sombra|
escudo-lua|Escudo da lua|1|0|sombra|
escudo-caveira|Escudo da caveira|1|0|veneno|
escudo-dragao|Escudo de escamas|1|0|fogo|
escudo-fogo|Escudo de brasa|1|0|gelo|
escudo-gelo|Escudo de gelo|1|0|fogo|
escudo-espelho|Escudo espelhado|1|0|raio|
alaude|Alaúde|0|1||bardo
harpa|Harpa|0|1||bardo
flauta|Flauta|0|1||bardo
tambor|Tambor|0|1||bardo
gaita-fole|Gaita de foles|0|1||bardo
trompa|Trompa de guerra|0|1||bardo
violino|Violino|0|1||bardo
pandeiro|Pandeiro|0|1||bardo
simbolo-sagrado|Símbolo sagrado|0|1|sombra|clerigo paladino
orbe|Orbe arcano|0|1||mago bruxo
tocha|Tocha acesa|0|0||
lanterna|Lanterna|0|0||`;

const escudos: Record<string, EscudoDef> = Object.fromEntries(
  linhas(ESCUDOS).map(([id, nome, defesa, acerto, resiste, classes]) => [
    id!,
    { nome: nome!, defesa: Number(defesa), ...(Number(acerto) && { acerto: Number(acerto) }), ...(resiste && { resiste: tipos(resiste) }), ...(classes && { classes: classes.split(" ") }) },
  ]),
);

// ───────────────────────── Armaduras que a campanha entrega ─────────────────────────

// id da roupa | nome | Defesa | resiste
const ARMADURAS = `
armadura-acolchoada|Armadura acolchoada|1|
armadura-couro-batido|Couro batido|1|
armadura-gibao|Gibão de peles|1|gelo
armadura-camisao|Camisão de malha|1|
armadura-brunea|Brunea|2|
armadura-peitoral|Peitoral|2|
armadura-meia-placa|Meia armadura|2|
armadura-anelada|Cota de anéis|2|
armadura-talas|Armadura de talas|2|
armadura-completa|Armadura de placas|3|
armadura-gotica|Armadura gótica|3|
armadura-cerimonial|Armadura cerimonial|2|
arm-dragao-vermelho|Armadura do dragão vermelho|3|fogo
arm-dragao-azul|Armadura do dragão azul|3|raio
arm-dragao-branco|Armadura do dragão branco|3|gelo
arm-dragao-negro|Armadura do dragão negro|3|acido
arm-magma|Armadura de magma|2|fogo
arm-gelo|Armadura glacial|2|gelo
arm-trovao|Armadura do trovão|2|raio
arm-natureza|Armadura de casca|2|veneno
arm-coral|Armadura de coral|2|acido
arm-ossos|Armadura de ossos|2|sombra
arm-cristal|Armadura de cristal|2|raio
arm-sombras|Armadura das sombras|2|sombra
arm-celestial|Armadura celestial|3|sombra
arm-infernal|Armadura infernal|3|fogo
arm-relogio|Armadura mecânica|3|
arm-estelar|Armadura estelar|3|sombra
arm-leao|Armadura do leão|2|
arm-lobo|Armadura do lobo|2|gelo
arm-aguia|Armadura da águia|2|
arm-urso|Armadura do urso|2|gelo
arm-serpente|Armadura da serpente|2|veneno
arm-aranha|Armadura da aranha|2|veneno
arm-escorpiao|Armadura do escorpião|2|veneno
arm-corvo|Armadura do corvo|2|sombra
arm-romana|Armadura do legionário|2|
arm-grega|Armadura do hoplita|2|
arm-viking|Armadura do saqueador|2|gelo
arm-samurai|Armadura do daimiô|2|
arm-persa|Armadura do sultão|2|
arm-asteca|Armadura do sol antigo|2|fogo
arm-pirata|Casaco do almirante|1|
arm-inquisidor|Armadura do inquisidor|2|sombra
arm-real|Armadura real|3|
arm-guarda-real|Guarda real|2|
arm-guarda-cidade|Guarda da cidade|2|
arm-carrasco|Traje do carrasco|1|
arm-alquimista|Traje do alquimista|1|acido
arm-necromante|Manto do necromante|1|sombra
arm-druida|Manto do druida|1|veneno
arm-monge|Hábito do monge guerreiro|1|
arm-assassino|Traje do assassino|1|veneno
arm-explorador|Traje do explorador|1|
arm-mineiro|Traje do mineiro|1|
arm-goblin|Armadura de sucata|1|
arm-orc|Armadura orc|2|
arm-ana-pesada|Couraça dos reis anões|3|
arm-elfica-ouro|Armadura élfica dourada|2|
arm-santuario|Armadura do santuário|2|`;

const armaduras: Record<string, ItemDef> = Object.fromEntries(
  linhas(ARMADURAS).map(([id, name, defesa, resiste]) => [
    id!,
    { name: name!, description: `Armadura. Defesa +${defesa}${resiste ? ", corta pela metade o dano desse tipo: " + resiste : ""}.`, veste: id!, defesa: Number(defesa), ...(resiste && { resiste: tipos(resiste) }) },
  ]),
);

// ───────────────────────── Itens de usar no combate ─────────────────────────

const usaveis: Record<string, ItemDef> = {
  "pocao-cura": { name: "Poção de cura", description: "Recupera 2d4+2 PV.", uso: { verbo: "beber", cura: "2d4+2" } },
  "pocao-cura-maior": { name: "Poção de cura maior", description: "Recupera 4d4+6 PV.", uso: { verbo: "beber", cura: "4d4+6" } },
  "pocao-forca": { name: "Poção de força", description: "+4 de dano por 5 rodadas.", uso: { verbo: "beber", efeito: { rodadas: 5, dano: 4 } } },
  "pocao-velocidade": { name: "Poção de velocidade", description: "Dois ataques por rodada, por 3 rodadas.", uso: { verbo: "beber", efeito: { rodadas: 3, golpes: 1 } } },
  "pocao-resistencia": { name: "Poção de resistência", description: "Metade de todo dano por 3 rodadas.", uso: { verbo: "beber", efeito: { rodadas: 3, resiste: "tudo" } } },
  "pocao-invisibilidade": { name: "Poção de invisibilidade", description: "+5 de Defesa por 3 rodadas. Não protege de sopro.", uso: { verbo: "beber", efeito: { rodadas: 3, defesa: 5 } } },
  "pocao-voo": { name: "Poção de voo", description: "+4 de Defesa por 4 rodadas e escapa do sopro com mais facilidade (+5).", uso: { verbo: "beber", efeito: { rodadas: 4, defesa: 4, esquiva: 5 } } },
  "pocao-crescimento": { name: "Poção de crescimento", description: "Recupera 1d8 PV e dá +3 de dano até o fim da luta.", uso: { verbo: "beber", cura: "1d8", efeito: { rodadas: 99, dano: 3 } } },
  "pocao-mana": { name: "Poção de mana", description: "Para quem usa magia: +2 no acerto e +4 de dano por 3 rodadas.", uso: { verbo: "beber", soMagia: true, efeito: { rodadas: 3, acerto: 2, dano: 4 } } },
  "pocao-respirar": { name: "Poção de respirar", description: "O próximo sopro não machuca nesta luta. Também deixa respirar debaixo da água.", uso: { verbo: "beber", efeito: { rodadas: 99, anulaSopro: true } } },
  antidoto: { name: "Antídoto", description: "Recupera 1d4 PV e corta pela metade veneno e ácido até o fim da luta.", uso: { verbo: "beber", cura: "1d4", efeito: { rodadas: 99, resiste: ["veneno", "acido"] } } },
  "erva-cura": { name: "Erva de cura", description: "Recupera 1d4+1 PV.", uso: { verbo: "usar", cura: "1d4+1" } },
  "kit-cura": { name: "Kit de curandeiro", description: "Recupera 2d6 PV.", uso: { verbo: "usar", cura: "2d6" } },
  "fogo-alquimico": { name: "Fogo alquímico", description: "2d6 de fogo em todos os inimigos.", uso: { verbo: "jogar", dano: "2d6", tipo: "fogo", todos: true } },
  acido: { name: "Frasco de ácido", description: "3d6 de ácido em um inimigo.", uso: { verbo: "jogar", dano: "3d6", tipo: "acido" } },
  "agua-benta": { name: "Água benta", description: "2d6 sagrado em todos os inimigos. Mortos-vivos e demônios sofrem mais.", uso: { verbo: "jogar", dano: "2d6", tipo: "sagrado", todos: true } },
  veneno: { name: "Veneno de lâmina", description: "Passado na arma: +3 de dano por 5 rodadas.", uso: { verbo: "passar", efeito: { rodadas: 5, dano: 3 } } },
  "pergaminho-magico": { name: "Pergaminho mágico", description: "3d8 de raio em um inimigo.", uso: { verbo: "ler", dano: "3d8", tipo: "raio" } },
};

export const acervoFantasia: Acervo = { monstros, armas, escudos, itens: { ...usaveis, ...armaduras } };
