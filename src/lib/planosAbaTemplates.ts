export interface PlanoAbaProgramaTemplate {
  nome: string;
  descricao?: string;
  tentativas_prog: number;
}

export interface PlanoAbaPatientTemplate {
  versao: string;
  pacienteIds: string[];
  nomeMatchTokens: string[];
  supervisorNomePadrao?: string;
  tentativasMax?: number;
  programas: PlanoAbaProgramaTemplate[];
}

const normalizeName = (s?: string | null) =>
  (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

export const PATIENT_ABA_TEMPLATES: PlanoAbaPatientTemplate[] = [
  {
    versao: "2026-12-16",
    pacienteIds: ["0b5da9b5-b99d-4ee3-b10d-b21af17f4602"],
    nomeMatchTokens: ["joao miguel ramos"],
    supervisorNomePadrao: "Bráulio Roosevelt",
    tentativasMax: 12,
    programas: [
      {
        nome: "Mando apontar, coisas longe",
        descricao: "",
        tentativas_prog: 12,
      },
      {
        nome: "Resposta como ouvinte objeto 3D distante",
        descricao: "Com 4 objetos na mesa.",
        tentativas_prog: 12,
      },
      {
        nome: "Pareamento de cores",
        descricao: "",
        tentativas_prog: 12,
      },
      {
        nome: "RCO animais ajuda visual",
        descricao: "",
        tentativas_prog: 12,
      },
      {
        nome: "Mando PECS",
        descricao: "Tirar foto dos itens que ele traz (Coco...)",
        tentativas_prog: 12,
      },
      {
        nome: "Mando dá com gesto",
        descricao: "",
        tentativas_prog: 12,
      },
      {
        nome: "Pontilhado curvas e retas",
        descricao: "",
        tentativas_prog: 12,
      },
      {
        nome: "RCO frutas",
        descricao: "",
        tentativas_prog: 12,
      },
      {
        nome: "Pareamento números de 1 a 3",
        descricao: "",
        tentativas_prog: 4,
      },
      {
        nome: "RCO Objeto (já treinado no pareamento)",
        descricao: "3 na mesa e grupos de 4.",
        tentativas_prog: 12,
      },
      {
        nome: "RCO Sílabas",
        descricao: "",
        tentativas_prog: 12,
      },
    ],
  },
  {
    versao: "2026-12-16",
    pacienteIds: ["f4b30b53-d5e7-4ad7-bac3-1307ceb75361"],
    nomeMatchTokens: ["liz perola"],
    supervisorNomePadrao: "Bráulio Roosevelt",
    tentativasMax: 12,
    programas: [
      {
        nome: "Intraverbal complexo",
        descricao: "",
        tentativas_prog: 12,
      },
      {
        nome: "Intraverbal – resolução de problemas",
        descricao:
          "O que você faria se esquecesse seu lanche em casa?\nO que você faria se quisesse brincar e seu amigo estivesse ocupado?\nO que você faria se não entendesse a atividade da professora?\nO que você faria se duas pessoas quisessem brincar com o mesmo brinquedo?",
        tentativas_prog: 12,
      },
      {
        nome: "Inferência social",
        descricao: "",
        tentativas_prog: 12,
      },
      {
        nome: "Leitura de história e perguntas atrasadas",
        descricao: "",
        tentativas_prog: 12,
      },
      {
        nome: "Dar uma volta na clínica",
        descricao:
          "3 perguntas relacionadas...\nQuem estava na...\nQual era a cor da camisa de fulana...",
        tentativas_prog: 12,
      },
      {
        nome: "Cópia de frases",
        descricao: "",
        tentativas_prog: 12,
      },
      {
        nome: 'Aceitação de "não"',
        descricao:
          '1. Criar situação natural de solicitação (a criança pede algo de interesse)\n2. Apresentar negativa temporária: "agora não, espera um pouco. Já já nós vamos fazer"\n3. Evocar resposta adequada com modelo verbal: "tudo bem"',
        tentativas_prog: 12,
      },
      {
        nome: "Atenção Seletiva",
        descricao: "",
        tentativas_prog: 12,
      },
      {
        nome: "Chamar pelo nome",
        descricao: "Oi tia Nayane. Ela precisa estar engajada em alguma demanda.",
        tentativas_prog: 12,
      },
      {
        nome: "Controle inibitório, Esperar",
        descricao: "Fazer ela esperar para poder executar uma atividade desejada.",
        tentativas_prog: 12,
      },
    ],
  },
];

export function getPatientAbaTemplate(
  pacienteId?: string | null,
  pacienteNome?: string | null,
): PlanoAbaPatientTemplate | null {
  const normNome = normalizeName(pacienteNome);
  return (
    PATIENT_ABA_TEMPLATES.find((tpl) => {
      if (pacienteId && tpl.pacienteIds.includes(pacienteId)) return true;
      if (normNome && tpl.nomeMatchTokens.some((tok) => normNome.includes(tok))) return true;
      return false;
    }) || null
  );
}
