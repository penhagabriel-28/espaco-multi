import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useState, useMemo, useEffect, useRef } from "react";
import {
  format,
  startOfMonth,
  endOfMonth,
  addMonths,
  subMonths,
  parseISO,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Calendar,
  Plus,
  Pencil,
  Trash2,
  TrendingDown,
  TrendingUp,
  Lock,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Clock,
  AlertCircle,
  Settings2,
  DollarSign,
  Wallet,
  Building2,
  Zap,
  ShoppingBag,
  Users,
  Search,
  ArrowUpRight,
  Sparkles,
  Receipt,
  Layers,
} from "lucide-react";
import { GerenciarContasRecorrentesDialog } from "@/components/GerenciarContasRecorrentesDialog";
import {
  ContaRecorrente,
  getContasRecorrentes,
  saveContasRecorrentes,
  cruzarContasComDespesas,
  calcularInfoEmprestimo,
  brl,
  parseDespesaMeta,
  encodeDespesaDescricao,
} from "@/lib/despesasRecorrentes";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/despesas")({
  component: DespesasPage,
});

function DespesasPasswordGate({ onUnlock }: { onUnlock: () => void }) {
  const [password, setPassword] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifying(true);
    try {
      if (password === "12345") {
        onUnlock();
        toast.success("Acesso liberado!");
      } else {
        toast.error("Senha incorreta!");
      }
    } catch (err: any) {
      console.error(err);
      toast.error("Erro ao validar senha.");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <Card className="w-full max-w-md border-primary/20 shadow-lg">
        <CardHeader className="text-center space-y-1">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary mb-3">
            <Lock className="h-6 w-6" />
          </div>
          <CardTitle className="text-2xl font-bold">Acesso Restrito</CardTitle>
          <CardDescription>
            Digite a senha para visualizar e gerenciar as despesas da clínica.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="password">Senha de Acesso</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="text-center tracking-widest pr-10"
                  autoFocus
                  disabled={verifying}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={verifying}>
              {verifying ? "Verificando..." : "Confirmar Senha"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function DespesasPage() {
  const [unlocked, setUnlocked] = useState(() => {
    if (typeof window !== "undefined") {
      return window.sessionStorage.getItem("despesas_unlocked") === "true";
    }
    return false;
  });

  const queryClient = useQueryClient();
  const today = useMemo(() => new Date(), []);
  const [inicio, setInicio] = useState(format(startOfMonth(today), "yyyy-MM-dd"));
  const [fim, setFim] = useState(format(endOfMonth(today), "yyyy-MM-dd"));

  // Contas Recorrentes
  const [contasRecorrentes, setContasRecorrentes] = useState<ContaRecorrente[]>(() =>
    getContasRecorrentes()
  );
  const [dialogRecorrentesOpen, setDialogRecorrentesOpen] = useState(false);

  // Form states for manual expense
  const [descricao, setDescricao] = useState("");
  const [valor, setValor] = useState("");
  const [data, setData] = useState(format(new Date(), "yyyy-MM-dd"));
  const [categoria, setCategoria] = useState("Outros");
  const [statusPagamento, setStatusPagamento] = useState<"pago" | "pendente">("pago");
  const [tipoDespesa, setTipoDespesa] = useState<"fixo" | "variavel">("fixo");

  // Filters for registered expenses table
  const [buscaDespesa, setBuscaDespesa] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState("TODAS");

  const formRef = useRef<HTMLDivElement | null>(null);

  // Navegação de mês
  const mesAtualDate = useMemo(() => {
    try {
      return parseISO(inicio);
    } catch {
      return new Date();
    }
  }, [inicio]);

  const nomeMesAno = useMemo(() => {
    return format(mesAtualDate, "MMMM 'de' yyyy", { locale: ptBR });
  }, [mesAtualDate]);

  const handleMudarMes = (delta: number) => {
    const novoMes = delta > 0 ? addMonths(mesAtualDate, delta) : subMonths(mesAtualDate, Math.abs(delta));
    setInicio(format(startOfMonth(novoMes), "yyyy-MM-dd"));
    setFim(format(endOfMonth(novoMes), "yyyy-MM-dd"));
  };

  const handleIrMesAtual = () => {
    setInicio(format(startOfMonth(today), "yyyy-MM-dd"));
    setFim(format(endOfMonth(today), "yyyy-MM-dd"));
  };

  // Fetch Expenses
  const { data: despesas = [], isLoading: loadingDespesas } = useQuery({
    queryKey: ["despesas-page", inicio, fim],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("despesas")
        .select("*")
        .gte("data", inicio)
        .lte("data", fim)
        .order("data", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  // Salvar Contas Recorrentes
  const handleSaveContasRecorrentes = (novasContas: ContaRecorrente[]) => {
    setContasRecorrentes(novasContas);
    saveContasRecorrentes(novasContas);
  };

  // Atualizar Dia de Vencimento de uma Conta Recorrente diretamente no painel
  const handleUpdateDiaVencimento = (contaId: string, novoDia: number) => {
    const novasContas = contasRecorrentes.map((c) => {
      if (c.id === contaId) {
        return { ...c, diaVencimento: novoDia };
      }
      return c;
    });
    handleSaveContasRecorrentes(novasContas);
    const contaNome = contasRecorrentes.find((c) => c.id === contaId)?.nome || "Conta";
    toast.success(`Vencimento de "${contaNome}" alterado para o dia ${novoDia}!`);
  };

  // Cruzamento de Contas Recorrentes com Despesas do Mês
  const matchesRecorrentes = useMemo(() => {
    return cruzarContasComDespesas(contasRecorrentes, despesas, inicio);
  }, [contasRecorrentes, despesas, inicio]);

  // Totais e KPIs
  const totais = useMemo(() => {
    // Fixas Previstas: soma dos valores previstos das contas fixas ativas (incluindo Pagamento de Pessoal com repasse do mês anterior)
    const fixasAtivas = matchesRecorrentes.filter((m) => m.conta.tipo === "fixo");
    const totalFixasPrevistas = fixasAtivas.reduce(
      (acc, cur) => acc + (cur.valorPrevistoFinal || cur.conta.valorPadrao || 0),
      0
    );

    // Fixas Pagas no mês:
    let totalFixasPagas = 0;
    matchesRecorrentes.forEach((m) => {
      if (m.conta.tipo === "fixo" && (m.status === "pago" || m.status === "parcial")) {
        totalFixasPagas += m.valorEfetivo;
      }
    });

    const totalFixasPendentes = Math.max(0, totalFixasPrevistas - totalFixasPagas);

    // Variáveis Lançadas no mês:
    let totalVariaveisLancadas = 0;
    matchesRecorrentes.forEach((m) => {
      if (m.conta.tipo === "variavel" && m.status === "pago") {
        totalVariaveisLancadas += m.valorEfetivo;
      }
    });

    // Total Geral Previsto = Fixas Previstas + Variáveis já lançadas
    const totalPrevistoConsolidado = totalFixasPrevistas + totalVariaveisLancadas;

    // Total Efetivo Real de todos os lançamentos do banco no período
    const totalRealPeriodo = despesas.reduce((acc: number, cur: any) => acc + (Number(cur.valor) || 0), 0);

    // Total pago vs pendente das despesas registradas
    let totalDespesasPagas = 0;
    let totalDespesasPendentes = 0;
    despesas.forEach((d: any) => {
      const meta = parseDespesaMeta(d.descricao, d.categoria);
      const val = Number(d.valor) || 0;
      if (meta.status === "pago") {
        totalDespesasPagas += val;
      } else {
        totalDespesasPendentes += val;
      }
    });

    const qtdFixasTotal = fixasAtivas.length;
    const qtdFixasPagas = matchesRecorrentes.filter(
      (m) => m.conta.tipo === "fixo" && (m.status === "pago" || m.status === "parcial")
    ).length;

    const progressoFixas =
      totalFixasPrevistas > 0
        ? Math.min(100, Math.round((totalFixasPagas / totalFixasPrevistas) * 100))
        : 100;

    return {
      totalFixasPrevistas,
      totalFixasPagas,
      totalFixasPendentes,
      totalVariaveisLancadas,
      totalPrevistoConsolidado,
      totalRealPeriodo,
      totalDespesasPagas,
      totalDespesasPendentes,
      qtdFixasTotal,
      qtdFixasPagas,
      progressoFixas,
    };
  }, [matchesRecorrentes, despesas]);

  // Insert Expense mutation
  const createExpenseMutation = useMutation({
    mutationFn: async (newExpense: {
      descricao: string;
      valor: number;
      data: string;
      categoria: string;
    }) => {
      const { data, error } = await supabase.from("despesas").insert(newExpense);
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["despesas-page"] });
      toast.success("Despesa cadastrada com sucesso!");
      setDescricao("");
      setValor("");
      setData(format(new Date(), "yyyy-MM-dd"));
      setCategoria("Outros");
      setStatusPagamento("pago");
      setTipoDespesa("fixo");
    },
    onError: (err: any) => {
      console.error(err);
      toast.error("Erro ao cadastrar despesa: " + err.message);
    },
  });

  // Delete Expense mutation
  const deleteExpenseMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("despesas").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["despesas-page"] });
      toast.success("Despesa excluída com sucesso!");
    },
    onError: (err: any) => {
      console.error(err);
      toast.error("Erro ao excluir despesa: " + err.message);
    },
  });

  // Update Expense mutation
  const updateExpenseMutation = useMutation({
    mutationFn: async (updatedExpense: {
      id: string;
      descricao: string;
      valor: number;
      data: string;
      categoria: string;
    }) => {
      const { error } = await supabase
        .from("despesas")
        .update({
          descricao: updatedExpense.descricao,
          valor: updatedExpense.valor,
          data: updatedExpense.data,
          categoria: updatedExpense.categoria,
        })
        .eq("id", updatedExpense.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["despesas-page"] });
      toast.success("Despesa atualizada com sucesso!");
      setEditExpenseDialog({ open: false, despesa: null });
    },
    onError: (err: any) => {
      console.error(err);
      toast.error("Erro ao atualizar despesa: " + err.message);
    },
  });

  // Quick toggle status (pago <-> pendente)
  const toggleExpenseStatusMutation = useMutation({
    mutationFn: async (despesa: any) => {
      const meta = parseDespesaMeta(despesa.descricao, despesa.categoria);
      const newStatus = meta.status === "pago" ? "pendente" : "pago";
      const newDesc = encodeDespesaDescricao(meta.descricaoLimpa, {
        status: newStatus,
        tipo: meta.tipo,
      });
      const { error } = await supabase
        .from("despesas")
        .update({ descricao: newDesc })
        .eq("id", despesa.id);
      if (error) throw error;
      return newStatus;
    },
    onSuccess: (newStatus) => {
      queryClient.invalidateQueries({ queryKey: ["despesas-page"] });
      toast.success(
        newStatus === "pago"
          ? "Despesa marcada como PAGA!"
          : "Despesa marcada como PENDENTE!"
      );
    },
    onError: (err: any) => {
      toast.error("Erro ao alterar status: " + err.message);
    },
  });

  // Quick toggle tipo (fixo <-> variavel)
  const toggleExpenseTipoMutation = useMutation({
    mutationFn: async (despesa: any) => {
      const meta = parseDespesaMeta(despesa.descricao, despesa.categoria);
      const newTipo = meta.tipo === "fixo" ? "variavel" : "fixo";
      const newDesc = encodeDespesaDescricao(meta.descricaoLimpa, {
        status: meta.status,
        tipo: newTipo,
      });
      const { error } = await supabase
        .from("despesas")
        .update({ descricao: newDesc })
        .eq("id", despesa.id);
      if (error) throw error;
      return newTipo;
    },
    onSuccess: (newTipo) => {
      queryClient.invalidateQueries({ queryKey: ["despesas-page"] });
      toast.success(
        newTipo === "fixo"
          ? "Despesa marcada como FIXA!"
          : "Despesa marcada como VARIÁVEL!"
      );
    },
    onError: (err: any) => {
      toast.error("Erro ao alterar tipo: " + err.message);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!descricao.trim()) {
      toast.error("Digite uma descrição para a despesa.");
      return;
    }
    const parsedValor = parseFloat(valor.replace(",", "."));
    if (isNaN(parsedValor) || parsedValor <= 0) {
      toast.error("Digite um valor válido maior que zero.");
      return;
    }

    const finalDescricao = encodeDespesaDescricao(descricao, {
      status: statusPagamento,
      tipo: tipoDespesa,
    });

    createExpenseMutation.mutate({
      descricao: finalDescricao,
      valor: parsedValor,
      data,
      categoria,
    });
  };

  // Preencher formulário rápido a partir da conta recorrente
  const handleLancarRecorrente = (
    conta: ContaRecorrente,
    infoEmprestimo: any,
    infoPessoal?: any
  ) => {
    let descSugerida = conta.nome;
    if (conta.isEmprestimo && infoEmprestimo) {
      descSugerida = `Empréstimo ${infoEmprestimo.parcelaAtual}/${infoEmprestimo.totalParcelas}`;
    } else if (infoPessoal) {
      descSugerida = `Pagamento de Pessoal - Repasses de ${infoPessoal.mesAnteriorNome}`;
    }

    let valSugerido = "";
    if (conta.tipo === "fixo") {
      valSugerido = String(infoPessoal ? infoPessoal.valor : conta.valorPadrao || "");
    }

    const diaVenc = conta.diaVencimento || 10;
    const anoMes = inicio.substring(0, 7);
    const dataSugerida = `${anoMes}-${String(diaVenc).padStart(2, "0")}`;

    setDescricao(descSugerida);
    setValor(valSugerido);
    setData(dataSugerida);
    setCategoria(conta.categoria || "Outros");
    setTipoDespesa(conta.tipo === "fixo" ? "fixo" : "variavel");
    setStatusPagamento("pago");

    toast.info(`Preenchendo despesa: "${descSugerida}". Complete e confirme o lançamento.`);

    if (formRef.current) {
      formRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  // Edit Expense Dialog
  const [editExpenseDialog, setEditExpenseDialog] = useState<{ open: boolean; despesa: any }>({
    open: false,
    despesa: null,
  });
  const [expenseForm, setExpenseForm] = useState<{
    descricao: string;
    valor: string;
    data: string;
    categoria: string;
    status: "pago" | "pendente";
    tipo: "fixo" | "variavel";
  }>({
    descricao: "",
    valor: "",
    data: format(new Date(), "yyyy-MM-dd"),
    categoria: "Outros",
    status: "pago",
    tipo: "fixo",
  });

  const handleOpenEditExpense = (despesa: any) => {
    const meta = parseDespesaMeta(despesa.descricao, despesa.categoria);
    setExpenseForm({
      descricao: meta.descricaoLimpa,
      valor: String(despesa.valor),
      data: despesa.data,
      categoria: despesa.categoria || "Outros",
      status: meta.status,
      tipo: meta.tipo,
    });
    setEditExpenseDialog({ open: true, despesa });
  };

  // Filtro de despesas da tabela geral
  const despesasFiltradas = useMemo(() => {
    return despesas.filter((d: any) => {
      const matchBusca =
        !buscaDespesa ||
        d.descricao?.toLowerCase().includes(buscaDespesa.toLowerCase()) ||
        d.categoria?.toLowerCase().includes(buscaDespesa.toLowerCase());

      const matchCat =
        filtroCategoria === "TODAS" ||
        (d.categoria || "Outros").toLowerCase() === filtroCategoria.toLowerCase();

      return matchBusca && matchCat;
    });
  }, [despesas, buscaDespesa, filtroCategoria]);

  const isMutating = createExpenseMutation.isPending || deleteExpenseMutation.isPending;

  if (!unlocked) {
    return (
      <DespesasPasswordGate
        onUnlock={() => {
          setUnlocked(true);
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem("despesas_unlocked", "true");
          }
        }}
      />
    );
  }

  return (
    <div className="space-y-6 pb-12 w-full max-w-full overflow-x-hidden">
      {/* Top Header & Month Navigator */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between w-full max-w-full">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <TrendingDown className="h-5 w-5 sm:h-6 sm:w-6 text-rose-500 shrink-0" />
            Controle de Despesas & Previsão Mensal
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Acompanhe a previsão de despesas fixas, variáveis e histórico de pagamentos da clínica.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setDialogRecorrentesOpen(true)}
            className="gap-1.5 text-xs h-9 border-border shadow-sm hover:border-primary/50"
          >
            <Settings2 className="h-3.5 w-3.5 text-primary" />
            Gerenciar Contas Recorrentes
          </Button>
        </div>
      </div>

      {/* Date Navigator Card */}
      <Card className="w-full max-w-full border-border shadow-sm bg-card/60 backdrop-blur-sm overflow-hidden">
        <CardContent className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 sm:h-9 sm:w-9 shrink-0"
              onClick={() => handleMudarMes(-1)}
              title="Mês Anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>

            <div className="px-2.5 py-1.5 rounded-lg bg-muted/50 border border-border/80 flex items-center gap-2 text-xs sm:text-sm font-semibold capitalize min-w-[150px] sm:min-w-[180px] justify-center">
              <Calendar className="h-4 w-4 text-primary shrink-0" />
              <span>{nomeMesAno}</span>
            </div>

            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 sm:h-9 sm:w-9 shrink-0"
              onClick={() => handleMudarMes(1)}
              title="Próximo Mês"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={handleIrMesAtual}
              className="text-xs h-8 sm:h-9 px-2 text-muted-foreground hover:text-foreground"
            >
              Mês Atual
            </Button>
          </div>

          <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
            <span className="font-medium">Período:</span>
            <Input
              type="date"
              value={inicio}
              onChange={(e) => setInicio(e.target.value)}
              className="h-8 text-xs w-[125px]"
            />
            <span>até</span>
            <Input
              type="date"
              value={fim}
              onChange={(e) => setFim(e.target.value)}
              className="h-8 text-xs w-[125px]"
            />
          </div>
        </CardContent>
      </Card>

      {/* KPIs Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 w-full max-w-full">
        {/* Card 1: Despesas Fixas Previstas */}
        <Card className="w-full border-border shadow-sm bg-gradient-to-br from-card via-card to-primary/5">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Despesas Fixas Previstas
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
              <Building2 className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-1 space-y-2">
            <div className="text-2xl font-bold tracking-tight text-foreground">
              {brl(totais.totalFixasPrevistas)}
            </div>
            <div className="text-[11px] text-muted-foreground flex items-center justify-between">
              <span>{totais.qtdFixasTotal} contas fixas configuradas</span>
              <Badge variant="outline" className="text-[10px] font-normal py-0">
                Aluguel + Pessoal + Empr. + Cont.
              </Badge>
            </div>
          </CardContent>
        </Card>

        {/* Card 2: Fixas Pagas vs Pendentes */}
        <Card className="w-full border-border shadow-sm">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Fixas Quitadas no Mês
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-1 space-y-2">
            <div className="text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
              {brl(totais.totalFixasPagas)}
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-muted-foreground">
                <span>
                  {totais.qtdFixasPagas} de {totais.qtdFixasTotal} pagas
                </span>
                <span className="font-semibold">{totais.progressoFixas}%</span>
              </div>
              <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                  style={{ width: `${totais.progressoFixas}%` }}
                />
              </div>
              {totais.totalFixasPendentes > 0 && (
                <div className="text-[10px] text-amber-600 dark:text-amber-400 pt-0.5">
                  Falta pagar: {brl(totais.totalFixasPendentes)}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Card 3: Variáveis do Mês */}
        <Card className="w-full border-border shadow-sm">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Variáveis do Mês (Lançadas)
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-sky-500/10 flex items-center justify-center text-sky-600 dark:text-sky-400">
              <Zap className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-1 space-y-2">
            <div className="text-2xl font-bold tracking-tight text-sky-600 dark:text-sky-400">
              {brl(totais.totalVariaveisLancadas)}
            </div>
            <div className="text-[11px] text-muted-foreground truncate">
              {matchesRecorrentes
                .filter((m) => m.conta.tipo === "variavel")
                .map((m) => m.conta.nome)
                .join(", ") || "Nenhuma variável"}
            </div>
          </CardContent>
        </Card>

        {/* Card 4: Previsão Total do Mês */}
        <Card className="w-full border-border shadow-sm bg-gradient-to-br from-card via-card to-rose-500/5">
          <CardHeader className="p-4 pb-2 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Previsão Total do Mês
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-rose-500/10 flex items-center justify-center text-rose-600 dark:text-rose-400">
              <Wallet className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-1 space-y-2">
            <div className="text-2xl font-bold tracking-tight text-rose-600 dark:text-rose-400">
              {brl(totais.totalPrevistoConsolidado)}
            </div>
            <div className="text-[11px] text-muted-foreground flex items-center justify-between">
              <span>Fixas + Variáveis apuradas</span>
              <span className="text-[10px]">Total Real: {brl(totais.totalRealPeriodo)}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Tabela de Previsão de Despesas Mensais (Contas Recorrentes) */}
      <Card className="w-full max-w-full border-border shadow-sm overflow-hidden">
        <CardHeader className="p-4 sm:p-5 pb-3 border-b bg-muted/20">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-sm sm:text-base font-bold flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary shrink-0" />
                Previsão de Despesas Recorrentes — {nomeMesAno}
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Contas fixas pré-preenchidas e variáveis do mês. Clique em "Lançar Despesa" para
                registrar no caixa oficial.
              </CardDescription>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDialogRecorrentesOpen(true)}
                className="text-xs h-8 gap-1.5"
              >
                <Plus className="h-3.5 w-3.5" /> Adicionar / Excluir Contas
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {/* Visualização em Tabela para Desktop (>= md) */}
          <div className="hidden md:block">
            <Table containerClassName="md:overflow-visible">
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead className="md:pl-4 md:pr-2 lg:pl-5 lg:pr-2.5 2xl:pl-6 2xl:pr-3 text-xs font-semibold">
                    Conta
                  </TableHead>
                  <TableHead className="md:px-2 lg:px-2.5 2xl:px-3 text-center text-xs font-semibold">
                    Tipo
                  </TableHead>
                  <TableHead className="md:px-2 lg:px-3 2xl:px-4 text-xs font-semibold">
                    Vencimento / Detalhes
                  </TableHead>
                  <TableHead className="md:px-2 lg:px-3 2xl:px-4 text-right text-xs font-semibold leading-tight">
                    Valor Previsto
                  </TableHead>
                  <TableHead className="md:px-2 lg:px-3 2xl:px-4 text-right text-xs font-semibold leading-tight">
                    Valor Realizado
                  </TableHead>
                  <TableHead className="md:px-2 lg:px-2.5 2xl:px-3.5 text-center text-xs font-semibold whitespace-nowrap">
                    Status no Mês
                  </TableHead>
                  <TableHead className="md:pl-2 md:pr-4 lg:pl-2.5 lg:pr-5 2xl:pl-3 2xl:pr-6 text-right text-xs font-semibold whitespace-nowrap">
                    Ação
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {matchesRecorrentes.map((m) => {
                  const { conta, valorEfetivo, status, infoEmprestimo, despesasEncontradas } = m;
                  const isFixo = conta.tipo === "fixo";
                  const mesNum = inicio.substring(5, 7);

                  return (
                    <TableRow key={conta.id} className="hover:bg-muted/30 transition-colors">
                      {/* Conta + Categoria */}
                      <TableCell className="md:pl-4 md:pr-2 lg:pl-5 lg:pr-2.5 2xl:pl-6 2xl:pr-3 md:py-3.5 font-semibold text-foreground">
                        <div className="flex items-start gap-2.5">
                          <div className="h-7 w-7 rounded-md bg-muted/60 flex items-center justify-center shrink-0 mt-0.5">
                            {conta.isEmprestimo ? (
                              <Receipt className="h-4 w-4 text-amber-500 shrink-0" />
                            ) : conta.nome.toLowerCase().includes("aluguel") ? (
                              <Building2 className="h-4 w-4 text-indigo-500 shrink-0" />
                            ) : conta.nome.toLowerCase().includes("energia") ? (
                              <Zap className="h-4 w-4 text-yellow-500 shrink-0" />
                            ) : conta.nome.toLowerCase().includes("contador") ? (
                              <Users className="h-4 w-4 text-blue-500 shrink-0" />
                            ) : conta.nome.toLowerCase().includes("mercado") || conta.nome.toLowerCase().includes("supermercado") ? (
                              <ShoppingBag className="h-4 w-4 text-emerald-500 shrink-0" />
                            ) : (
                              <DollarSign className="h-4 w-4 text-muted-foreground shrink-0" />
                            )}
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="text-[13px] lg:text-sm font-semibold leading-snug">
                              {conta.nome}
                            </div>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-muted text-muted-foreground whitespace-nowrap">
                              {conta.categoria}
                            </span>
                          </div>
                        </div>
                      </TableCell>

                      {/* Tipo */}
                      <TableCell className="md:px-2 lg:px-2.5 2xl:px-3 md:py-3.5 text-center">
                        <Select
                          value={conta.tipo}
                          onValueChange={(newTipo: "fixo" | "variavel") => {
                            const updated = contasRecorrentes.map((c) =>
                              c.id === conta.id ? { ...c, tipo: newTipo } : c
                            );
                            handleSaveContasRecorrentes(updated);
                            toast.success(`Conta "${conta.nome}" alterada para ${newTipo === "fixo" ? "Fixa" : "Variável"}`);
                          }}
                        >
                          <SelectTrigger
                            className={cn(
                              "h-6 w-[84px] mx-auto text-[10px] font-bold uppercase cursor-pointer rounded-full px-2 shadow-2xs border",
                              isFixo
                                ? "border-blue-500/40 text-blue-700 bg-blue-50 hover:bg-blue-100/70"
                                : "border-purple-500/40 text-purple-700 bg-purple-50 hover:bg-purple-100/70"
                            )}
                          >
                            <SelectValue>{isFixo ? "Fixo" : "Variável"}</SelectValue>
                          </SelectTrigger>
                          <SelectContent align="start" className="min-w-[100px]">
                            <SelectItem value="fixo" className="text-xs font-semibold text-blue-700">
                              Fixo
                            </SelectItem>
                            <SelectItem value="variavel" className="text-xs font-semibold text-purple-700">
                              Variável
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>

                      {/* Vencimento / Detalhamento / Empréstimo / Repasse Pessoal */}
                      <TableCell className="md:px-2 lg:px-3 2xl:px-4 md:py-3.5 max-w-[210px]">
                        {conta.isEmprestimo && infoEmprestimo ? (
                          <div className="space-y-1.5 py-0.5">
                            <div className="flex items-center gap-x-1.5 gap-y-0.5 flex-wrap leading-tight">
                              <span className="font-bold text-xs text-amber-600 dark:text-amber-400">
                                {infoEmprestimo.textoParcela}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                • {infoEmprestimo.textoFalta}
                              </span>
                            </div>
                            <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                              <div
                                className="h-full bg-amber-500 rounded-full"
                                style={{ width: `${infoEmprestimo.percentualPago}%` }}
                                title={`${infoEmprestimo.percentualPago}% pago`}
                              />
                            </div>
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Venc.:</span>
                              <Select
                                value={String(conta.diaVencimento || 20)}
                                onValueChange={(val) => handleUpdateDiaVencimento(conta.id, parseInt(val, 10))}
                              >
                                <SelectTrigger className="h-6 w-[92px] text-[11px] font-semibold px-2 bg-background/90 border-border/80 hover:border-primary/50 transition-colors shadow-2xs">
                                  <div className="flex items-center gap-1 truncate">
                                    <Calendar className="h-3 w-3 text-primary shrink-0" />
                                    <span>Dia {conta.diaVencimento || 20}</span>
                                  </div>
                                </SelectTrigger>
                                <SelectContent className="max-h-56">
                                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                                    <SelectItem key={d} value={String(d)} className="text-xs">
                                      Dia {d} ({String(d).padStart(2, "0")}/{mesNum})
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        ) : m.infoPessoal ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground leading-tight">
                              <Users className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                              <span>Repasses de {m.infoPessoal.mesAnteriorNome}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground flex-wrap">
                              <span>Sessões realizadas •</span>
                              <Select
                                value={String(conta.diaVencimento || 10)}
                                onValueChange={(val) => handleUpdateDiaVencimento(conta.id, parseInt(val, 10))}
                              >
                                <SelectTrigger className="h-6 w-[92px] text-[11px] font-semibold px-2 bg-background/90 border-border/80 hover:border-primary/50 transition-colors shadow-2xs">
                                  <div className="flex items-center gap-1 truncate">
                                    <Calendar className="h-3 w-3 text-primary shrink-0" />
                                    <span>Dia {conta.diaVencimento || 10}</span>
                                  </div>
                                </SelectTrigger>
                                <SelectContent className="max-h-56">
                                  {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                                    <SelectItem key={d} value={String(d)} className="text-xs">
                                      Dia {d} ({String(d).padStart(2, "0")}/{mesNum})
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center">
                            <Select
                              value={String(conta.diaVencimento || 10)}
                              onValueChange={(val) => handleUpdateDiaVencimento(conta.id, parseInt(val, 10))}
                            >
                              <SelectTrigger
                                aria-label={`Dia do vencimento de ${conta.nome}`}
                                className="h-7 w-[104px] text-xs font-semibold px-2.5 bg-background border-border/80 hover:border-primary/60 transition-colors shadow-2xs"
                              >
                                <div className="flex items-center gap-1.5 truncate">
                                  <Calendar className="h-3.5 w-3.5 text-primary shrink-0" />
                                  <span>Dia {conta.diaVencimento || 10}</span>
                                </div>
                              </SelectTrigger>
                              <SelectContent className="max-h-56">
                                {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                                  <SelectItem key={d} value={String(d)} className="text-xs cursor-pointer">
                                    Dia {d} ({String(d).padStart(2, "0")}/{mesNum})
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                      </TableCell>

                      {/* Valor Previsto */}
                      <TableCell className="md:px-2 lg:px-3 2xl:px-4 md:py-3.5 text-right font-medium tabular-nums whitespace-nowrap text-[13px] lg:text-sm">
                        {isFixo ? (
                          <span className="text-foreground font-semibold">
                            {brl(m.valorPrevistoFinal || conta.valorPadrao)}
                          </span>
                        ) : (
                          <span className="text-xs italic text-muted-foreground">
                            Variável
                          </span>
                        )}
                      </TableCell>

                      {/* Valor Realizado */}
                      <TableCell className="md:px-2 lg:px-3 2xl:px-4 md:py-3.5 text-right font-semibold tabular-nums whitespace-nowrap text-[13px] lg:text-sm">
                        {despesasEncontradas.length > 0 ? (
                          <div className="flex flex-col items-end">
                            <span className="text-emerald-600 dark:text-emerald-400">
                              {brl(valorEfetivo)}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              {despesasEncontradas.length === 1
                                ? `Pago em ${format(
                                    parseISO(despesasEncontradas[0].data),
                                    "dd/MM"
                                  )}`
                                : `${despesasEncontradas.length} lançamentos`}
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </TableCell>

                      {/* Status */}
                      <TableCell className="md:px-2 lg:px-2.5 2xl:px-3.5 md:py-3.5 text-center whitespace-nowrap">
                        {status === "pago" ? (
                          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1 text-[11px] px-2 py-0.5">
                            <CheckCircle2 className="h-3 w-3 shrink-0" /> Pago / Lançado
                          </Badge>
                        ) : status === "parcial" ? (
                          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 gap-1 text-[11px] px-2 py-0.5">
                            <Clock className="h-3 w-3 shrink-0" /> Pago Parcial
                          </Badge>
                        ) : status === "pendente_lancado" ? (
                          <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40 gap-1 text-[11px] px-2 py-0.5">
                            <Clock className="h-3 w-3 shrink-0" /> A Pagar (Lançado)
                          </Badge>
                        ) : isFixo ? (
                          <Badge variant="outline" className="text-amber-600 dark:text-amber-400 border-amber-500/40 gap-1 text-[11px] px-2 py-0.5">
                            <Clock className="h-3 w-3 shrink-0" /> Pendente
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground border-border gap-1 text-[11px] px-2 py-0.5">
                            <AlertCircle className="h-3 w-3 shrink-0" /> A Lançar
                          </Badge>
                        )}
                      </TableCell>

                      {/* Ação */}
                      <TableCell className="md:pl-2 md:pr-4 lg:pl-2.5 lg:pr-5 2xl:pl-3 2xl:pr-6 md:py-3.5 text-right whitespace-nowrap">
                        {despesasEncontradas.length === 0 ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2.5 text-xs gap-1 border-primary/30 hover:bg-primary hover:text-primary-foreground transition-all"
                            onClick={() => handleLancarRecorrente(conta, infoEmprestimo, m.infoPessoal)}
                          >
                            <Plus className="h-3 w-3 shrink-0" /> Lançar Despesa
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground"
                            onClick={() => handleOpenEditExpense(despesasEncontradas[0])}
                            title="Editar lançamento realizado"
                          >
                            <Pencil className="h-3 w-3 mr-1" /> Editar
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Visualização Otimizada para Mobile (< md) — Cards uniformes sem precisar de zoom */}
          <div className="divide-y divide-border/60 block md:hidden">
            {matchesRecorrentes.map((m) => {
              const { conta, valorEfetivo, status, infoEmprestimo, despesasEncontradas } = m;
              const isFixo = conta.tipo === "fixo";
              const mesNum = inicio.substring(5, 7);

              return (
                <div key={conta.id} className="p-3.5 space-y-3 bg-card hover:bg-muted/10 transition-colors">
                  {/* Linha Superior: Ícone + Nome + Badge Tipo + Badge Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="h-8 w-8 rounded-lg bg-muted/70 flex items-center justify-center shrink-0">
                        {conta.isEmprestimo ? (
                          <Receipt className="h-4 w-4 text-amber-500" />
                        ) : conta.nome.toLowerCase().includes("aluguel") ? (
                          <Building2 className="h-4 w-4 text-indigo-500" />
                        ) : conta.nome.toLowerCase().includes("energia") ? (
                          <Zap className="h-4 w-4 text-yellow-500" />
                        ) : conta.nome.toLowerCase().includes("contador") ? (
                          <Users className="h-4 w-4 text-blue-500" />
                        ) : conta.nome.toLowerCase().includes("mercado") || conta.nome.toLowerCase().includes("supermercado") ? (
                          <ShoppingBag className="h-4 w-4 text-emerald-500" />
                        ) : (
                          <DollarSign className="h-4 w-4 text-muted-foreground" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-sm text-foreground truncate">{conta.nome}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <Select
                            value={conta.tipo}
                            onValueChange={(newTipo: "fixo" | "variavel") => {
                              const updated = contasRecorrentes.map((c) =>
                                c.id === conta.id ? { ...c, tipo: newTipo } : c
                              );
                              handleSaveContasRecorrentes(updated);
                              toast.success(`Conta "${conta.nome}" alterada para ${newTipo === "fixo" ? "Fixa" : "Variável"}`);
                            }}
                          >
                            <SelectTrigger
                              className={cn(
                                "h-5 w-[76px] text-[9px] font-bold uppercase cursor-pointer rounded-full px-1.5 shadow-2xs border",
                                isFixo
                                  ? "border-blue-500/40 text-blue-700 bg-blue-50"
                                  : "border-purple-500/40 text-purple-700 bg-purple-50"
                              )}
                            >
                              <SelectValue>{isFixo ? "Fixo" : "Variável"}</SelectValue>
                            </SelectTrigger>
                            <SelectContent align="start" className="min-w-[90px]">
                              <SelectItem value="fixo" className="text-xs font-semibold text-blue-700">
                                Fixo
                              </SelectItem>
                              <SelectItem value="variavel" className="text-xs font-semibold text-purple-700">
                                Variável
                              </SelectItem>
                            </SelectContent>
                          </Select>
                          <span className="text-[10px] text-muted-foreground">• {conta.categoria}</span>
                        </div>
                      </div>
                    </div>

                    {/* Status Badge */}
                    <div className="shrink-0">
                      {status === "pago" ? (
                        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 gap-1 text-[10px] py-0.5">
                          <CheckCircle2 className="h-3 w-3" /> Pago
                        </Badge>
                      ) : status === "parcial" ? (
                        <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 gap-1 text-[10px] py-0.5">
                          <Clock className="h-3 w-3" /> Parcial
                        </Badge>
                      ) : status === "pendente_lancado" ? (
                        <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40 gap-1 text-[10px] py-0.5">
                          <Clock className="h-3 w-3" /> A Pagar
                        </Badge>
                      ) : isFixo ? (
                        <Badge variant="outline" className="text-amber-600 dark:text-amber-400 border-amber-500/40 gap-1 text-[10px] py-0.5">
                          <Clock className="h-3 w-3" /> Pendente
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground border-border gap-1 text-[10px] py-0.5">
                          <AlertCircle className="h-3 w-3" /> A Lançar
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Detalhes Especiais (Empréstimo ou Repasse Pessoal) */}
                  {conta.isEmprestimo && infoEmprestimo && (
                    <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-amber-700 dark:text-amber-400">
                          {infoEmprestimo.textoParcela}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {infoEmprestimo.textoFalta}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                        <div
                          className="h-full bg-amber-500 rounded-full"
                          style={{ width: `${infoEmprestimo.percentualPago}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {m.infoPessoal && (
                    <div className="p-2.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-xs space-y-0.5">
                      <div className="flex items-center gap-1.5 font-semibold text-indigo-700 dark:text-indigo-300">
                        <Users className="h-3.5 w-3.5 shrink-0" />
                        <span>Repasses de {m.infoPessoal.mesAnteriorNome}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Sessões já realizadas pela equipe no mês anterior.
                      </p>
                    </div>
                  )}

                  {/* Quadro de Valores (Previsto x Realizado) */}
                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-muted/40 border border-border/50 text-xs">
                    <div>
                      <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider block">
                        Valor Previsto
                      </span>
                      <span className="font-bold text-foreground text-sm">
                        {isFixo ? brl(m.valorPrevistoFinal || conta.valorPadrao) : "Variável"}
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider block">
                        Valor Realizado
                      </span>
                      {despesasEncontradas.length > 0 ? (
                        <div>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                            {brl(valorEfetivo)}
                          </span>
                          <span className="text-[10px] text-muted-foreground block">
                            {despesasEncontradas.length === 1
                              ? `Pago em ${format(parseISO(despesasEncontradas[0].data), "dd/MM")}`
                              : `${despesasEncontradas.length} lançamentos`}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground font-medium">—</span>
                      )}
                    </div>
                  </div>

                  {/* Linha Inferior: Vencimento Editável + Botão de Ação */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">Vencimento:</span>
                      <Select
                        value={String(conta.diaVencimento || 10)}
                        onValueChange={(val) => handleUpdateDiaVencimento(conta.id, parseInt(val, 10))}
                      >
                        <SelectTrigger className="h-7 w-[105px] text-xs font-semibold px-2 bg-background border-border/80">
                          <div className="flex items-center gap-1 truncate">
                            <Calendar className="h-3 w-3 text-primary shrink-0" />
                            <span>Dia {conta.diaVencimento || 10}</span>
                          </div>
                        </SelectTrigger>
                        <SelectContent className="max-h-56">
                          {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                            <SelectItem key={d} value={String(d)} className="text-xs">
                              Dia {d} ({String(d).padStart(2, "0")}/{mesNum})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {despesasEncontradas.length === 0 ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs gap-1 border-primary/30 hover:bg-primary hover:text-primary-foreground font-medium shrink-0"
                        onClick={() => handleLancarRecorrente(conta, infoEmprestimo, m.infoPessoal)}
                      >
                        <Plus className="h-3.5 w-3.5" /> Lançar Despesa
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-muted-foreground hover:text-foreground shrink-0"
                        onClick={() => handleOpenEditExpense(despesasEncontradas[0])}
                      >
                        <Pencil className="h-3 w-3 mr-1" /> Editar
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Formulário Manual e Tabela Geral de Despesas Registradas (Largura total no desktop) */}
      <div className="space-y-6 w-full max-w-full" ref={formRef}>
        {/* Formulário de Cadastro Manual */}
        <div className="w-full max-w-full">
          <Card className="w-full max-w-full border-border shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Plus className="h-4 w-4 text-primary" />
                Registrar Despesa
              </CardTitle>
              <CardDescription className="text-xs">
                Lance qualquer despesa avulsa ou confirme um gasto recorrente no caixa.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="grid grid-cols-2 md:grid-cols-12 gap-3 md:gap-4 items-end">
                <div className="space-y-1.5 col-span-2 md:col-span-6">
                  <Label htmlFor="expense-desc" className="text-xs">
                    Descrição *
                  </Label>
                  <Input
                    id="expense-desc"
                    placeholder="Ex: Aluguel da clínica, Energia, etc."
                    value={descricao}
                    onChange={(e) => setDescricao(e.target.value)}
                    required
                    className="h-9 text-sm"
                  />
                </div>

                <div className="space-y-1.5 col-span-1 md:col-span-3">
                  <Label htmlFor="expense-value" className="text-xs">
                    Valor (R$) *
                  </Label>
                  <Input
                    id="expense-value"
                    placeholder="0,00"
                    value={valor}
                    onChange={(e) => setValor(e.target.value)}
                    required
                    className="h-9 text-sm font-semibold text-rose-600 dark:text-rose-400"
                  />
                </div>

                <div className="space-y-1.5 col-span-1 md:col-span-3">
                  <Label htmlFor="expense-date" className="text-xs">
                    Data *
                  </Label>
                  <Input
                    id="expense-date"
                    type="date"
                    value={data}
                    onChange={(e) => setData(e.target.value)}
                    required
                    className="h-9 text-sm"
                  />
                </div>

                <div className="space-y-1.5 col-span-2 md:col-span-3">
                  <Label htmlFor="expense-category" className="text-xs">
                    Categoria
                  </Label>
                  <Select value={categoria} onValueChange={setCategoria}>
                    <SelectTrigger id="expense-category" className="h-9 text-sm w-full">
                      <SelectValue placeholder="Selecione uma categoria" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Aluguel">Aluguel / Condomínio</SelectItem>
                      <SelectItem value="Salários">Salários / Honorários</SelectItem>
                      <SelectItem value="Impostos">Impostos / Taxas</SelectItem>
                      <SelectItem value="Materiais">Materiais / Escritório</SelectItem>
                      <SelectItem value="Limpeza">Limpeza / Conservação</SelectItem>
                      <SelectItem value="Utilidades">Água / Luz / Internet</SelectItem>
                      <SelectItem value="Marketing">Marketing / Divulgação</SelectItem>
                      <SelectItem value="Outros">Outros Gastos</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 col-span-1 md:col-span-3">
                  <Label htmlFor="expense-status" className="text-xs">
                    Status de Pagamento
                  </Label>
                  <Select
                    value={statusPagamento}
                    onValueChange={(val: "pago" | "pendente") => setStatusPagamento(val)}
                  >
                    <SelectTrigger id="expense-status" className="h-9 text-xs w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pago" className="text-emerald-700 font-semibold text-xs">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-500" />
                          Paga (Quitada)
                        </span>
                      </SelectItem>
                      <SelectItem value="pendente" className="text-amber-700 font-semibold text-xs">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-500" />
                          Pendente (A Pagar)
                        </span>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 col-span-1 md:col-span-3">
                  <Label htmlFor="expense-tipo" className="text-xs">
                    Tipo de Despesa
                  </Label>
                  <Select
                    value={tipoDespesa}
                    onValueChange={(val: "fixo" | "variavel") => setTipoDespesa(val)}
                  >
                    <SelectTrigger id="expense-tipo" className="h-9 text-xs w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="fixo" className="text-blue-700 font-semibold text-xs">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-blue-500" />
                          Fixa
                        </span>
                      </SelectItem>
                      <SelectItem value="variavel" className="text-purple-700 font-semibold text-xs">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-purple-500" />
                          Variável
                        </span>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="col-span-2 md:col-span-3">
                  <Button
                    type="submit"
                    disabled={isMutating}
                    className="w-full flex items-center justify-center gap-2 h-9 text-xs font-semibold"
                  >
                    <Plus className="h-4 w-4" /> Salvar no Caixa
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Lista Geral de Todas as Despesas Registradas */}
        <Card className="w-full max-w-full border-border shadow-sm overflow-hidden">
          <CardHeader className="pb-3 border-b md:px-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold">
                  Despesas Registradas ({despesasFiltradas.length})
                </CardTitle>
                <CardDescription className="text-xs mt-0.5">
                  Todos os lançamentos do período selecionado ({inicio} a {fim}).
                </CardDescription>
              </div>

              {/* Filtros da tabela */}
              <div className="flex items-center gap-2.5 flex-wrap w-full sm:w-auto">
                <div className="relative flex-1 sm:w-[220px]">
                  <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Buscar despesa..."
                    value={buscaDespesa}
                    onChange={(e) => setBuscaDespesa(e.target.value)}
                    className="h-8 pl-8 text-xs w-full"
                  />
                </div>

                <Select value={filtroCategoria} onValueChange={setFiltroCategoria}>
                  <SelectTrigger className="h-8 text-xs w-[155px] shrink-0">
                    <SelectValue placeholder="Categoria" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="TODAS">Todas Categorias</SelectItem>
                    <SelectItem value="Aluguel">Aluguel</SelectItem>
                    <SelectItem value="Salários">Salários</SelectItem>
                    <SelectItem value="Impostos">Impostos</SelectItem>
                    <SelectItem value="Materiais">Materiais</SelectItem>
                    <SelectItem value="Limpeza">Limpeza</SelectItem>
                    <SelectItem value="Utilidades">Utilidades</SelectItem>
                    <SelectItem value="Marketing">Marketing</SelectItem>
                    <SelectItem value="Outros">Outros</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            {loadingDespesas ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                Carregando despesas...
              </div>
            ) : despesasFiltradas.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">
                Nenhuma despesa encontrada para os filtros selecionados.
              </div>
            ) : (
              <>
                {/* Desktop: Tabela espaçosa em largura total sem barra de rolagem */}
                <div className="hidden md:block">
                  <Table containerClassName="md:overflow-visible">
                    <TableHeader>
                      <TableRow className="bg-muted/30">
                        <TableHead className="md:pl-4 md:pr-2.5 lg:pl-5 lg:pr-3 2xl:pl-6 2xl:pr-4 w-[108px] text-xs font-semibold whitespace-nowrap">Data</TableHead>
                        <TableHead className="md:px-3 lg:px-4 2xl:px-5 text-xs font-semibold">Descrição</TableHead>
                        <TableHead className="md:px-2.5 lg:px-3.5 2xl:px-5 text-xs font-semibold whitespace-nowrap">Categoria</TableHead>
                        <TableHead className="md:px-2.5 lg:px-3.5 2xl:px-5 text-center text-xs font-semibold whitespace-nowrap">Tipo</TableHead>
                        <TableHead className="md:px-2.5 lg:px-3.5 2xl:px-5 text-center text-xs font-semibold whitespace-nowrap">Status</TableHead>
                        <TableHead className="md:px-2.5 lg:px-3.5 2xl:px-5 text-right text-xs font-semibold whitespace-nowrap">Valor</TableHead>
                        <TableHead className="md:pl-2.5 md:pr-4 lg:pl-3 lg:pr-5 2xl:pl-4 2xl:pr-6 w-[98px] text-right text-xs font-semibold whitespace-nowrap">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {despesasFiltradas.map((d: any) => {
                        const meta = parseDespesaMeta(d.descricao, d.categoria);
                        const isPaga = meta.status === "pago";
                        const isFixa = meta.tipo === "fixo";

                        return (
                          <TableRow key={d.id} className="hover:bg-muted/30 transition-colors">
                            <TableCell className="md:pl-4 md:pr-2.5 lg:pl-5 lg:pr-3 2xl:pl-6 2xl:pr-4 md:py-3.5 font-medium text-xs text-muted-foreground whitespace-nowrap tabular-nums">
                              {format(new Date(d.data + "T12:00:00"), "dd/MM/yyyy")}
                            </TableCell>
                            <TableCell className="md:px-3 lg:px-4 2xl:px-5 md:py-3.5 text-sm font-medium text-foreground leading-snug break-words">
                              {meta.descricaoLimpa}
                            </TableCell>
                            <TableCell className="md:px-2.5 lg:px-3.5 2xl:px-5 md:py-3.5">
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-muted text-muted-foreground whitespace-nowrap">
                                {d.categoria || "Outros"}
                              </span>
                            </TableCell>
                            <TableCell className="md:px-2.5 lg:px-3.5 2xl:px-5 md:py-3.5 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleExpenseTipoMutation.mutate(d)}
                                title="Clique para alternar entre Fixa e Variável"
                                className="cursor-pointer transition-transform hover:scale-105"
                              >
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[10px] font-semibold uppercase px-2.5 py-0.5 cursor-pointer shadow-2xs",
                                    isFixa
                                      ? "bg-blue-50 text-blue-700 border-blue-300 hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-300"
                                      : "bg-purple-50 text-purple-700 border-purple-300 hover:bg-purple-100 dark:bg-purple-950/50 dark:text-purple-300"
                                  )}
                                >
                                  {isFixa ? "Fixa" : "Variável"}
                                </Badge>
                              </button>
                            </TableCell>
                            <TableCell className="md:px-2.5 lg:px-3.5 2xl:px-5 md:py-3.5 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleExpenseStatusMutation.mutate(d)}
                                title="Clique para alternar entre Paga e Pendente"
                                className="cursor-pointer transition-transform hover:scale-105"
                              >
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[10px] font-semibold uppercase px-2.5 py-0.5 cursor-pointer gap-1 shadow-2xs",
                                    isPaga
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300"
                                      : "bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300"
                                  )}
                                >
                                  {isPaga ? (
                                    <>
                                      <CheckCircle2 className="h-3 w-3" /> Paga
                                    </>
                                  ) : (
                                    <>
                                      <Clock className="h-3 w-3" /> Pendente
                                    </>
                                  )}
                                </Badge>
                              </button>
                            </TableCell>
                            <TableCell className="md:px-2.5 lg:px-3.5 2xl:px-5 md:py-3.5 text-right font-semibold tabular-nums text-rose-600 dark:text-rose-400 whitespace-nowrap">
                              {brl(Number(d.valor))}
                            </TableCell>
                            <TableCell className="md:pl-2.5 md:pr-4 lg:pl-3 lg:pr-5 2xl:pl-4 2xl:pr-6 md:py-3.5 text-right whitespace-nowrap">
                              <div className="flex justify-end gap-1.5">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer"
                                  onClick={() => handleOpenEditExpense(d)}
                                  title="Editar Despesa"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <AlertDialog>
                                  <AlertDialogTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-muted-foreground hover:text-destructive cursor-pointer"
                                      title="Excluir Despesa"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </AlertDialogTrigger>
                                  <AlertDialogContent>
                                    <AlertDialogHeader>
                                      <AlertDialogTitle>
                                        Tem certeza que deseja excluir esta despesa?
                                      </AlertDialogTitle>
                                      <AlertDialogDescription>
                                        Esta ação é irreversível. A despesa "{meta.descricaoLimpa}" no valor de{" "}
                                        {brl(Number(d.valor))} será excluída permanentemente.
                                      </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                      <AlertDialogAction
                                        onClick={() => deleteExpenseMutation.mutate(d.id)}
                                        className="bg-destructive hover:bg-destructive/90 text-destructive-foreground cursor-pointer"
                                      >
                                        Excluir
                                      </AlertDialogAction>
                                    </AlertDialogFooter>
                                  </AlertDialogContent>
                                </AlertDialog>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile: Lista vertical limpa e adaptável */}
                <div className="divide-y divide-border/60 block md:hidden max-h-[500px] overflow-y-auto">
                  {despesasFiltradas.map((d: any) => {
                    const meta = parseDespesaMeta(d.descricao, d.categoria);
                    const isPaga = meta.status === "pago";
                    const isFixa = meta.tipo === "fixo";

                    return (
                      <div key={d.id} className="p-3.5 space-y-2 hover:bg-muted/20 transition-colors">
                        <div className="flex items-center justify-between text-xs flex-wrap gap-1">
                          <span className="font-semibold text-foreground flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                            {format(new Date(d.data + "T12:00:00"), "dd/MM/yyyy")}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleExpenseTipoMutation.mutate(d)}
                              className="cursor-pointer"
                              title="Alterar tipo"
                            >
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[9px] font-semibold uppercase px-1.5 py-0 cursor-pointer",
                                  isFixa
                                    ? "bg-blue-50 text-blue-700 border-blue-200"
                                    : "bg-purple-50 text-purple-700 border-purple-200"
                                )}
                              >
                                {isFixa ? "Fixa" : "Variável"}
                              </Badge>
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleExpenseStatusMutation.mutate(d)}
                              className="cursor-pointer"
                              title="Alterar status"
                            >
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[9px] font-semibold uppercase px-1.5 py-0 cursor-pointer",
                                  isPaga
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                                    : "bg-amber-50 text-amber-700 border-amber-300"
                                )}
                              >
                                {isPaga ? "Paga" : "Pendente"}
                              </Badge>
                            </button>
                          </div>
                        </div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-foreground leading-snug break-words">
                              {meta.descricaoLimpa}
                            </p>
                            <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] text-muted-foreground bg-muted mt-0.5">
                              {d.categoria || "Outros"}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-sm font-bold text-rose-600 dark:text-rose-400">
                              {brl(Number(d.valor))}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-1 pt-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                            onClick={() => handleOpenEditExpense(d)}
                          >
                            <Pencil className="h-3.5 w-3.5 mr-1" /> Editar
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2.5 text-xs text-muted-foreground hover:text-destructive cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5 mr-1" /> Excluir
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent className="w-[90vw] max-w-md">
                              <AlertDialogHeader>
                                <AlertDialogTitle>
                                  Excluir despesa?
                                </AlertDialogTitle>
                                <AlertDialogDescription>
                                  A despesa "{meta.descricaoLimpa}" de {brl(Number(d.valor))} será excluída permanentemente.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => deleteExpenseMutation.mutate(d.id)}
                                  className="bg-destructive hover:bg-destructive/90 text-destructive-foreground cursor-pointer"
                                >
                                  Excluir
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* Totalizador no rodapé da tabela */}
            <div className="flex items-center justify-between p-4 border-t bg-muted/10 text-xs">
              <span className="text-muted-foreground">
                Total registrado no período ({despesasFiltradas.length} itens)
              </span>
              <span className="font-bold text-sm text-foreground">
                {brl(
                  despesasFiltradas.reduce(
                    (acc: number, cur: any) => acc + (Number(cur.valor) || 0),
                    0
                  )
                )}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Editar Despesa Dialog */}
      <Dialog
        open={editExpenseDialog.open}
        onOpenChange={(open) =>
          setEditExpenseDialog({ open, despesa: open ? editExpenseDialog.despesa : null })
        }
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Editar Despesa</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!expenseForm.descricao.trim()) {
                toast.error("Digite uma descrição para a despesa.");
                return;
              }
              const parsedValor = parseFloat(expenseForm.valor.replace(",", "."));
              if (isNaN(parsedValor) || parsedValor <= 0) {
                toast.error("Digite um valor válido maior que zero.");
                return;
              }

              if (editExpenseDialog.despesa) {
                const finalDescricao = encodeDespesaDescricao(expenseForm.descricao, {
                  status: expenseForm.status,
                  tipo: expenseForm.tipo,
                });
                updateExpenseMutation.mutate({
                  id: editExpenseDialog.despesa.id,
                  descricao: finalDescricao,
                  valor: parsedValor,
                  data: expenseForm.data,
                  categoria: expenseForm.categoria,
                });
              }
            }}
            className="space-y-4 pt-2"
          >
            <div className="space-y-1.5">
              <Label htmlFor="edit-expense-desc" className="text-xs">Descrição</Label>
              <Input
                id="edit-expense-desc"
                placeholder="Ex: Aluguel da clínica"
                value={expenseForm.descricao}
                onChange={(e) => setExpenseForm({ ...expenseForm, descricao: e.target.value })}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="edit-expense-value" className="text-xs">Valor (R$)</Label>
                <Input
                  id="edit-expense-value"
                  placeholder="0,00"
                  value={expenseForm.valor}
                  onChange={(e) => setExpenseForm({ ...expenseForm, valor: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-expense-date" className="text-xs">Data</Label>
                <Input
                  id="edit-expense-date"
                  type="date"
                  value={expenseForm.data}
                  onChange={(e) => setExpenseForm({ ...expenseForm, data: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-expense-category" className="text-xs">Categoria</Label>
              <Select
                value={expenseForm.categoria}
                onValueChange={(val) => setExpenseForm({ ...expenseForm, categoria: val })}
              >
                <SelectTrigger id="edit-expense-category" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Aluguel">Aluguel / Condomínio</SelectItem>
                  <SelectItem value="Salários">Salários / Honorários</SelectItem>
                  <SelectItem value="Impostos">Impostos / Taxas</SelectItem>
                  <SelectItem value="Materiais">Materiais / Escritório</SelectItem>
                  <SelectItem value="Limpeza">Limpeza / Conservação</SelectItem>
                  <SelectItem value="Utilidades">Água / Luz / Internet</SelectItem>
                  <SelectItem value="Marketing">Marketing / Divulgação</SelectItem>
                  <SelectItem value="Outros">Outros Gastos</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="edit-expense-status" className="text-xs font-medium">Status do Pagamento</Label>
                <Select
                  value={expenseForm.status}
                  onValueChange={(val: "pago" | "pendente") => setExpenseForm({ ...expenseForm, status: val })}
                >
                  <SelectTrigger id="edit-expense-status" className="w-full h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pago" className="text-emerald-700 font-semibold text-xs">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        Paga (Quitada)
                      </span>
                    </SelectItem>
                    <SelectItem value="pendente" className="text-amber-700 font-semibold text-xs">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        Pendente (A Pagar)
                      </span>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-expense-tipo" className="text-xs font-medium">Tipo de Despesa</Label>
                <Select
                  value={expenseForm.tipo}
                  onValueChange={(val: "fixo" | "variavel") => setExpenseForm({ ...expenseForm, tipo: val })}
                >
                  <SelectTrigger id="edit-expense-tipo" className="w-full h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fixo" className="text-blue-700 font-semibold text-xs">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-blue-500" />
                        Despesa Fixa
                      </span>
                    </SelectItem>
                    <SelectItem value="variavel" className="text-purple-700 font-semibold text-xs">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-purple-500" />
                        Despesa Variável
                      </span>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditExpenseDialog({ open: false, despesa: null })}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={updateExpenseMutation.isPending}>
                {updateExpenseMutation.isPending ? "Salvando..." : "Salvar Alterações"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal de Gerenciamento das Contas Recorrentes */}
      <GerenciarContasRecorrentesDialog
        open={dialogRecorrentesOpen}
        onOpenChange={setDialogRecorrentesOpen}
        contas={contasRecorrentes}
        onSave={handleSaveContasRecorrentes}
      />
    </div>
  );
}
