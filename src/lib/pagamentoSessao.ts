export type FormaPagamentoSessao =
  | "Pix"
  | "Espécie"
  | "Pix + Espécie"
  | "Débito"
  | "Crédito"
  | "Boleto"
  | "Transferência";

export interface ItemPagamentoParcial {
  data: string;
  forma: string;
  valor?: number | string;
}

export interface ParcelaPagamento {
  id: string;
  valor: number;
  forma: FormaPagamentoSessao;
  data: string;
  descricao?: string;
}

export interface InfoPagamentoSessao {
  tipo: "unico" | "parcial_dividido";
  valorTotalSessao: number;
  pagamentos: ParcelaPagamento[];
  totalPago: number;
  saldoRestante: number;
  isQuitado: boolean;
  isParcial: boolean;
  resumoMeios: string;
}

export interface InfoPagamentoSimples {
  meio: string;
  pagamentoParcial: string;
  pagamentos: ItemPagamentoParcial[];
  isParcial: boolean;
  cleanObservacoes: string;
}

const RELATORIO_SESSAO_TAG_REGEX = /<!--RELATORIO_SESSAO:([\s\S]*?)-->/i;
const RELATORIO_SESSAO_STRIP_REGEX = /\n?<!--RELATORIO_SESSAO:[\s\S]*?-->/gi;

export function parseRelatorioSessao(raw?: string | null): string {
  if (!raw) return "";
  const match = raw.match(RELATORIO_SESSAO_TAG_REGEX);
  if (!match) return "";
  try {
    return decodeURIComponent(match[1]).trim();
  } catch {
    return match[1].trim();
  }
}

export function stripRelatorioSessaoTag(raw?: string | null): string {
  if (!raw) return "";
  return raw.replace(RELATORIO_SESSAO_STRIP_REGEX, "").trim();
}

export function mergeRelatorioSessao(
  rawObs: string | null | undefined,
  reportText: string
): string {
  const base = stripRelatorioSessaoTag(rawObs);
  const cleanReport = (reportText || "").trim();
  if (!cleanReport) return base;
  const tag = `<!--RELATORIO_SESSAO:${encodeURIComponent(cleanReport)}-->`;
  return base ? `${base}\n${tag}` : tag;
}

function parseDataBR(str?: string): string {
  if (!str) return new Date().toISOString().slice(0, 10);
  const s = str.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?$/);
  if (m) {
    const d = m[1].padStart(2, "0");
    const mo = m[2].padStart(2, "0");
    const y = m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : String(new Date().getFullYear());
    return `${y}-${mo}-${d}`;
  }
  return new Date().toISOString().slice(0, 10);
}

function normalizarForma(raw?: string): string {
  if (!raw) return "Pix";
  const r = raw.trim().toLowerCase();
  if (r.includes("esp") || r.includes("dinheiro")) return "Espécie";
  if (r.includes("deb") || r.includes("déb")) return "Débito";
  if (r.includes("cred") || r.includes("créd")) return "Crédito";
  if (r.includes("bol")) return "Boleto";
  if (r.includes("transf")) return "Transferência";
  return "Pix";
}

export function parsePagamentoSimples(raw?: string | null): InfoPagamentoSimples {
  if (!raw) {
    return { meio: "Pix", pagamentoParcial: "", pagamentos: [], isParcial: false, cleanObservacoes: "" };
  }

  let text = raw.replace(RELATORIO_SESSAO_STRIP_REGEX, "");

  // Meio registrado
  let meio = "Pix";
  const meioMatch = text.match(/\[Meio:\s*([^\]]+)\]/i);
  if (meioMatch) {
    meio = meioMatch[1].trim();
    text = text.replace(meioMatch[0], "");
  }

  // Status parcial
  let isParcial = false;
  let statusExplicit: "quitado" | "parcial" | "pendente" | null = null;
  const statusMatch = text.match(/\[StatusPagamento:\s*(quitado|parcial|pendente)\]/i);
  if (statusMatch) {
    const s = statusMatch[1].toLowerCase() as "quitado" | "parcial" | "pendente";
    statusExplicit = s;
    if (s === "parcial") isParcial = true;
    text = text.replace(statusMatch[0], "");
  }

  // Tag explícita de PagamentoParcial
  let pagamentoParcial = "";
  const parcialMatch = text.match(/\[PagamentoParcial:\s*([^\]]+)\]/i);
  if (parcialMatch) {
    pagamentoParcial = parcialMatch[1].trim();
    if (statusExplicit !== "quitado") {
      isParcial = true;
    }
    text = text.replace(parcialMatch[0], "");
  }

  const pagamentos: ItemPagamentoParcial[] = [];

  // Remove tag JSON legada ou atual se houver
  const jsonMatch = text.match(/\[Pagamentos:\s*\[[\s\S]*?\]\]/i);
  if (jsonMatch) {
    try {
      const jsonContent = jsonMatch[0].replace(/^\[Pagamentos:\s*/i, "").replace(/\]$/, "");
      const parsed = JSON.parse(jsonContent);
      if (Array.isArray(parsed) && parsed.length > 0) {
        parsed.forEach((p: any) => {
          pagamentos.push({
            data: p.data ? parseDataBR(p.data) : new Date().toISOString().slice(0, 10),
            forma: p.forma || "Pix",
            valor: p.valor != null ? String(p.valor) : "",
          });
        });
        if (statusExplicit !== "quitado" && (statusExplicit === "parcial" || pagamentos.length > 1)) {
          isParcial = true;
        }
        if (!pagamentoParcial && isParcial) {
          pagamentoParcial = pagamentos
            .map((p) => {
              const valStr = p.valor ? `R$ ${p.valor}` : "";
              const dataStr = p.data ? p.data.split("-").slice(1).reverse().join("/") : "";
              const extra = [valStr, dataStr].filter(Boolean).join(" - ");
              return extra ? `${p.forma} (${extra})` : p.forma;
            })
            .join(" | ");
        }
        if (pagamentos.length > 1 && (!meioMatch || meio === "Pix")) {
          const formasUnicas = Array.from(new Set(pagamentos.map((p) => p.forma)));
          meio = formasUnicas.join(" + ");
        }
      }
    } catch {
      // ignore
    }
    text = text.replace(jsonMatch[0], "");
  }

  // Remove tipo se houver
  text = text.replace(/\[Tipo:\s*(Anamnese|Sessão Padrão)\]\n?/i, "");

  // Anotações legadas tipo PG PIX- R$100,00 (09/11)
  const manualRegex = /PG\s+(PIX|ESP|ESPÉCIE|ESPECIE|DINHEIRO|DÉBITO|DEBITO|CRÉDITO|CREDITO|BOL|BOLETO|TRANSF|TRANSFERÊNCIA)[-\s:]+R?\$?\s*([\d.,]+)(?:\s*\(([^)]+)\))?/gi;
  const foundManual: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = manualRegex.exec(text)) !== null) {
    foundManual.push(m[0].trim());
    if (pagamentos.length < 5) {
      const formaIdent = normalizarForma(m[1]);
      const valorIdent = m[2] ? m[2].trim() : "";
      const dataIdent = parseDataBR(m[3]);
      pagamentos.push({ data: dataIdent, forma: formaIdent, valor: valorIdent });
    }
  }

  if (statusExplicit === "quitado") {
    isParcial = false;
  } else if (statusExplicit === "parcial") {
    isParcial = true;
  } else if (pagamentos.length > 1 || foundManual.length > 1) {
    isParcial = true;
  }

  if (isParcial) {
    if (!pagamentoParcial && foundManual.length > 0) {
      pagamentoParcial = foundManual.join(" | ");
    }
    if (foundManual.length > 1 && (!meioMatch || meio === "Pix")) {
      meio = "Pix + Espécie";
    }
  } else {
    pagamentoParcial = "";
    if (foundManual.length === 1 && (!meioMatch || meio === "Pix")) {
      meio = pagamentos[0]?.forma || normalizarForma(foundManual[0]);
    }
  }

  const cleanObservacoes = text.replace(/^\s*[\r\n]/gm, "").trim();

  return { meio, pagamentoParcial, pagamentos, isParcial, cleanObservacoes };
}

export function encodePagamentoSimples(
  cleanObservacoes: string,
  meio: string,
  pagamentos?: ItemPagamentoParcial[] | string,
  isParcial?: boolean,
  tipoAgendamento?: string,
  relatorioSessao?: string
): string {
  // Limpar texto de tags existentes para evitar duplicidade, mantendo anotações manuais de pagamento
  const clean = (cleanObservacoes || "")
    .replace(RELATORIO_SESSAO_STRIP_REGEX, "")
    .replace(/^\[Tipo:\s*(Anamnese|Sessão Padrão)\]\n?/gi, "")
    .replace(/\[StatusPagamento:\s*(quitado|parcial|pendente)\]\n?/gi, "")
    .replace(/\[Meio:\s*[^\]]+\]\n?/gi, "")
    .replace(/\[PagamentoParcial:\s*[^\]]+\]\n?/gi, "")
    .replace(/\[Pagamentos:\s*\[[\s\S]*?\]\]\n?/gi, "")
    .trim();

  const parts: string[] = [];

  if (tipoAgendamento) {
    parts.push(tipoAgendamento === "anamnese" ? "[Tipo: Anamnese]" : "[Tipo: Sessão Padrão]");
  }

  if (meio) {
    parts.push(`[Meio: ${meio.trim()}]`);
  }

  if (isParcial) {
    parts.push(`[StatusPagamento: parcial]`);
  } else if (Array.isArray(pagamentos) && pagamentos.length > 0) {
    parts.push(`[StatusPagamento: quitado]`);
  }

  if (Array.isArray(pagamentos) && pagamentos.length > 0) {
    parts.push(`[Pagamentos: ${JSON.stringify(pagamentos)}]`);
    if (isParcial) {
      const desc = pagamentos
        .map((p) => {
          const valStr = p.valor ? `R$ ${p.valor}` : "";
          const dataStr = p.data ? p.data.split("-").slice(1).reverse().join("/") : "";
          const extra = [valStr, dataStr].filter(Boolean).join(" - ");
          return extra ? `${p.forma} (${extra})` : p.forma;
        })
        .join(" | ");
      parts.push(`[PagamentoParcial: ${desc}]`);
    }
  } else if (typeof pagamentos === "string" && pagamentos.trim() && isParcial) {
    parts.push(`[PagamentoParcial: ${pagamentos.trim()}]`);
  }

  if (clean) {
    parts.push(clean);
  }

  const cleanRelatorio = (relatorioSessao || "").trim();
  if (cleanRelatorio) {
    parts.push(`<!--RELATORIO_SESSAO:${encodeURIComponent(cleanRelatorio)}-->`);
  }

  return parts.join("\n");
}

// Backwards-compatible aliases for existing components
export function parsePagamentoSessao(raw?: string | null, _valorPadrao?: number, _dataPadrao?: string) {
  const parsed = parsePagamentoSimples(raw);
  const isParcial = parsed.isParcial || Boolean(parsed.pagamentoParcial);
  const totalPago = parsed.pagamentos.reduce((acc, p) => {
    const rawVal = String(p.valor || "").trim();
    const norm = rawVal.includes(",") ? rawVal.replace(/\./g, "").replace(",", ".") : rawVal;
    const val = Number(norm) || 0;
    return acc + val;
  }, 0);
  const info: InfoPagamentoSessao = {
    tipo: isParcial ? "parcial_dividido" : "unico",
    valorTotalSessao: 0,
    pagamentos: [],
    totalPago,
    saldoRestante: 0,
    isQuitado: !isParcial,
    isParcial,
    resumoMeios: parsed.meio,
  };
  return {
    info,
    cleanObservacoes: parsed.cleanObservacoes,
    statusPagamentoTag: isParcial ? "parcial" : (raw?.includes("[StatusPagamento: quitado]") ? "quitado" : null),
  };
}

export function encodePagamentoSessao(
  cleanObservacoes: string,
  info: InfoPagamentoSessao,
  tipoAgendamento?: string
): string {
  return encodePagamentoSimples(
    cleanObservacoes,
    info.resumoMeios || "Pix",
    undefined,
    info.isParcial,
    tipoAgendamento
  );
}
