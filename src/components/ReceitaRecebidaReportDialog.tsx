import { useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Banknote,
  CreditCard,
  Printer,
  QrCode,
  Search,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export type PaymentCategoryKey = "pix" | "especie" | "debito" | "credito" | "outros";

export interface ReceitaRecebidaItem {
  id: string;
  pacienteNome: string;
  descricao: string;
  valor: number;
  metodoRaw: string | null | undefined;
  pagoEm?: string | null;
  competencia?: string | null;
}

interface ReceitaRecebidaReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inicio: string;
  fim: string;
  items: ReceitaRecebidaItem[];
}

const brl = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const normalizeStr = (s?: string | null) =>
  (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

export function classifyPaymentMethod(raw?: string | null): PaymentCategoryKey {
  const norm = normalizeStr(raw);
  if (!norm) return "outros";
  if (norm === "pix" || (norm.includes("pix") && !norm.includes("especie") && !norm.includes("dinheiro"))) {
    return "pix";
  }
  if (norm.includes("dinheiro") || norm.includes("especie")) {
    return "especie";
  }
  if (norm.includes("debito")) {
    return "debito";
  }
  if (norm.includes("credito")) {
    return "credito";
  }
  return "outros";
}

const CATEGORY_META: Record<
  PaymentCategoryKey,
  {
    label: string;
    shortLabel: string;
    colorText: string;
    colorBg: string;
    colorBorder: string;
    barColor: string;
    badgeClass: string;
  }
> = {
  pix: {
    label: "Pix",
    shortLabel: "Pix",
    colorText: "text-emerald-700 dark:text-emerald-300",
    colorBg: "bg-emerald-50/70 dark:bg-emerald-950/30",
    colorBorder: "border-emerald-500/30",
    barColor: "bg-emerald-500",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800",
  },
  especie: {
    label: "Espécie",
    shortLabel: "Espécie",
    colorText: "text-amber-700 dark:text-amber-300",
    colorBg: "bg-amber-50/70 dark:bg-amber-950/30",
    colorBorder: "border-amber-500/30",
    barColor: "bg-amber-500",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800",
  },
  debito: {
    label: "Cartão de Débito",
    shortLabel: "Débito",
    colorText: "text-blue-700 dark:text-blue-300",
    colorBg: "bg-blue-50/70 dark:bg-blue-950/30",
    colorBorder: "border-blue-500/30",
    barColor: "bg-blue-500",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800",
  },
  credito: {
    label: "Cartão de Crédito",
    shortLabel: "Crédito",
    colorText: "text-purple-700 dark:text-purple-300",
    colorBg: "bg-purple-50/70 dark:bg-purple-950/30",
    colorBorder: "border-purple-500/30",
    barColor: "bg-purple-500",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800",
  },
  outros: {
    label: "Outros",
    shortLabel: "Outros",
    colorText: "text-slate-700 dark:text-slate-300",
    colorBg: "bg-slate-50/70 dark:bg-slate-900/40",
    colorBorder: "border-slate-400/30",
    barColor: "bg-slate-400",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  },
};

function formatDateSafe(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    const clean = dateStr.length === 10 ? `${dateStr}T12:00:00` : dateStr;
    return format(parseISO(clean), "dd/MM/yyyy");
  } catch {
    return dateStr;
  }
}

export function ReceitaRecebidaReportDialog({
  open,
  onOpenChange,
  inicio,
  fim,
  items,
}: ReceitaRecebidaReportDialogProps) {
  const [selectedCategory, setSelectedCategory] = useState<PaymentCategoryKey | "todos">("todos");
  const [search, setSearch] = useState("");

  const enrichedItems = useMemo(() => {
    return items
      .map((item) => ({
        ...item,
        category: classifyPaymentMethod(item.metodoRaw),
      }))
      .sort((a, b) => {
        const da = a.pagoEm || a.competencia || "";
        const db = b.pagoEm || b.competencia || "";
        return db.localeCompare(da);
      });
  }, [items]);

  const summary = useMemo(() => {
    const totals: Record<PaymentCategoryKey, { valor: number; count: number }> = {
      pix: { valor: 0, count: 0 },
      especie: { valor: 0, count: 0 },
      debito: { valor: 0, count: 0 },
      credito: { valor: 0, count: 0 },
      outros: { valor: 0, count: 0 },
    };

    let grandTotal = 0;
    for (const item of enrichedItems) {
      totals[item.category].valor += item.valor;
      totals[item.category].count += 1;
      grandTotal += item.valor;
    }

    return { totals, grandTotal, totalCount: enrichedItems.length };
  }, [enrichedItems]);

  const filteredItems = useMemo(() => {
    const q = normalizeStr(search);
    return enrichedItems.filter((item) => {
      if (selectedCategory !== "todos" && item.category !== selectedCategory) return false;
      if (q) {
        const hay = `${normalizeStr(item.pacienteNome)} ${normalizeStr(item.descricao)} ${normalizeStr(item.metodoRaw)}`;
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [enrichedItems, selectedCategory, search]);

  const filteredTotal = useMemo(
    () => filteredItems.reduce((acc, i) => acc + i.valor, 0),
    [filteredItems]
  );

  const periodoLabel = `${formatDateSafe(inicio)} a ${formatDateSafe(fim)}`;

  const handlePrint = () => {
    const printWin = window.open("", "_blank");
    if (!printWin) {
      toast.error("Não foi possível abrir a janela de impressão. Permita pop-ups.");
      return;
    }

    const categoriesToPrint: PaymentCategoryKey[] =
      summary.totals.outros.count > 0
        ? ["pix", "especie", "debito", "credito", "outros"]
        : ["pix", "especie", "debito", "credito"];

    const summaryRowsHtml = categoriesToPrint
      .map((key) => {
        const meta = CATEGORY_META[key];
        const data = summary.totals[key];
        const pct = summary.grandTotal > 0 ? ((data.valor / summary.grandTotal) * 100).toFixed(1) : "0.0";
        return `
          <tr>
            <td><strong>${meta.label}</strong></td>
            <td style="text-align:center">${data.count}</td>
            <td style="text-align:right">${pct}%</td>
            <td style="text-align:right"><strong>${brl(data.valor)}</strong></td>
          </tr>
        `;
      })
      .join("");

    const detailRowsHtml = filteredItems
      .map((item) => {
        const meta = CATEGORY_META[item.category];
        return `
          <tr>
            <td>${formatDateSafe(item.pagoEm || item.competencia)}</td>
            <td>${(item.pacienteNome || "").replace(/</g, "&lt;")}</td>
            <td>${(item.descricao || "Atendimento").replace(/</g, "&lt;")}</td>
            <td>${meta.label}</td>
            <td style="text-align:right"><strong>${brl(item.valor)}</strong></td>
          </tr>
        `;
      })
      .join("");

    printWin.document.write(`
      <!DOCTYPE html>
      <html lang="pt-BR">
        <head>
          <meta charset="utf-8" />
          <title>Relatório de Receita Recebida — ${periodoLabel}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; padding: 28px; color: #0f172a; font-size: 12px; }
            h1 { font-size: 18px; margin: 0 0 4px 0; color: #065f46; }
            .sub { color: #475569; margin: 0 0 18px 0; font-size: 12px; }
            h2 { font-size: 13px; margin: 20px 0 8px 0; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
            th, td { border: 1px solid #cbd5e1; padding: 7px 10px; text-align: left; }
            th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; color: #334155; }
            tfoot td { background: #ecfdf5; font-weight: bold; color: #065f46; }
            @media print { body { padding: 12px; } }
          </style>
        </head>
        <body>
          <h1>Espaço MULTI — Relatório de Receita Recebida</h1>
          <p class="sub">Período selecionado: <strong>${periodoLabel}</strong> | Emitido em ${format(new Date(), "dd/MM/yyyy 'às' HH:mm")}</p>
          <h2>Resumo por Forma de Pagamento</h2>
          <table>
            <thead>
              <tr>
                <th>Forma de Pagamento</th>
                <th style="text-align:center">Qtd. Recebimentos</th>
                <th style="text-align:right">Participação</th>
                <th style="text-align:right">Valor Recebido</th>
              </tr>
            </thead>
            <tbody>${summaryRowsHtml}</tbody>
            <tfoot>
              <tr>
                <td>TOTAL RECEBIDO NO PERÍODO</td>
                <td style="text-align:center">${summary.totalCount}</td>
                <td style="text-align:right">100,0%</td>
                <td style="text-align:right">${brl(summary.grandTotal)}</td>
              </tr>
            </tfoot>
          </table>

          <h2>Detalhamento dos Recebimentos${selectedCategory !== "todos" ? ` (${CATEGORY_META[selectedCategory].label})` : ""}</h2>
          <table>
            <thead>
              <tr>
                <th>Data</th>
                <th>Paciente</th>
                <th>Descrição</th>
                <th>Forma</th>
                <th style="text-align:right">Valor</th>
              </tr>
            </thead>
            <tbody>${detailRowsHtml || '<tr><td colspan="5" style="text-align:center">Nenhum recebimento encontrado.</td></tr>'}</tbody>
            <tfoot>
              <tr>
                <td colspan="4">TOTAL LISTADO (${filteredItems.length})</td>
                <td style="text-align:right">${brl(filteredTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </body>
      </html>
    `);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => printWin.print(), 300);
  };

  const mainCategories: Array<{
    key: PaymentCategoryKey;
    icon: typeof QrCode;
  }> = [
    { key: "pix", icon: QrCode },
    { key: "especie", icon: Banknote },
    { key: "debito", icon: CreditCard },
    { key: "credito", icon: CreditCard },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl w-[96vw] max-h-[90vh] flex flex-col p-4 sm:p-6 overflow-hidden">
        <DialogHeader className="pb-3 border-b border-border/60 shrink-0 pr-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-emerald-600 shrink-0" />
                <span>Relatório de Receita Recebida</span>
              </DialogTitle>
              <DialogDescription className="text-xs mt-0.5">
                Valores recebidos por forma de pagamento no período de{" "}
                <strong className="text-foreground">{periodoLabel}</strong>
              </DialogDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrint}
              className="h-8 text-xs gap-1.5 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Imprimir Relatório
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 py-3 pr-1">
          {/* Cards das 4 formas de pagamento solicitadas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {mainCategories.map(({ key, icon: Icon }) => {
              const meta = CATEGORY_META[key];
              const data = summary.totals[key];
              const pct =
                summary.grandTotal > 0
                  ? ((data.valor / summary.grandTotal) * 100).toFixed(1)
                  : "0.0";
              const isActive = selectedCategory === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    setSelectedCategory((prev) => (prev === key ? "todos" : key))
                  }
                  className={cn(
                    "text-left rounded-xl border p-3.5 transition-all cursor-pointer",
                    meta.colorBg,
                    meta.colorBorder,
                    isActive
                      ? "ring-2 ring-primary shadow-sm"
                      : "hover:shadow-sm hover:brightness-[0.99]"
                  )}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className={cn("text-xs font-bold uppercase tracking-wider", meta.colorText)}>
                      {meta.label}
                    </span>
                    <Icon className={cn("h-4 w-4 shrink-0", meta.colorText)} />
                  </div>
                  <div className={cn("text-lg font-bold tabular-nums", meta.colorText)}>
                    {brl(data.valor)}
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground mt-1">
                    <span>
                      {data.count} {data.count === 1 ? "recebimento" : "recebimentos"}
                    </span>
                    <span className="font-semibold tabular-nums">{pct}%</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Total consolidado + Outros (caso existam) */}
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-emerald-600" />
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  Total Recebido no Período
                </span>
                <Badge variant="secondary" className="text-[10px]">
                  {summary.totalCount} {summary.totalCount === 1 ? "fatura paga" : "faturas pagas"}
                </Badge>
              </div>
              <div className="flex items-center gap-3">
                {summary.totals.outros.count > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCategory((prev) => (prev === "outros" ? "todos" : "outros"))
                    }
                    className={cn(
                      "text-xs px-2 py-0.5 rounded-md border transition-colors cursor-pointer",
                      CATEGORY_META.outros.badgeClass,
                      selectedCategory === "outros" && "ring-2 ring-primary"
                    )}
                  >
                    Outros ({summary.totals.outros.count}):{" "}
                    <strong>{brl(summary.totals.outros.valor)}</strong>
                  </button>
                )}
                <span className="text-xl font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {brl(summary.grandTotal)}
                </span>
              </div>
            </div>

            {summary.grandTotal > 0 && (
              <div className="h-2 w-full rounded-full bg-muted overflow-hidden flex">
                {(["pix", "especie", "debito", "credito", "outros"] as PaymentCategoryKey[]).map(
                  (key) => {
                    const val = summary.totals[key].valor;
                    if (val <= 0) return null;
                    const widthPct = (val / summary.grandTotal) * 100;
                    return (
                      <div
                        key={key}
                        className={cn("h-full transition-all", CATEGORY_META[key].barColor)}
                        style={{ width: `${widthPct}%` }}
                        title={`${CATEGORY_META[key].label}: ${brl(val)} (${widthPct.toFixed(1)}%)`}
                      />
                    );
                  }
                )}
              </div>
            )}
          </div>

          {/* Filtros do detalhamento */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant={selectedCategory === "todos" ? "default" : "outline"}
                size="sm"
                className="h-7 text-xs px-2.5 cursor-pointer"
                onClick={() => setSelectedCategory("todos")}
              >
                Todos ({summary.totalCount})
              </Button>
              {(["pix", "especie", "debito", "credito"] as PaymentCategoryKey[]).map((key) => (
                <Button
                  key={key}
                  type="button"
                  variant={selectedCategory === key ? "default" : "outline"}
                  size="sm"
                  className="h-7 text-xs px-2.5 cursor-pointer"
                  onClick={() => setSelectedCategory(key)}
                >
                  {CATEGORY_META[key].shortLabel} ({summary.totals[key].count})
                </Button>
              ))}
              {summary.totals.outros.count > 0 && (
                <Button
                  type="button"
                  variant={selectedCategory === "outros" ? "default" : "outline"}
                  size="sm"
                  className="h-7 text-xs px-2.5 cursor-pointer"
                  onClick={() => setSelectedCategory("outros")}
                >
                  Outros ({summary.totals.outros.count})
                </Button>
              )}
            </div>

            <div className="relative w-full sm:w-[220px]">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar paciente..."
                className="h-8 pl-8 text-xs"
              />
            </div>
          </div>

          {/* Tabela detalhada */}
          <div className="rounded-lg border border-border overflow-hidden">
            {filteredItems.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                Nenhum recebimento encontrado para os filtros selecionados neste período.
              </div>
            ) : (
              <div className="max-h-[300px] overflow-y-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/30">
                      <TableHead className="text-xs font-semibold whitespace-nowrap">Data</TableHead>
                      <TableHead className="text-xs font-semibold">Paciente</TableHead>
                      <TableHead className="text-xs font-semibold">Descrição</TableHead>
                      <TableHead className="text-xs font-semibold text-center whitespace-nowrap">
                        Forma
                      </TableHead>
                      <TableHead className="text-xs font-semibold text-right whitespace-nowrap">
                        Valor
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredItems.map((item) => {
                      const meta = CATEGORY_META[item.category];
                      return (
                        <TableRow key={item.id} className="hover:bg-muted/20">
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                            {formatDateSafe(item.pagoEm || item.competencia)}
                          </TableCell>
                          <TableCell className="text-xs font-medium text-foreground">
                            {item.pacienteNome}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground max-w-[240px] truncate">
                            {item.descricao || "Atendimento"}
                          </TableCell>
                          <TableCell className="text-center whitespace-nowrap">
                            <Badge variant="outline" className={cn("text-[10px] font-semibold", meta.badgeClass)}>
                              {meta.label}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs font-semibold text-right text-emerald-700 dark:text-emerald-300 whitespace-nowrap tabular-nums">
                            {brl(item.valor)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
