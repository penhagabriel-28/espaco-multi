import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase as supabaseClient } from "@/integrations/supabase/client";
const supabase = supabaseClient as any;
import { useState, useMemo, useEffect, Fragment, useRef } from "react";
import { format, startOfMonth, endOfMonth, differenceInDays, startOfDay, subMonths, addMonths, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { createMuralMessage, updateMuralMessage, deleteMuralMessage } from "@/lib/api/mural.functions";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn, isProfActiveInPeriod, isProfissionalAdmin, isProfissionalClinico } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
  Lock,
  TrendingUp,
  TrendingDown,
  Plus,
  Trash2,
  Calendar,
  AlertTriangle,
  ArrowRightLeft,
  Eye,
  EyeOff,
  Check,
  Pencil,
  Search,
  DollarSign,
  AlertCircle,
  Clock,
  MessageCircle,
  ExternalLink,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  Printer,
  CornerDownRight,
  FileCheck,
  BookmarkCheck,
  RotateCcw,
} from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ComprovantesPagamentoDialog } from "@/components/ComprovantesPagamentoDialog";
import { WhatsAppCobrancaDialog } from "@/components/WhatsAppCobrancaDialog";
import { ReceitaRecebidaReportDialog, type ReceitaRecebidaItem } from "@/components/ReceitaRecebidaReportDialog";
import { parsePagamentoSimples } from "@/lib/pagamentoSessao";


function parseDateFromDescription(desc: string): number | null {
  if (!desc) return null;
  const dateTimeMatch = desc.match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
  if (dateTimeMatch) {
    const [_, day, month, year, hour, minute] = dateTimeMatch;
    return new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute)).getTime();
  }
  const dateMatch = desc.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (dateMatch) {
    const [_, day, month, year] = dateMatch;
    return new Date(Number(year), Number(month) - 1, Number(day), 0, 0, 0, 0).getTime();
  }
  return null;
}

export function isApoioSpec(specialty?: string | null): boolean {
  const s = String(specialty || "").trim().toUpperCase();
  return s === "APOIO" || s === "AP";
}

export function isProfApoio(prof?: any): boolean {
  if (!prof?.especialidade) return false;
  return prof.especialidade
    .split(",")
    .some((s: string) => isApoioSpec(s.trim()));
}

export function isPatientApoio(p?: any): boolean {
  if (!p) return false;
  const cids = (p.cids_secundarios || []).map((c: any) => String(c).trim().toUpperCase());
  return (
    cids.some((c: string) => c === "APOIO" || c === "AP") ||
    (p.apoio_frequencia && p.apoio_frequencia !== "avulso") ||
    (p.apoio_valor_personalizado !== null && p.apoio_valor_personalizado !== undefined && Number(p.apoio_valor_personalizado) > 0)
  );
}

const APOIO_FREQ_LABELS: Record<string, string> = {
  avulso: "Pacote Apoio - Sessões Avulsas",
  "1x": "Pacote Apoio - 1x por semana",
  "2x": "Pacote Apoio - 2x por semana",
  "2x_252": "Pacote Apoio - 2x por semana (R$ 252,00)",
  "2x_280": "Pacote Apoio - 2x por semana (R$ 280,00)",
  "3x": "Pacote Apoio - 3x por semana",
  "3x_250": "Pacote Apoio - 3x por semana (R$ 250,00)",
  "3x_400": "Pacote Apoio - 3x por semana (R$ 400,00)",
  "3x_510": "Pacote Apoio - 3x por semana (R$ 510,00)",
  semana_toda: "Pacote Apoio - Semana Inteira",
  semana_toda_500: "Pacote Apoio - Semana Inteira (R$ 500,00)",
  semana_toda_600: "Pacote Apoio - Semana Inteira (R$ 600,00)",
};

const APOIO_RATES_MAP: Record<string, number> = {
  "1x": 120.00,
  "2x": 240.00,
  "2x_252": 252.00,
  "2x_280": 280.00,
  "3x": 360.00,
  "3x_250": 250.00,
  "3x_400": 400.00,
  "3x_510": 510.00,
  semana_toda: 450.00,
  semana_toda_500: 500.00,
  semana_toda_600: 600.00,
  avulso: 50.00,
};

export const Route = createFileRoute("/_app/diretoria")({
  component: DiretoriaPage,
});

function PasswordGate({ onUnlock }: { onUnlock: () => void }) {
  const [password, setPassword] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifying(true);
    try {
      const expectedPassword = import.meta.env.VITE_DIRETORIA_PASSWORD || "Gabi2020@";
      if (password === expectedPassword) {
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
            Digite sua senha de administrador para visualizar as informações financeiras da
            diretoria.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="password">Senha do Administrador</Label>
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

const AVAILABLE_MONTHS = [
  { value: "2026-06", label: "Junho / 2026" },
  { value: "2026-07", label: "Julho / 2026" },
  { value: "2026-08", label: "Agosto / 2026" },
  { value: "2026-09", label: "Setembro / 2026" },
  { value: "2026-10", label: "Outubro / 2026" },
  { value: "2026-11", label: "Novembro / 2026" },
  { value: "2026-12", label: "Dezembro / 2026" },
  { value: "2027-01", label: "Janeiro / 2027" },
];

async function fetchAllPages<T>(
  fetcher: (from: number, to: number) => Promise<{ data: T[] | null; error: any }>
): Promise<T[]> {
  const pageSize = 1000;
  let all: T[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await fetcher(from, from + pageSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

function DiretoriaPageContent() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  // Fetch logged-in user profile to identify messages author
  const { data: currentProfile } = useQuery<any>({
    queryKey: ["current-profile", user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("nome")
        .eq("id", user.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  const loggedInName = currentProfile?.nome || user?.user_metadata?.nome || "Diretoria";

  useEffect(() => {
    const channelId = `diretoria-realtime-${Math.random().toString(36).substring(2, 9)}`;
    const channel = supabase
      .channel(channelId)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "faturas" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["dir-faturas"] });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "fatura_itens" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens"] });
          queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens-all"] });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "pacientes" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["dir-pacientes-min"] });
          queryClient.invalidateQueries({ queryKey: ["dir-agendamentos-repasses"] });
          queryClient.invalidateQueries({ queryKey: ["pacientes"] });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profissionais" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["dir-profissionais"] });
          queryClient.invalidateQueries({ queryKey: ["dir-agendamentos-repasses"] });
          queryClient.invalidateQueries({ queryKey: ["profissionais"] });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "mural_recados" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["mural-recados"] });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);
  const today = new Date();
  const prevMonth = subMonths(today, 1);
  const defaultMonthStr = format(prevMonth, "yyyy-MM");

  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("multi_diretoria_mes_selecionado");
      if (saved && /^\d{4}-\d{2}$/.test(saved)) return saved;
    }
    return defaultMonthStr;
  });

  const getMonthDateRange = (monthStr: string) => {
    try {
      const [y, m] = (monthStr || defaultMonthStr).split("-").map(Number);
      const d = new Date(y, m - 1, 1);
      return {
        start: format(startOfMonth(d), "yyyy-MM-dd"),
        end: format(endOfMonth(d), "yyyy-MM-dd"),
      };
    } catch {
      return {
        start: format(startOfMonth(prevMonth), "yyyy-MM-dd"),
        end: format(endOfMonth(prevMonth), "yyyy-MM-dd"),
      };
    }
  };

  const initialRange = useMemo(() => getMonthDateRange(selectedMonth), [selectedMonth]);
  const [inicio, setInicio] = useState(initialRange.start);
  const [fim, setFim] = useState(initialRange.end);

  const availableMonthsList = useMemo(() => {
    const list = [];
    for (let i = -1; i <= 12; i++) {
      const d = subMonths(today, i);
      const val = format(d, "yyyy-MM");
      const rawLabel = format(d, "MMMM 'de' yyyy", { locale: ptBR });
      const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
      list.push({ value: val, label });
    }
    return list;
  }, []);

  const handleMonthChange = (monthStr: string) => {
    setSelectedMonth(monthStr);
    try {
      if (typeof window !== "undefined") {
        localStorage.setItem("multi_diretoria_mes_selecionado", monthStr);
      }
    } catch {}
    const range = getMonthDateRange(monthStr);
    setInicio(range.start);
    setFim(range.end);
  };

  const effectiveInicio = inicio && inicio.trim() ? inicio : initialRange.start;
  const effectiveFim = fim && fim.trim() ? fim : initialRange.end;
  const validInicio = effectiveInicio <= effectiveFim ? effectiveInicio : effectiveFim;
  const validFim = effectiveInicio <= effectiveFim ? effectiveFim : effectiveInicio;
  const compStart = validInicio ? `${validInicio.substring(0, 7)}-01` : validInicio;
  const compEnd = validFim
    ? format(endOfMonth(new Date(validFim + "T12:00:00")), "yyyy-MM-dd")
    : validFim;

  // Check if current inicio and fim match a single full month
  const currentMonthValue = useMemo(() => {
    if (!inicio || !fim) return "custom";
    const startM = inicio.substring(0, 7);
    const endM = fim.substring(0, 7);
    if (startM === endM) {
      const expected = getMonthDateRange(startM);
      if (inicio === expected.start && fim === expected.end) {
        return startM;
      }
    }
    return "custom";
  }, [inicio, fim]);

  const periodMonthsCount = useMemo(() => {
    try {
      if (!validInicio || !validFim) return 1;
      const [y1, m1] = validInicio.split("-").map(Number);
      const [y2, m2] = validFim.split("-").map(Number);
      const diff = (y2 - y1) * 12 + (m2 - m1) + 1;
      return Math.max(1, diff);
    } catch {
      return 1;
    }
  }, [validInicio, validFim]);

  const [oldestDebitMonth, setOldestDebitMonth] = useState("");

  // Mural de Recados States
  const [muralContent, setMuralContent] = useState("");
  const [muralDateFilter, setMuralDateFilter] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [muralFilterType, setMuralFilterType] = useState<"all" | "done" | "undone" | "past_undone">("all");
  const [respondingMessageId, setRespondingMessageId] = useState<string | null>(null);
  const [respostaContent, setRespostaContent] = useState("");

  // Cobrar Dia States
  const [editingCobrarDiaPatientId, setEditingCobrarDiaPatientId] = useState<string | null>(null);
  const [cobrarDiaValue, setCobrarDiaValue] = useState("");

  // Comprovantes de Pagamento States
  const [comprovantesModalOpen, setComprovantesModalOpen] = useState(false);
  const [comprovantesPatientId, setComprovantesPatientId] = useState<string | null>(null);

  const updatePatientCobrarDiaMutation = useMutation({
    mutationFn: async ({ pacienteId, cobrarDia }: { pacienteId: string; cobrarDia: number | null }) => {
      const { error } = await supabaseClient
        .from("pacientes")
        .update({ cobrar_dia: cobrarDia } as any)
        .eq("id", pacienteId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dir-pacientes-min"] });
      setEditingCobrarDiaPatientId(null);
      setCobrarDiaValue("");
      toast.success("Dia de cobrança atualizado com sucesso!");
    },
    onError: (err: any) => {
      toast.error("Erro ao salvar dia de cobrança: " + err.message);
    },
  });

  const handleSaveCobrarDia = (pacienteId: string) => {
    const day = cobrarDiaValue.trim() ? parseInt(cobrarDiaValue, 10) : null;
    if (day !== null && (isNaN(day) || day < 1 || day > 31)) {
      toast.error("Por favor, digite um dia válido de 1 a 31.");
      return;
    }
    updatePatientCobrarDiaMutation.mutate({ pacienteId, cobrarDia: day });
  };

  useEffect(() => {
    async function fetchOldestPendingCompetence() {
      try {
        const { data, error } = await supabase
          .from("faturas")
          .select("competencia")
          .in("status", ["aberta", "vencida"])
          .order("competencia", { ascending: true })
          .limit(1);
        
        if (error) throw error;
        
        if (data && data.length > 0 && data[0]?.competencia) {
          const rawDate = data[0].competencia;
          const formattedDate = typeof rawDate === "string" ? rawDate.substring(0, 10) : format(new Date(rawDate), "yyyy-MM-dd");
          setOldestDebitMonth(formattedDate.substring(0, 7));
        }
      } catch (err) {
        console.error("Erro ao buscar competência mais antiga pendente:", err);
      }
    }
    void fetchOldestPendingCompetence();
  }, []);

  const normalizeString = (str: string) =>
    str ? str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : "";

  const getPatientProfessionals = (pacienteId: string) => {
    const patientFats = (faturas || []).filter((f) => f.paciente_id === pacienteId);
    const names = new Set<string>();
    patientFats.forEach((f) => {
      const pros = faturaProfessionalsMap.get(f.id);
      if (pros) {
        pros.forEach((p) => names.add(p));
      }
    });

    const p = patientDetailsMap.get(pacienteId);
    if (p && p.paciente_profissional) {
      p.paciente_profissional.forEach((pp: any) => {
        const name = professionalMap.get(pp.profissional_id);
        if (name) {
          names.add(name);
        }
      });
    }

    return Array.from(names);
  };

  // Fetch Patients
  const { data: pacientes = [] } = useQuery<any[]>({
    queryKey: ["dir-pacientes-min"],
    queryFn: async () => {
      try {
        const { data, error } = await supabaseClient
          .from("pacientes")
          .select(`
            id, 
            nome, 
            valor_mensal, 
            cids_secundarios, 
            apoio_frequencia, 
            apoio_valor_personalizado,
            cobrar_dia,
            paciente_profissional (
              profissional_id
            )
          `)
          .order("nome");
        if (error) throw error;
        return data;
      } catch (err: any) {
        // Fallback if cobrar_dia does not exist in the schema yet
        if (
          err.message?.includes("cobrar_dia") || 
          err.details?.includes("cobrar_dia") ||
          (typeof err === "object" && JSON.stringify(err).includes("cobrar_dia"))
        ) {
          console.warn("Retrying patients query without cobrar_dia column...");
          const { data, error } = await supabaseClient
            .from("pacientes")
            .select(`
              id, 
              nome, 
              valor_mensal, 
              cids_secundarios, 
              apoio_frequencia, 
              apoio_valor_personalizado,
              paciente_profissional (
                profissional_id
              )
            `)
            .order("nome");
          if (error) throw error;
          return data;
        }
        throw err;
      }
    },
  });

  const patientMap = useMemo(() => {
    return new Map<string, string>((pacientes || []).map((p) => [p.id, p.nome]));
  }, [pacientes]);

  const patientDetailsMap = useMemo(() => {
    return new Map<string, any>((pacientes || []).map((p) => [p.id, p]));
  }, [pacientes]);

  // Fetch all responsaveis to map their contacts
  const { data: responsaveis = [] } = useQuery<any[]>({
    queryKey: ["dir-responsaveis-all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("responsaveis")
        .select("id, paciente_id, nome, telefone, whatsapp, parentesco");
      if (error) throw error;
      return data;
    },
  });

  const responsaveisMap = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const r of responsaveis || []) {
      const list = map.get(r.paciente_id) || [];
      list.push(r);
      map.set(r.paciente_id, list);
    }
    return map;
  }, [responsaveis]);

  // Fetch Invoices
  const { data: faturas = [], isLoading: loadingFaturas } = useQuery<any[]>({
    queryKey: ["dir-faturas", validInicio, validFim],
    queryFn: async () => {
      return fetchAllPages(async (from, to) => {
        return supabase
          .from("faturas")
          .select(
             "id, valor, status, competencia, vencimento, pago_em, metodo, observacoes, paciente_id, profissional_id, especialidade",
          )
          .gte("competencia", compStart)
          .lte("competencia", compEnd)
          .order("competencia", { ascending: true })
          .order("vencimento", { ascending: true })
          .range(from, to);
      });
    },
  });

  // Confirm payment mutation
  const confirmPaymentMutation = useMutation({
    mutationFn: async ({
      id,
      pago_em,
      metodo,
      observacoes,
    }: {
      id: string;
      pago_em: string;
      metodo: string;
      observacoes?: string;
    }) => {
      // 1. Also update linked agendamentos if any FIRST
      const { data: items } = await supabase
        .from("fatura_itens")
        .select("agendamento_id")
        .eq("fatura_id", id);

      const agIds = (items || [])
        .map((i: any) => i.agendamento_id)
        .filter(Boolean) as string[];

      if (agIds.length > 0) {
        await supabase
          .from("agendamentos")
          .update({ status: "pago" })
          .in("id", agIds);
      }

      // 2. Then update fatura with pago_em, metodo, observacoes
      const { error } = await supabase
        .from("faturas")
        .update({
          status: "paga",
          pago_em,
          metodo: (metodo || "pix") as any,
          observacoes: observacoes || null,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dir-faturas"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens-all"] });
      queryClient.invalidateQueries({ queryKey: ["dir-linked-agendamentos"] });
      queryClient.invalidateQueries({ queryKey: ["dir-agendamentos-repasses"] });
      queryClient.invalidateQueries({ queryKey: ["faturas"] });
      queryClient.invalidateQueries({ queryKey: ["agendamentos"] });
      toast.success("Pagamento confirmado com sucesso!");
    },
    onError: (err: any) => {
      toast.error("Erro ao confirmar pagamento: " + err.message);
    },
  });

  // confirmBatchPatientPaymentMutation definida abaixo após getFaturaEffectiveValue


  // Create billing (manual) mutation
  const createFaturaMutation = useMutation({
    mutationFn: async (newFatura: {
      paciente_id: string;
      competencia: string;
      vencimento?: string | null;
      valor: number;
      status: string;
      observacoes?: string | null;
      profissional_id?: string | null;
      especialidade?: string | null;
    }) => {
      const { error } = await supabase.from("faturas").insert({
        paciente_id: newFatura.paciente_id,
        competencia: newFatura.competencia,
        vencimento: newFatura.vencimento || null,
        valor: newFatura.valor,
        status: newFatura.status as any,
        observacoes: newFatura.observacoes || null,
        profissional_id: newFatura.profissional_id || null,
        especialidade: newFatura.especialidade || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dir-faturas"] });
      toast.success("Cobrança criada com sucesso!");
    },
    onError: (err: any) => {
      toast.error("Erro ao criar cobrança: " + err.message);
    },
  });

  // Edit billing mutation
  const editFaturaMutation = useMutation({
    mutationFn: async (updatedFatura: {
      id: string;
      competencia: string;
      vencimento?: string | null;
      valor: number;
      status: string;
      pago_em?: string | null;
      metodo?: string | null;
      observacoes?: string | null;
      profissional_id?: string | null;
      especialidade?: string | null;
    }) => {
      // 1. If status is paga, also update linked agendamentos first
      if (updatedFatura.status === "paga") {
        const { data: items } = await supabase
          .from("fatura_itens")
          .select("agendamento_id")
          .eq("fatura_id", updatedFatura.id);
        const agIds = (items || []).map((i: any) => i.agendamento_id).filter(Boolean);
        if (agIds.length > 0) {
          await supabase.from("agendamentos").update({ status: "pago" }).in("id", agIds);
        }
      }

      // 2. Then update fatura with pago_em so it is never overwritten by triggers
      const { error } = await supabase
        .from("faturas")
        .update({
          competencia: updatedFatura.competencia,
          vencimento: updatedFatura.vencimento || null,
          valor: updatedFatura.valor,
          status: updatedFatura.status as any,
          pago_em:
            updatedFatura.status === "paga"
              ? (updatedFatura.pago_em
                ? new Date(updatedFatura.pago_em + "T12:00:00").toISOString()
                : new Date().toISOString())
              : null,
          metodo: updatedFatura.status === "paga" ? (updatedFatura.metodo as any || "pix") : null,
          observacoes: updatedFatura.observacoes || null,
          profissional_id: updatedFatura.profissional_id || null,
          especialidade: updatedFatura.especialidade || null,
        })
        .eq("id", updatedFatura.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dir-faturas"] });
      toast.success("Cobrança atualizada com sucesso!");
    },
    onError: (err: any) => {
      toast.error("Erro ao atualizar cobrança: " + err.message);
    },
  });

  // Delete billing mutation
  const deleteFaturaMutation = useMutation({
    mutationFn: async (id: string) => {
      await supabase.from("fatura_itens").delete().eq("fatura_id", id);
      const { error } = await supabase.from("faturas").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dir-faturas"] });
      toast.success("Cobrança excluída com sucesso!");
    },
    onError: (err: any) => {
      toast.error("Erro ao excluir cobrança: " + err.message);
    },
  });

  // Delete individual billing item mutation
  const deleteFaturaItemMutation = useMutation({
    mutationFn: async (itemId: string) => {
      // 1. Fetch the item to know its parent fatura_id
      const { data: itemToDelete, error: getError } = await supabase
        .from("fatura_itens")
        .select("fatura_id")
        .eq("id", itemId)
        .single();
      if (getError) throw getError;
      const faturaId = itemToDelete?.fatura_id;

      // 2. Delete the item
      const { error: deleteError } = await supabase
        .from("fatura_itens")
        .delete()
        .eq("id", itemId);
      if (deleteError) throw deleteError;

      // 3. Recalculate or delete parent fatura
      if (faturaId) {
        const { data: remainingItems, error: fetchError } = await supabase
          .from("fatura_itens")
          .select("total")
          .eq("fatura_id", faturaId);
        if (fetchError) throw fetchError;

        if (!remainingItems || remainingItems.length === 0) {
          // Delete parent fatura if empty
          const { error: deleteFaturaError } = await supabase
            .from("faturas")
            .delete()
            .eq("id", faturaId);
          if (deleteFaturaError) throw deleteFaturaError;
        } else {
          // Recalculate total and update parent fatura
          const newTotal = remainingItems.reduce((sum: number, item: any) => sum + (Number(item.total) || 0), 0);
          const { error: updateFaturaError } = await supabase
            .from("faturas")
            .update({ valor: newTotal })
            .eq("id", faturaId);
          if (updateFaturaError) throw updateFaturaError;
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dir-faturas"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens-all"] });
      toast.success("Sessão excluída da cobrança com sucesso!");
    },
    onError: (err: any) => {
      toast.error("Erro ao excluir sessão: " + err.message);
    },
  });

  // Delete multiple faturas or items mutation
  const deleteMultipleFaturasOrItemsMutation = useMutation({
    mutationFn: async (rows: any[]) => {
      const faturaIdsToDelete = rows.filter(r => r.isFaturaOnly).map(r => r.faturaId);
      const itemsToDelete = rows.filter(r => !r.isFaturaOnly);
      const itemIdsToDelete = itemsToDelete.map(r => r.item.id);

      const parentFaturaIds = Array.from(new Set(itemsToDelete.map(r => r.faturaId)));

      // 1. Delete items
      if (itemIdsToDelete.length > 0) {
        const { error: itemDeleteError } = await supabase
          .from("fatura_itens")
          .delete()
          .in("id", itemIdsToDelete);
        if (itemDeleteError) throw itemDeleteError;
      }

      // 2. Delete faturas (manual faturas selected directly)
      if (faturaIdsToDelete.length > 0) {
        await supabase.from("fatura_itens").delete().in("fatura_id", faturaIdsToDelete);
        const { error: faturaDeleteError } = await supabase
          .from("faturas")
          .delete()
          .in("id", faturaIdsToDelete);
        if (faturaDeleteError) throw faturaDeleteError;
      }

      // 3. Update or delete parent faturas of deleted items
      for (const parentId of parentFaturaIds) {
        if (faturaIdsToDelete.includes(parentId)) continue;

        const { data: remainingItems, error: fetchError } = await supabase
          .from("fatura_itens")
          .select("total")
          .eq("fatura_id", parentId);
        if (fetchError) throw fetchError;

        if (!remainingItems || remainingItems.length === 0) {
          const { error: deleteFaturaError } = await supabase
            .from("faturas")
            .delete()
            .eq("id", parentId);
          if (deleteFaturaError) throw deleteFaturaError;
        } else {
          const newTotal = remainingItems.reduce((sum: number, item: any) => sum + (Number(item.total) || 0), 0);
          const { error: updateFaturaError } = await supabase
            .from("faturas")
            .update({ valor: newTotal })
            .eq("id", parentId);
          if (updateFaturaError) throw updateFaturaError;
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dir-faturas"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens-all"] });
      toast.success("Itens e cobranças selecionados foram excluídos com sucesso!");
      setSelectedRowIds([]);
    },
    onError: (err: any) => {
      toast.error("Erro ao excluir itens/cobranças: " + err.message);
    },
  });

  // Batch update payment date mutation
  const batchUpdatePaymentDateMutation = useMutation({
    mutationFn: async ({
      rows,
      pago_em,
      metodo,
      observacoes,
    }: {
      rows: any[];
      pago_em: string;
      metodo?: string;
      observacoes?: string;
    }) => {
      if (!rows || rows.length === 0) return;

      const paymentDateIso = new Date(pago_em + "T12:00:00").toISOString();
      const faturaIds = Array.from(new Set(rows.map((r: any) => r.faturaId).filter(Boolean)));
      const agendamentoIds = Array.from(
        new Set(
          rows
            .map((r: any) => r.item?.agendamento_id)
            .filter(Boolean)
        )
      );

      // 1. Update linked agendamentos to 'pago' first
      if (agendamentoIds.length > 0) {
        const { error: agErr } = await supabase
          .from("agendamentos")
          .update({ status: "pago" })
          .in("id", agendamentoIds);
        if (agErr) throw agErr;
      }

      // 2. Update faturas with status 'paga', exact pago_em, and optional metodo/observacoes
      const updatePayload: any = {
        status: "paga",
        pago_em: paymentDateIso,
      };
      if (metodo) {
        updatePayload.metodo = metodo as any;
      }
      if (observacoes !== undefined && observacoes.trim() !== "") {
        updatePayload.observacoes = observacoes.trim();
      }

      const { error: fatErr } = await supabase
        .from("faturas")
        .update(updatePayload)
        .in("id", faturaIds);

      if (fatErr) throw fatErr;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["dir-faturas"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens-all"] });
      queryClient.invalidateQueries({ queryKey: ["dir-linked-agendamentos"] });
      queryClient.invalidateQueries({ queryKey: ["dir-agendamentos-repasses"] });
      queryClient.invalidateQueries({ queryKey: ["faturas"] });
      queryClient.invalidateQueries({ queryKey: ["agendamentos"] });
      setSelectedRowIds([]);
      toast.success(
        `Data de pagamento atualizada para ${variables.rows.length} ${
          variables.rows.length === 1 ? "fatura" : "faturas"
        } com sucesso!`
      );
    },
    onError: (err: any) => {
      toast.error("Erro ao atualizar data de pagamento em lote: " + err.message);
    },
  });

  // Edit fatura item mutation
  const editFaturaItemMutation = useMutation({
    mutationFn: async ({
      id,
      descricao,
      valor_unitario,
    }: {
      id: string;
      descricao: string;
      valor_unitario: number;
    }) => {
      const { error } = await supabase
        .from("fatura_itens")
        .update({
          descricao,
          valor_unitario,
          total: valor_unitario,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dir-faturas"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens-all"] });
      toast.success("Sessão atualizada com sucesso!");
    },
    onError: (err: any) => {
      toast.error("Erro ao atualizar sessão: " + err.message);
    },
  });

  // Create fatura item mutation
  const createFaturaItemMutation = useMutation({
    mutationFn: async ({
      fatura_id,
      descricao,
      valor_unitario,
    }: {
      fatura_id: string;
      descricao: string;
      valor_unitario: number;
    }) => {
      const { error } = await supabase
        .from("fatura_itens")
        .insert({
          fatura_id,
          descricao,
          quantidade: 1,
          valor_unitario,
          total: valor_unitario,
        });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dir-faturas"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens-all"] });
      toast.success("Sessão adicionada com sucesso!");
    },
    onError: (err: any) => {
      toast.error("Erro ao adicionar sessão: " + err.message);
    },
  });

  // Update appointment status mutation
  const updateAppointmentStatusMutation = useMutation({
    mutationFn: async ({
      id,
      status,
    }: {
      id: string;
      status: string;
    }) => {
      const { error } = await supabase
        .from("agendamentos")
        .update({ status })
        .eq("id", id);
      if (error) throw error;

      if (status === "pago") {
        const { data: it } = await supabase
          .from("fatura_itens")
          .select("fatura_id")
          .eq("agendamento_id", id)
          .maybeSingle();
        if (it?.fatura_id) {
          await supabase
            .from("faturas")
            .update({
              status: "paga",
              pago_em: new Date().toISOString(),
            })
            .eq("id", it.fatura_id);
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dir-faturas"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens-all"] });
      queryClient.invalidateQueries({ queryKey: ["dir-linked-agendamentos"] });
      queryClient.invalidateQueries({ queryKey: ["dir-agendamentos-repasses"] });
      queryClient.invalidateQueries({ queryKey: ["faturas"] });
      queryClient.invalidateQueries({ queryKey: ["agendamentos"] });
    },
    onError: (err: any) => {
      toast.error("Erro ao atualizar status da sessão: " + err.message);
    },
  });

  // Fetch Expenses
  const { data: despesas = [], isLoading: loadingDespesas } = useQuery<any[]>({
    queryKey: ["dir-despesas", validInicio, validFim],
    queryFn: async () => {
      return fetchAllPages(async (from, to) => {
        return supabase
          .from("despesas")
          .select("*")
          .gte("data", validInicio)
          .lte("data", validFim)
          .order("data", { ascending: false })
          .range(from, to);
      });
    },
  });



  function brl(n: number) {
    return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  }

  const renderSessionDates = (fatura: any, allowDelete = false) => {
    let items = faturaItens.filter((item: any) => item.fatura_id === fatura.id);
    if (fatura.especialidade === "Apoio") {
      items = items.filter((item: any) => !item.agendamento_id);
    }
    if (items.length === 0) {
      if (fatura.especialidade) {
        let label = fatura.especialidade;
        if (fatura.especialidade === "Apoio") {
          const p = patientDetailsMap.get(fatura.paciente_id);
          const freq = p?.apoio_frequencia || '2x';
          label = APOIO_FREQ_LABELS[freq] || "Pacote Apoio";
        }
        return (
          <span className="text-[10px] font-semibold text-foreground bg-primary/10 border border-primary/20 px-1.5 py-0.5 rounded whitespace-nowrap block w-max">
            {label} (Manual)
          </span>
        );
      }
      return <span className="text-muted-foreground italic">—</span>;
    }

    return (
      <div className="flex flex-col gap-1 max-h-[85px] overflow-y-auto pr-2 scrollbar-thin">
        {items.map((item: any, idx: number) => {
          if (!item.descricao) return null;
          let itemDesc = item.descricao;
          if (fatura.especialidade === "Apoio" && !item.descricao.startsWith("Pacote Apoio")) {
            const p = patientDetailsMap.get(fatura.paciente_id);
            const freq = p?.apoio_frequencia || '2x';
            itemDesc = APOIO_FREQ_LABELS[freq] || "Pacote Apoio";
          }
          const valBrl = brl(Number(item.total || 0));
          return (
            <div
              key={item.id || idx}
              className="text-[10px] font-medium text-foreground bg-muted/65 px-1.5 py-0.5 rounded border border-border/50 whitespace-nowrap flex items-center gap-1.5 w-max hover:bg-muted transition duration-150"
            >
              <span>{itemDesc}: {valBrl}</span>
              {allowDelete && (
                <button
                  type="button"
                  className="text-muted-foreground hover:text-destructive transition-colors cursor-pointer ml-1 bg-transparent border-0 p-0 leading-none flex items-center justify-center"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (confirm(`Tem certeza que deseja excluir a sessão "${item.descricao}" desta cobrança?`)) {
                      deleteFaturaItemMutation.mutate(item.id);
                    }
                  }}
                  title="Excluir esta sessão"
                >
                  <X className="h-3 w-3 shrink-0" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  // Fetch active professionals
  const { data: profissionais = [] } = useQuery<any[]>({
    queryKey: ["dir-profissionais"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profissionais")
        .select("id, nome, especialidade, cor, valor_sessao, valores_config, ativo")
        .order("nome");
      if (error) throw error;
      return data || [];
    },
  });

  // Fetch messages from mural_recados
  const { data: muralRecados = [], refetch: refetchMural } = useQuery<any[]>({
    queryKey: ["mural-recados"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("mural_recados")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });


  // Mutation to insert message
  const createMuralMessageMutation = useMutation({
    mutationFn: async (newMessage: { autor: string; conteudo: string }) => {
      await createMuralMessage({ data: newMessage });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["mural-recados"] });
      void refetchMural();
      setMuralContent("");
      toast.success("Mensagem publicada no mural!");
    },
    onError: (err: any) => {
      toast.error("Erro ao publicar mensagem: " + err.message);
    },
  });

  // Mutation to update message
  const updateMuralMessageMutation = useMutation({
    mutationFn: async ({ id, conteudo, feito, resposta }: { id: string; conteudo?: string; feito?: boolean; resposta?: string | null }) => {
      await updateMuralMessage({ data: { id, conteudo, feito, resposta } });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["mural-recados"] });
      void refetchMural();
      setMuralContent("");
      setEditingMessageId(null);
      toast.success("Mural atualizado!");
    },
    onError: (err: any) => {
      toast.error("Erro ao atualizar mensagem: " + err.message);
    },
  });

  // Mutation to delete message
  const deleteMuralMessageMutation = useMutation({
    mutationFn: async (id: string) => {
      await deleteMuralMessage({ data: { id } });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["mural-recados"] });
      void refetchMural();
      toast.success("Mensagem removida do mural.");
    },
    onError: (err: any) => {
      toast.error("Erro ao remover mensagem: " + err.message);
    },
  });

  const pastUndoneCount = useMemo(() => {
    const todayStr = format(new Date(), "yyyy-MM-dd");
    return (muralRecados || []).filter((msg) => {
      if (!msg.created_at || msg.feito) return false;
      const msgDate = format(new Date(msg.created_at), "yyyy-MM-dd");
      return msgDate < todayStr;
    }).length;
  }, [muralRecados]);

  const filteredMuralRecados = useMemo(() => {
    let list = muralRecados || [];

    if (muralFilterType === "done") {
      return list.filter((msg) => msg.feito);
    }
    if (muralFilterType === "undone") {
      return list.filter((msg) => !msg.feito);
    }
    if (muralFilterType === "past_undone") {
      const todayStr = format(new Date(), "yyyy-MM-dd");
      return list.filter((msg) => {
        if (!msg.created_at || msg.feito) return false;
        const msgDate = format(new Date(msg.created_at), "yyyy-MM-dd");
        return msgDate < todayStr;
      });
    }

    return list;
  }, [muralRecados, muralFilterType]);

  const professionalMap = useMemo(() => {
    return new Map<string, string>((profissionais || []).map((p) => [p.id, p.nome]));
  }, [profissionais]);

  const professionalSpecsMap = useMemo(() => {
    return new Map<string, string>((profissionais || []).map((p) => [p.id, p.especialidade || ""]));
  }, [profissionais]);

  const professionalMatchesSpecialty = (profId: string, fatSpecialty: string | null | undefined) => {
    if (!fatSpecialty) return true;
    const specsStr = professionalSpecsMap.get(profId);
    if (specsStr === undefined) return true; // Fallback if we don't have professional info in our active list
    const cleanFat = fatSpecialty.trim().toLowerCase();
    const cleanSpecs = specsStr.split(",").map((s) => s.trim().toLowerCase());
    return cleanSpecs.includes(cleanFat);
  };

  const getProfessionalsForFatura = (fatura: any) => {
    const set = new Set<string>();
    const prosSet = faturaProfessionalsMap.get(fatura.id);
    if (prosSet) {
      prosSet.forEach((p) => set.add(p));
    }
    if (fatura.profissional_id) {
      const name = professionalMap.get(fatura.profissional_id);
      if (name) set.add(name);
    }
    return Array.from(set);
  };

  // Fetch all agendamentos for professional payment calculation
  const { data: agendamentosRepasses = [], isLoading: loadingAgendamentos } = useQuery<any[]>({
    queryKey: ["dir-agendamentos-repasses", validInicio, validFim],
    queryFn: async () => {
      return fetchAllPages(async (from, to) => {
        return supabase
          .from("agendamentos")
          .select(
            `
            id,
            status,
            data_inicio,
            paciente_id,
            profissional_id,
            servico_id,
            observacoes,
            pacientes (
              id,
              nome,
              cids_secundarios
            ),
            profissionais (
              id,
              nome,
              especialidade,
              valor_sessao,
              valores_config
            ),
            servicos (
              id,
              nome
            )
          `,
          )
          .gte("data_inicio", `${validInicio}T00:00:00`)
          .lte("data_inicio", `${validFim}T23:59:59`)
          .order("data_inicio", { ascending: true })
          .range(from, to);
      });
    },
  });

  // Fetch all fatura_itens in a single fast query using inner join on faturas.competencia
  const { data: faturaItens = [], isLoading: loadingFaturaItens } = useQuery<any[]>({
    queryKey: ["dir-fatura-itens", validInicio, validFim],
    queryFn: async () => {
      return fetchAllPages(async (from, to) => {
        return supabase
          .from("fatura_itens")
          .select(`
            id,
            fatura_id,
            total,
            valor_unitario,
            agendamento_id,
            descricao,
            faturas!inner (
              id,
              status,
              pago_em,
              metodo,
              vencimento,
              profissional_id,
              especialidade,
              paciente_id,
              competencia,
              valor
            )
          `)
          .gte("faturas.competencia", compStart)
          .lte("faturas.competencia", compEnd)
          .range(from, to);
      });
    },
    staleTime: 5 * 60 * 1000,
  });

  const linkedAgendamentoIds = useMemo(() => {
    const ids = new Set<string>();
    (faturaItens || []).forEach((item: any) => {
      const comp = item.faturas?.competencia;
      if (comp && comp >= compStart && comp <= compEnd && item.agendamento_id) {
        ids.add(item.agendamento_id);
      }
    });
    return Array.from(ids);
  }, [faturaItens, compStart, compEnd]);

  const { data: linkedAgendamentos = [] } = useQuery<any[]>({
    queryKey: ["dir-linked-agendamentos", linkedAgendamentoIds],
    queryFn: async () => {
      if (linkedAgendamentoIds.length === 0) return [];
      
      const chunkSize = 300;
      const chunks = [];
      for (let i = 0; i < linkedAgendamentoIds.length; i += chunkSize) {
        chunks.push(linkedAgendamentoIds.slice(i, i + chunkSize));
      }
      
      const promises = chunks.map(async (chunk) => {
        const { data, error } = await supabase
          .from("agendamentos")
          .select("id, profissional_id, status, data_inicio, observacoes")
          .in("id", chunk);
        if (error) throw error;
        return data || [];
      });
      
      const results = await Promise.all(promises);
      return results.flat();
    },
    enabled: linkedAgendamentoIds.length > 0,
    staleTime: 5 * 60 * 1000,
  });

  const agendamentoProfIdMap = useMemo(() => {
    const map = new Map<string, string>();
    (linkedAgendamentos || []).forEach((ag: any) => {
      if (ag.id && ag.profissional_id) {
        map.set(ag.id, ag.profissional_id);
      }
    });
    return map;
  }, [linkedAgendamentos]);

  const agendamentoStatusMap = useMemo(() => {
    const map = new Map<string, string>();
    (linkedAgendamentos || []).forEach((ag: any) => {
      if (ag.id && ag.status) {
        map.set(ag.id, ag.status);
      }
    });
    return map;
  }, [linkedAgendamentos]);

  const agendamentoObsMap = useMemo(() => {
    const map = new Map<string, string>();
    (linkedAgendamentos || []).forEach((ag: any) => {
      if (ag.id && ag.observacoes) {
        map.set(ag.id, ag.observacoes);
      }
    });
    return map;
  }, [linkedAgendamentos]);

  const agendamentoDateMap = useMemo(() => {
    const map = new Map<string, string>();
    (linkedAgendamentos || []).forEach((ag: any) => {
      if (ag.id && ag.data_inicio) {
        map.set(ag.id, ag.data_inicio);
      }
    });
    return map;
  }, [linkedAgendamentos]);

  const faturaItensMap = useMemo(() => {
    const map = new Map<string, any>();
    faturaItens.forEach((item: any) => {
      if (item.agendamento_id) {
        map.set(item.agendamento_id, item);
      }
    });
    return map;
  }, [faturaItens]);

  const getApoioFaturaValor = (fatura: any) => {
    if (!fatura) return 0;
    const p = fatura.paciente_id ? patientDetailsMap.get(fatura.paciente_id) : null;
    if (!p) return Number(fatura.valor) || 0;
    
    // Para Lorenzo Braga Serra, na cobrança do paciente o pacote de Apoio é a soma integral de R$ 600,00
    if (isLorenzoBragaPatient(p.nome)) {
      return 600.00;
    }

    const freq = p.apoio_frequencia || '2x';
    const customVal = p.apoio_valor_personalizado;
    
    // Se há valor customizado, para o Apoio ele representa SEMPRE a mensalidade fixa mensal
    if (customVal !== null && customVal !== undefined && String(customVal) !== "") {
      const numVal = Number(customVal);
      // Qualquer valor superior a R$ 60 é incontestavelmente uma mensalidade do Apoio
      if (freq !== 'avulso' || numVal > 60) {
        return numVal;
      }
      const sessionsCount = (faturaItens || []).filter(
        (item: any) => item.fatura_id === fatura.id && item.agendamento_id
      ).length;
      return sessionsCount > 0 ? (sessionsCount * numVal) : numVal;
    }

    if (freq === 'avulso') {
      const sessionsCount = (faturaItens || []).filter(
        (item: any) => item.fatura_id === fatura.id && item.agendamento_id
      ).length;
      return sessionsCount > 0 ? (sessionsCount * 50.00) : 50.00;
    }

    return APOIO_RATES_MAP[freq] ?? 240.00;
  };

  // Helper to get exact effective value of a fatura (item total sum or fatura valor)
  const getFaturaEffectiveValue = (fatura: any) => {
    if (!fatura) return 0;
    if (isApoioSpec(fatura.especialidade)) {
      if (fatura.status === "paga" && Number(fatura.valor) > 0) {
        return Number(fatura.valor);
      }
      return getApoioFaturaValor(fatura);
    }
    // Ground truth for paid invoices is always the exact registered paid amount (fatura.valor)
    if (fatura.status === "paga" && Number(fatura.valor) > 0) {
      return Number(fatura.valor);
    }
    // If fatura is a remaining balance from a partial payment, ground truth is fatura.valor
    if (fatura.observacoes?.includes("Saldo restante") && Number(fatura.valor) > 0) {
      return Number(fatura.valor);
    }
    const items = (faturaItens || []).filter((item: any) => item.fatura_id === fatura.id);
    if (items.length > 0) {
      const itemsTotal = items.reduce((acc: number, item: any) => acc + (Number(item.total) || 0), 0);
      if (itemsTotal > 0) return itemsTotal;
    }
    return Number(fatura.valor) || 0;
  };

  // Batch/Partial Patient Payment Mutation
  const confirmBatchPatientPaymentMutation = useMutation({
    mutationFn: async ({
      pacienteId,
      patientName,
      valorPago,
      pago_em,
      metodo,
      observacoes,
    }: {
      pacienteId: string;
      patientName: string;
      valorPago: number;
      pago_em: string;
      metodo: string;
      observacoes?: string;
    }) => {
      // 1. Fetch fresh pending faturas for this patient in the period
      let { data: dbFats, error: fetchErr } = await supabase
        .from("faturas")
        .select("id, competencia, vencimento, valor, status, especialidade, profissional_id, observacoes, created_at, paciente_id")
        .eq("paciente_id", pacienteId)
        .gte("competencia", inicio)
        .lte("competencia", fim)
        .in("status", ["aberta", "vencida"]);

      if (fetchErr) throw fetchErr;

      // Fallback to cache if query returned empty but patient had items in state
      if (!dbFats || dbFats.length === 0) {
        dbFats = (faturas || []).filter(
          (f: any) => f.paciente_id === pacienteId && (f.status === "aberta" || f.status === "vencida")
        );
      }

      if (!dbFats || dbFats.length === 0) {
        toast.info("Nenhuma fatura pendente encontrada para este paciente.");
        return;
      }

      const fatIds = dbFats.map((f: any) => f.id);

      // Fetch all items for these faturas
      const { data: dbItems, error: itemsErr } = await supabase
        .from("fatura_itens")
        .select("id, fatura_id, agendamento_id, descricao, quantidade, valor_unitario, total, created_at")
        .in("fatura_id", fatIds);

      if (itemsErr) throw itemsErr;

      const itemsByFatura = new Map<string, any[]>();
      (dbItems || []).forEach((item: any) => {
        if (!itemsByFatura.has(item.fatura_id)) {
          itemsByFatura.set(item.fatura_id, []);
        }
        itemsByFatura.get(item.fatura_id)!.push(item);
      });

      // Calculate effective value for each fatura
      const faturasWithDetails = dbFats.map((fat: any) => {
        const items = itemsByFatura.get(fat.id) || [];
        let val = Number(fat.valor) || 0;
        if (isApoioSpec(fat.especialidade)) {
          val = getApoioFaturaValor(fat);
        } else if (items.length > 0) {
          const itTot = items.reduce((sum: number, it: any) => sum + (Number(it.total) || 0), 0);
          if (itTot > 0) val = itTot;
        }
        return {
          ...fat,
          items,
          effectiveVal: val,
        };
      });

      // Sort chronologically (oldest first - FIFO)
      faturasWithDetails.sort((a: any, b: any) => {
        const compA = a.competencia ? new Date(a.competencia).getTime() : 0;
        const compB = b.competencia ? new Date(b.competencia).getTime() : 0;
        if (compA !== compB) return compA - compB;

        const vencA = a.vencimento ? new Date(a.vencimento).getTime() : compA;
        const vencB = b.vencimento ? new Date(b.vencimento).getTime() : compB;
        if (vencA !== vencB) return vencA - vencB;

        const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
        const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
        return dateA - dateB;
      });

      let remaining = Math.round(valorPago * 100) / 100;
      const paymentDateIso = new Date(pago_em + "T12:00:00").toISOString();
      let fullyPaidCount = 0;
      let partialPaidCount = 0;

      for (const fat of faturasWithDetails) {
        if (remaining <= 0.009) {
          break;
        }

        const fatVal = Math.round(fat.effectiveVal * 100) / 100;

        if (remaining >= fatVal - 0.009) {
          // FULL PAYMENT OF THIS FATURA
          const noteToAdd = observacoes ? observacoes.trim() : "";
          const finalNote = fat.observacoes
            ? noteToAdd ? `${fat.observacoes} | ${noteToAdd}` : fat.observacoes
            : noteToAdd || null;

          // 1. Update linked agendamentos to 'pago' FIRST
          const agIds = fat.items
            .map((i: any) => i.agendamento_id)
            .filter(Boolean);

          if (agIds.length > 0) {
            await supabase
              .from("agendamentos")
              .update({ status: "pago" })
              .in("id", agIds);
          }

          // 2. Update faturas with paymentDateIso AFTER agendamentos to guarantee exact settlement date
          const { error: updFatErr } = await supabase
            .from("faturas")
            .update({
              status: "paga",
              pago_em: paymentDateIso,
              metodo: metodo as any,
              observacoes: finalNote,
              valor: fatVal,
            })
            .eq("id", fat.id);

          if (updFatErr) throw updFatErr;

          remaining = Math.round((remaining - fatVal) * 100) / 100;
          fullyPaidCount++;
        } else {
          // PARTIAL PAYMENT OF THIS FATURA
          const paidPart = remaining;
          const unpaidPart = Math.round((fatVal - paidPart) * 100) / 100;

          const userNote = observacoes ? ` (${observacoes.trim()})` : "";
          const paidNote = `Pagamento parcial: ${brl(paidPart)} quitados de ${brl(fatVal)}${userNote}`;
          const finalPaidNote = fat.observacoes ? `${fat.observacoes} | ${paidNote}` : paidNote;

          // 1. Adjust its items and update paid agendamentos FIRST
          if (fat.items.length === 1) {
            const singleItem = fat.items[0];
            await supabase
              .from("fatura_itens")
              .update({
                total: paidPart,
                valor_unitario: paidPart,
                descricao: `${singleItem.descricao} (Parcial)`,
              })
              .eq("id", singleItem.id);
          } else if (fat.items.length > 1) {
            let itemBudget = paidPart;
            for (const it of fat.items) {
              const itVal = Number(it.total) || 0;
              if (itemBudget >= itVal) {
                itemBudget -= itVal;
                if (it.agendamento_id) {
                  await supabase
                    .from("agendamentos")
                    .update({ status: "pago" })
                    .eq("id", it.agendamento_id);
                }
              } else if (itemBudget > 0) {
                await supabase
                  .from("fatura_itens")
                  .update({
                    total: itemBudget,
                    valor_unitario: itemBudget,
                    descricao: `${it.descricao} (Parcial)`,
                  })
                  .eq("id", it.id);
                itemBudget = 0;
              }
            }
          }

          // 2. Update existing fatura to paid with paidPart and paymentDateIso AFTER agendamentos!
          const { error: updErr } = await supabase
            .from("faturas")
            .update({
              status: "paga",
              valor: paidPart,
              pago_em: paymentDateIso,
              metodo: metodo as any,
              observacoes: finalPaidNote,
            })
            .eq("id", fat.id);

          if (updErr) throw updErr;

          // 3. Create new fatura for unpaidPart
          const unpaidNote = `Saldo restante de pagamento parcial (${brl(unpaidPart)} pendentes de ${brl(fatVal)})`;
          const { data: newFat, error: newFatErr } = await supabase
            .from("faturas")
            .insert({
              paciente_id: fat.paciente_id,
              competencia: fat.competencia,
              vencimento: fat.vencimento,
              valor: unpaidPart,
              status: "aberta",
              especialidade: fat.especialidade || null,
              profissional_id: fat.profissional_id || null,
              observacoes: unpaidNote,
            })
            .select("id")
            .single();

          if (newFatErr) throw newFatErr;

          // 4. Create item for new fatura
          const origDesc = fat.items.length > 0 ? fat.items[0].descricao : (fat.especialidade || "Cobrança");
          await supabase.from("fatura_itens").insert({
            fatura_id: newFat.id,
            descricao: `Saldo restante - ${origDesc}`,
            quantidade: 1,
            valor_unitario: unpaidPart,
            total: unpaidPart,
            agendamento_id: null,
          });

          // Move any remaining 0-budget items to new fatura if multi-item
          if (fat.items.length > 1) {
            let chkBudget = paidPart;
            for (const it of fat.items) {
              const itVal = Number(it.total) || 0;
              if (chkBudget >= itVal) {
                chkBudget -= itVal;
              } else if (chkBudget > 0) {
                chkBudget = 0;
              } else {
                await supabase
                  .from("fatura_itens")
                  .update({ fatura_id: newFat.id })
                  .eq("id", it.id);
              }
            }
          }

          remaining = 0;
          partialPaidCount++;
          break;
        }
      }

      return {
        fullyPaidCount,
        partialPaidCount,
        valorPago,
      };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["dir-faturas"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens"] });
      queryClient.invalidateQueries({ queryKey: ["dir-fatura-itens-all"] });
      queryClient.invalidateQueries({ queryKey: ["dir-linked-agendamentos"] });
      queryClient.invalidateQueries({ queryKey: ["dir-agendamentos-repasses"] });
      queryClient.invalidateQueries({ queryKey: ["faturas"] });
      queryClient.invalidateQueries({ queryKey: ["agendamentos"] });

      if (data) {
        if (data.partialPaidCount > 0) {
          toast.success(
            `Pagamento parcial de ${brl(data.valorPago)} confirmado com sucesso! (${data.fullyPaidCount} faturas quitadas integralmente e 1 com baixa parcial).`
          );
        } else {
          toast.success(
            `Pagamento de ${brl(data.valorPago)} confirmado com sucesso! (${data.fullyPaidCount} faturas quitadas).`
          );
        }
      } else {
        toast.success("Pagamentos confirmados com sucesso!");
      }
    },
    onError: (err: any) => {
      toast.error("Erro ao confirmar pagamento: " + err.message);
    },
  });

  const confirmAllPatientPaymentsMutation = confirmBatchPatientPaymentMutation;


  const agendamentoProfMap = useMemo(() => {
    const map = new Map<string, string>();
    (agendamentosRepasses || []).forEach((ag: any) => {
      if (ag.id && ag.profissionais?.nome) {
        map.set(ag.id, ag.profissionais.nome);
      }
    });
    return map;
  }, [agendamentosRepasses]);

  const faturaProfessionalsMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    
    (faturas || []).forEach((f: any) => {
      if (f.profissional_id) {
        const profName = professionalMap.get(f.profissional_id);
        if (profName) {
          const set = map.get(f.id) || new Set<string>();
          set.add(profName);
          map.set(f.id, set);
        }
      }
    });

    (faturaItens || []).forEach((item: any) => {
      const fatId = item.fatura_id || item.faturas?.id;
      if (!fatId) return;

      const profId = item.agendamento_id ? agendamentoProfIdMap.get(item.agendamento_id) : null;
      if (profId) {
        const profName = professionalMap.get(profId);
        if (profName) {
          const set = map.get(fatId) || new Set<string>();
          set.add(profName);
          map.set(fatId, set);
        }
      }
    });
    return map;
  }, [faturas, faturaItens, agendamentoProfIdMap, professionalMap]);

  const faturaProfIdsMap = useMemo(() => {
    const map = new Map<string, Set<string>>();

    (faturas || []).forEach((f: any) => {
      const set = map.get(f.id) || new Set<string>();
      if (f.profissional_id) {
        set.add(f.profissional_id);
      } else {
        // Fallback for faturas without a professional_id:
        // Use the patient's accompanying professional IDs
        const p = patientDetailsMap.get(f.paciente_id);
        const pProfs = p?.paciente_profissional || [];
        pProfs.forEach((pp: any) => {
          if (professionalMatchesSpecialty(pp.profissional_id, f.especialidade)) {
            set.add(pp.profissional_id);
          }
        });
      }
      if (set.size > 0) {
        map.set(f.id, set);
      }
    });

    (faturaItens || []).forEach((item: any) => {
      const fatId = item.fatura_id || item.faturas?.id;
      if (!fatId) return;

      const profId = item.agendamento_id ? agendamentoProfIdMap.get(item.agendamento_id) : null;
      if (profId) {
        const set = map.get(fatId) || new Set<string>();
        set.add(profId);
        map.set(fatId, set);
      }
    });
    return map;
  }, [faturas, faturaItens, agendamentoProfIdMap, patientDetailsMap, professionalSpecsMap]);

  // Helper to resolve specialty of an appointment
  const getAppointmentSpecialty = (a: any) => {
    if (a.servicos?.nome) return a.servicos.nome;
    const pacSpecs = (
      Array.isArray(a.pacientes?.cids_secundarios) ? a.pacientes.cids_secundarios : []
    ).filter((s: any): s is string => typeof s === "string");
    const profSpecs = a.profissionais?.especialidade
      ? a.profissionais.especialidade
          .split(",")
          .map((s: string) => s.trim())
          .filter(Boolean)
      : [];
    const intersection = pacSpecs.filter((s: string) =>
      profSpecs.some((ps: string) => ps.toLowerCase() === s.toLowerCase()),
    );
    if (intersection.length > 0) return intersection[0];
    if (profSpecs.length > 0) return profSpecs[0];
    return "Geral";
  };

  const isCoordenadora = (profId: string | null) => {
    if (!profId) return false;
    const prof = (profissionais || []).find((p: any) => p.id === profId);
    if (!prof?.especialidade) return false;
    return prof.especialidade
      .split(",")
      .map((s: string) => s.trim().toLowerCase())
      .includes("coordenadora ap");
  };

  const isAcionizaProf = (profId: string | null) => {
    if (!profId) return false;
    if (isCoordenadora(profId)) return true;
    const prof = (profissionais || []).find((p: any) => p.id === profId);
    return Boolean(prof?.nome?.toLowerCase().includes("acioniza"));
  };

  const isLorenzoBragaPatient = (pacienteNome?: string | null) => {
    if (!pacienteNome) return false;
    const norm = pacienteNome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    return norm.includes("lorenzo") && norm.includes("braga");
  };

  const isCleideProf = (profId: string | null) => {
    if (!profId) return false;
    const prof = (profissionais || []).find((p: any) => p.id === profId);
    return Boolean(prof?.nome?.toLowerCase().includes("cleide"));
  };

  const CLEIDE_EXCLUDED_APOIO_NAMES = [
    "alexandre amorim ferreira",
    "bernardo jose sarges lima camara",
    "dominic sansao pereira lira",
    "jose fernando cabral neto",
    "raphael coelho barros",
  ];

  const isCleideExcludedApoioPatient = (pacienteNome?: string | null) => {
    if (!pacienteNome) return false;
    const norm = pacienteNome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    return CLEIDE_EXCLUDED_APOIO_NAMES.some((ex) => norm.includes(ex) || ex.includes(norm));
  };

  const isGabrielaProf = (profId: string | null) => {
    if (!profId) return false;
    const prof = (profissionais || []).find((p: any) => p.id === profId);
    return Boolean(prof?.nome?.toLowerCase().includes("gabriela"));
  };

  const GABRIELA_EXCLUDED_APOIO_NAMES = [
    "angelo pietro barros silva",
    "antonio carlos ramalho olivio filho",
    "ethan cael melo matos",
  ];

  const isGabrielaExcludedApoioPatient = (pacienteNome?: string | null) => {
    if (!pacienteNome) return false;
    const norm = pacienteNome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    return GABRIELA_EXCLUDED_APOIO_NAMES.some((ex) => norm.includes(ex) || ex.includes(norm));
  };

  const getApoioSessionValue = (pacienteId: string, profissionalId: string, dataInicioStr: string) => {
    if (!pacienteId || !dataInicioStr) return 0;
    
    const date = new Date(dataInicioStr);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const competenciaStr = `${year}-${month}-01`;
    
    const p = patientDetailsMap.get(pacienteId);
    if (!p) return 0;
    
    const freq = p.apoio_frequencia || '2x';
    const customVal = p.apoio_valor_personalizado;
    
    const totalSessions = agendamentosRepasses.filter((ag: any) => {
      if (ag.paciente_id !== pacienteId || ag.profissional_id !== profissionalId) return false;
      const statusOk = ag.status === "realizado" || ag.status === "pago" || ag.status === "falta";
      if (!statusOk) return false;
      
      const agDate = new Date(ag.data_inicio);
      const agYear = agDate.getFullYear();
      const agMonth = String(agDate.getMonth() + 1).padStart(2, '0');
      const agCompetencia = `${agYear}-${agMonth}-01`;
      
      const specName = getAppointmentSpecialty(ag);
      const isApoio = specName === "Apoio" || specName === "AP";
      return isApoio && agCompetencia === competenciaStr;
    }).length;

    let fatValue = 0;
    const isLorenzoForAcioniza = isLorenzoBragaPatient(p.nome) && isAcionizaProf(profissionalId);
    const isLorenzoOtherApoio = isLorenzoBragaPatient(p.nome) && !isAcionizaProf(profissionalId);
    if (isLorenzoForAcioniza) {
      fatValue = 360.00;
    } else if (isLorenzoOtherApoio) {
      fatValue = 240.00;
    } else if (customVal !== null && customVal !== undefined && String(customVal) !== "") {
      const numVal = Number(customVal);
      if (freq !== 'avulso' || numVal > 60) {
        fatValue = numVal;
      } else {
        fatValue = (totalSessions > 0 ? totalSessions : 1) * numVal;
      }
    } else if (freq === 'avulso') {
      fatValue = (totalSessions > 0 ? totalSessions : 1) * 50.00;
    } else {
      fatValue = APOIO_RATES_MAP[freq] ?? 240.00;
    }
    
    const effectiveSessions = totalSessions > 0 ? totalSessions : 1;
    return fatValue / effectiveSessions;
  };

  // Helper to get session value
  const getAppointmentValue = (a: any) => {
    const spec = getAppointmentSpecialty(a);
    const isApoio = spec === "Apoio" || spec === "AP";
    if (isApoio) {
      return getApoioSessionValue(a.paciente_id, a.profissional_id, a.data_inicio);
    }

    const fatItem = faturaItensMap.get(a.id);
    if (fatItem) {
      return Number(fatItem.total || 0);
    }

    // Fallback logic equivalent to fn_get_pricing
    const prof = a.profissionais;
    if (!prof) return 0;

    const isAnamnese = a.observacoes?.includes("[Tipo: Anamnese]");

    const config = prof.valores_config || { especialidades: [], descontos: [] };
    const valorDefault = Number(prof.valor_sessao || 0);

    // 1. Check custom patient discount
    if (Array.isArray(config.descontos) && config.descontos.length > 0) {
      const d = config.descontos.find(
        (item: any) =>
          item.paciente_id === a.paciente_id &&
          String(item.especialidade || "").toLowerCase() === String(spec || "").toLowerCase(),
      );
      if (d) {
        return isAnamnese ? Number(d.valor_avaliacao || 0) : Number(d.valor_sessao || 0);
      }
    }

    // 2. Check standard specialty rates
    if (Array.isArray(config.especialidades) && config.especialidades.length > 0) {
      const e = config.especialidades.find(
        (item: any) => String(item.nome || "").toLowerCase() === String(spec || "").toLowerCase(),
      );
      if (e) {
        if (isAnamnese) {
          return Number(e.valor_avaliacao || 0);
        } else {
          if (String(spec).toLowerCase() === "ap") return 0;
          return Number(e.valor_sessao ?? valorDefault ?? 0);
        }
      }
    }

    // 3. Default professional rate
    if (isAnamnese) {
      return 0;
    } else {
      return valorDefault;
    }
  };

  const [customPatientDefaults, setCustomPatientDefaults] = useState<
    Record<string, Record<string, { value?: number; rate?: number }>>
  >({});

  const [customProfSalariesDefaults, setCustomProfSalariesDefaults] = useState<Record<string, number>>({});

  const [customProfSalariesOverrides, setCustomProfSalariesOverrides] = useState<Record<string, number>>({});
  const saveTimeoutRef = useRef<Record<string, any>>({});
  const periodKey = `${validInicio}_${validFim}`;

  // Synchronize database data from Supabase into customPatientDefaults, customProfSalariesDefaults, and customRepasses on load / period change
  useEffect(() => {
    if (!profissionais || profissionais.length === 0) return;

    const profSalaries: Record<string, number> = {};
    const patientDefs: Record<string, Record<string, { value?: number; rate?: number }>> = {};
    const periodRepasses: Record<string, Record<string, { sessions: number; value: number; rate: number }>> = {};

    profissionais.forEach((p: any) => {
      const cfg = (p.valores_config || {}) as any;
      if (cfg) {
        if (cfg.salarios_por_mes && typeof cfg.salarios_por_mes[periodKey] === "number" && cfg.salarios_por_mes[periodKey] > 0) {
          profSalaries[p.id] = cfg.salarios_por_mes[periodKey];
        } else if (typeof cfg.salario_fixo === "number" && cfg.salario_fixo > 0) {
          profSalaries[p.id] = cfg.salario_fixo;
        } else if (isAcionizaProf(p.id)) {
          profSalaries[p.id] = 300;
        }

        if (cfg.patient_defaults && typeof cfg.patient_defaults === "object") {
          patientDefs[p.id] = { ...cfg.patient_defaults };
        }

        if (cfg.repasses_overrides && typeof cfg.repasses_overrides[periodKey] === "object") {
          periodRepasses[p.id] = { ...cfg.repasses_overrides[periodKey] };
        }
      } else if (isAcionizaProf(p.id)) {
        profSalaries[p.id] = 300;
      }
    });

    setCustomProfSalariesDefaults(profSalaries);
    setCustomPatientDefaults(patientDefs);
    setCustomRepasses(periodRepasses);
  }, [profissionais, periodKey]);


  const getRepasseRates = (specialty: string) => {
    const specNorm = String(specialty || "").trim().toUpperCase();
    if (specNorm === "AT ABA") {
      return { profPct: 0.5, clinicPct: 0.5, label: "50% / 50%" };
    }
    if (specNorm === "APOIO" || specNorm === "AP") {
      return { profPct: 0.6, clinicPct: 0.4, label: "60% / 40%" };
    }
    return { profPct: 0.7, clinicPct: 0.3, label: "70% / 30%" };
  };

  const getProfessionalBreakdown = (sessoes: any[]) => {
    let standardCount = 0;
    let standardFat = 0;
    let standardRep = 0;

    let anamneseCount = 0;
    let anamneseFat = 0;
    let anamneseRep = 0;

    let normalCount = 0;
    let normalFat = 0;
    let normalRep = 0;

    let discountCount = 0;
    let discountFat = 0;
    let discountRep = 0;

    sessoes.forEach((a: any) => {
      const val = getAppointmentValue(a);
      const spec = getAppointmentSpecialty(a);
      const { profPct } = getRepasseRates(spec);
      const repVal = val * profPct;

      const isAnamnese = a.observacoes?.includes("[Tipo: Anamnese]");
      
      const config = a.profissionais?.valores_config || { especialidades: [], descontos: [] };
      const hasDiscount = Array.isArray(config.descontos) && config.descontos.some(
        (item: any) =>
          item.paciente_id === a.paciente_id &&
          String(item.especialidade || "").toLowerCase() === String(spec || "").toLowerCase()
      );

      if (isAnamnese) {
        anamneseCount++;
        anamneseFat += val;
        anamneseRep += repVal;
      } else {
        standardCount++;
        standardFat += val;
        standardRep += repVal;
      }

      if (hasDiscount) {
        discountCount++;
        discountFat += val;
        discountRep += repVal;
      } else {
        normalCount++;
        normalFat += val;
        normalRep += repVal;
      }
    });

    return {
      standardCount, standardFat, standardRep,
      anamneseCount, anamneseFat, anamneseRep,
      normalCount, normalFat, normalRep,
      discountCount, discountFat, discountRep
    };
  };

  // State variables for payment calculation tab
  const [selectedProfId, setSelectedProfId] = useState<string>("all");
  const [sessionStatusFilter, setSessionStatusFilter] = useState<string>("realizado_pago_falta");
  const [viewingProfDetail, setViewingProfDetail] = useState<string | null>(null);
  const [expandedProfs, setExpandedProfs] = useState<Set<string>>(new Set());
  const [customRepasses, setCustomRepasses] = useState<Record<string, Record<string, { sessions: number, value: number, rate: number }>>>({});

  const toggleExpandProf = (profId: string) => {
    setExpandedProfs((prev) => {
      const next = new Set(prev);
      if (next.has(profId)) {
        next.delete(profId);
      } else {
        next.add(profId);
      }
      return next;
    });
  };

  const getPatientBreakdownForSpecialty = (profId: string, spec: string, sessoes: any[]) => {
    const isApoio = isApoioSpec(spec);
    const isGabriela = isGabrielaProf(profId);
    const isCleide = isCleideProf(profId);
    const isAcioniza = isAcionizaProf(profId);
    
    // Group sessions by patient
    const groups: Record<
      string,
      {
        sessions: number;
        totalVal: number;
        defaultRate: number;
        pacienteNome: string;
        freqLabel: string;
      }
    > = {};

    sessoes.forEach((a: any) => {
      const s = getAppointmentSpecialty(a);
      if (s !== spec) return; // Only process sessions for this specialty

      const pacId = a.paciente_id;
      if (!pacId) return;
      const pacName = a.pacientes?.nome || "Paciente Sem Nome";

      if (isApoio && isCleide && isCleideExcludedApoioPatient(pacName)) return;
      if (isApoio && isGabriela && isGabrielaExcludedApoioPatient(pacName)) return;

      const val = getAppointmentValue(a);
      const { profPct } = getRepasseRates(spec);

      if (!groups[pacId]) {
        let freqLabel = "";
        const isLorenzoForAcioniza = isApoio && isAcioniza && isLorenzoBragaPatient(pacName);
        const isLorenzoOtherApoio = isApoio && !isAcioniza && isLorenzoBragaPatient(pacName);
        if (isLorenzoForAcioniza) {
          freqLabel = "Mensal (R$ 360.00/mês)";
        } else if (isLorenzoOtherApoio) {
          freqLabel = "Mensal (R$ 240.00/mês)";
        } else if (isApoio) {
          const p = patientDetailsMap.get(pacId);
          const freq = p?.apoio_frequencia || "2x";
          const customVal = p?.apoio_valor_personalizado;
          
          if (freq === "avulso" && (!customVal || Number(customVal) <= 60)) {
            freqLabel = `Avulso (R$ ${customVal !== null && customVal !== undefined ? Number(customVal).toFixed(2) : "50.00"}/sessão)`;
          } else if (freq.startsWith("semana_toda")) {
            const defSemana = freq === "semana_toda_500" ? "500.00" : freq === "semana_toda_600" ? "600.00" : "450.00";
            freqLabel = `Semana Toda (R$ ${customVal !== null && customVal !== undefined ? Number(customVal).toFixed(2) : defSemana}/mês)`;
          } else {
            const defRate = APOIO_RATES_MAP[freq] ? APOIO_RATES_MAP[freq].toFixed(2) : "240.00";
            const baseFreq = freq.startsWith("1x") ? "1x" : freq.startsWith("2x") ? "2x" : freq.startsWith("3x") ? "3x" : freq;
            freqLabel = `${baseFreq}/semana (R$ ${customVal !== null && customVal !== undefined ? Number(customVal).toFixed(2) : defRate}/mês)`;
          }
        }

        groups[pacId] = {
          sessions: 0,
          totalVal: 0,
          defaultRate: isGabriela ? 100 : profPct * 100,
          pacienteNome: pacName,
          freqLabel,
        };
      }
      groups[pacId].sessions += 1;
      groups[pacId].totalVal += val;
    });

    // Ensure all active Apoio patients linked to this professional are included in the breakdown
    if (isApoio) {
      const { profPct } = getRepasseRates(spec);
      patientDetailsMap.forEach((p, pId) => {
        if (!isPatientApoio(p)) return;
        if (groups[pId]) return; // Already present from sessions

        if (isCleide && isCleideExcludedApoioPatient(p.nome)) return;
        if (isGabriela && isGabrielaExcludedApoioPatient(p.nome)) return;

        const isLinked = (p.paciente_profissional || []).some((pp: any) => pp.profissional_id === profId);
        if (!isLinked) return;

        const linkedApoioProfs = (p.paciente_profissional || []).filter((pp: any) => {
          const pr = (profissionais || []).find((x: any) => x.id === pp.profissional_id);
          return isProfApoio(pr);
        });

        const hasSessionsWithOtherApoioProf = (agendamentosRepasses || []).some((a: any) => {
          if (a.paciente_id !== pId) return false;
          if (a.profissional_id === profId) return false;
          const statusOk = a.status === "realizado" || a.status === "pago" || a.status === "falta";
          if (!statusOk) return false;
          const aSpec = getAppointmentSpecialty(a);
          if (!isApoioSpec(aSpec)) return false;
          return linkedApoioProfs.some((pp: any) => pp.profissional_id === a.profissional_id);
        });

        const shouldBelong = !hasSessionsWithOtherApoioProf || linkedApoioProfs.length === 1;
        if (!shouldBelong) return;

        const freq = p?.apoio_frequencia || "2x";
        const customVal = p?.apoio_valor_personalizado;
        const isLorenzoForAcioniza = isAcioniza && isLorenzoBragaPatient(p.nome);
        const isLorenzoOtherApoio = !isAcioniza && isLorenzoBragaPatient(p.nome);

        let freqLabel = "";
        if (isLorenzoForAcioniza) {
          freqLabel = "Mensal (R$ 360.00/mês)";
        } else if (isLorenzoOtherApoio) {
          freqLabel = "Mensal (R$ 240.00/mês)";
        } else if (freq === "avulso" && (!customVal || Number(customVal) <= 60)) {
          freqLabel = `Avulso (R$ ${customVal !== null && customVal !== undefined ? Number(customVal).toFixed(2) : "50.00"}/sessão)`;
        } else if (freq.startsWith("semana_toda")) {
          const defSemana = freq === "semana_toda_500" ? "500.00" : freq === "semana_toda_600" ? "600.00" : "450.00";
          freqLabel = `Semana Toda (R$ ${customVal !== null && customVal !== undefined ? Number(customVal).toFixed(2) : defSemana}/mês)`;
        } else {
          const defRate = APOIO_RATES_MAP[freq] ? APOIO_RATES_MAP[freq].toFixed(2) : "240.00";
          const baseFreq = freq.startsWith("1x") ? "1x" : freq.startsWith("2x") ? "2x" : freq.startsWith("3x") ? "3x" : freq;
          freqLabel = `${baseFreq}/semana (R$ ${customVal !== null && customVal !== undefined ? Number(customVal).toFixed(2) : defRate}/mês)`;
        }

        let planVal = 0;
        if (isLorenzoForAcioniza) {
          planVal = 360.00;
        } else if (isLorenzoOtherApoio) {
          planVal = 240.00;
        } else if (customVal !== null && customVal !== undefined && String(customVal) !== "") {
          planVal = Number(customVal);
        } else if (freq === "avulso") {
          planVal = 50.00;
        } else {
          planVal = APOIO_RATES_MAP[freq] ?? 240.00;
        }

        let defaultSessions = 0;
        agendamentosRepasses.forEach((ag: any) => {
          if (ag.paciente_id === pId && ag.profissional_id === profId) {
            const agSpec = getAppointmentSpecialty(ag);
            if (isApoioSpec(agSpec)) {
              if (ag.status === "realizado" || ag.status === "pago" || ag.status === "falta") {
                defaultSessions++;
              }
            }
          }
        });

        groups[pId] = {
          sessions: defaultSessions,
          totalVal: planVal,
          defaultRate: isGabriela ? 100 : profPct * 100,
          pacienteNome: p.nome || "Paciente Sem Nome",
          freqLabel,
        };
      });
    }

    const list = Object.entries(groups).map(([pacId, data]) => {
      const key = isApoio ? `apoio_paciente_${pacId}` : `${spec}_paciente_${pacId}`;
      const override = customRepasses[profId]?.[key];
      const patientDefault = customPatientDefaults[profId]?.[key];

      const isLorenzoForAcioniza = isApoio && isAcioniza && isLorenzoBragaPatient(data.pacienteNome);
      const isLorenzoOtherApoio = isApoio && !isAcioniza && isLorenzoBragaPatient(data.pacienteNome);

      let defaultBaseValue = 0;
      if (isApoio) {
        if (isLorenzoForAcioniza) {
          defaultBaseValue = 360.00;
        } else if (isLorenzoOtherApoio) {
          defaultBaseValue = 240.00;
        } else if (data.totalVal > 0) {
          defaultBaseValue = data.totalVal;
        } else {
          const p = patientDetailsMap.get(pacId);
          const freq = p?.apoio_frequencia || "2x";
          const customVal = p?.apoio_valor_personalizado;
          if (customVal !== null && customVal !== undefined && String(customVal) !== "") {
            defaultBaseValue = Number(customVal);
          } else if (freq === "avulso") {
            defaultBaseValue = 50.00;
          } else {
            defaultBaseValue = APOIO_RATES_MAP[freq] ?? 240.00;
          }
        }
      } else {
        defaultBaseValue = data.sessions > 0 ? data.totalVal / data.sessions : 0;
      }

      const defaultBaseRate = isGabriela ? 100 : data.defaultRate;
      const currentDefaultValue = isLorenzoForAcioniza && (!patientDefault?.value || patientDefault.value === 240)
        ? 360.00
        : isLorenzoOtherApoio && (!patientDefault?.value || patientDefault.value === 360)
          ? 240.00
          : (patientDefault?.value !== undefined ? patientDefault.value : defaultBaseValue);
      const currentDefaultRate = isGabriela ? 100 : (patientDefault?.rate !== undefined ? patientDefault.rate : defaultBaseRate);
      
      const sessions = override?.sessions !== undefined ? override.sessions : data.sessions;
      const rate = isGabriela ? 100 : (override?.rate !== undefined ? override.rate : currentDefaultRate);
      
      let faturamento = 0;
      let repVal = 0;
      let value = 0;

      if (isApoio) {
        value = override?.value !== undefined ? override.value : currentDefaultValue;
        faturamento = value;
        repVal = faturamento * (rate / 100);
      } else {
        value = override?.value !== undefined ? override.value : currentDefaultValue;
        faturamento = sessions * value;
        repVal = faturamento * (rate / 100);
      }

      const unitRepVal = value * (rate / 100);

      const isValueModified = Math.abs(value - currentDefaultValue) > 0.01;
      const isRateModified = Math.abs(rate - currentDefaultRate) > 0.01;
      const isCustomized =
        Math.abs(value - defaultBaseValue) > 0.01 ||
        Math.abs(rate - defaultBaseRate) > 0.01 ||
        (patientDefault !== undefined && (patientDefault.value !== undefined || patientDefault.rate !== undefined)) ||
        (override !== undefined && (override.sessions !== undefined || override.value !== undefined || override.rate !== undefined));

      return {
        pacienteId: pacId,
        key,
        pacienteNome: data.pacienteNome,
        freqLabel: data.freqLabel,
        sessions,
        value,
        rate,
        unitRepVal,
        faturamento,
        repVal,
        defaultBaseValue,
        defaultBaseRate,
        currentDefaultValue,
        currentDefaultRate,
        isValueModified,
        isRateModified,
        isCustomized,
        hasCustomDefault: patientDefault !== undefined,
        defaultSessions: data.sessions,
      };
    });

    return list.filter((item) => {
      if (isApoio && isCleide && isCleideExcludedApoioPatient(item.pacienteNome)) return false;
      if (isApoio && isGabriela && isGabrielaExcludedApoioPatient(item.pacienteNome)) return false;
      return true;
    });
  };

  const handleMakePatientDefault = async (
    profId: string,
    key: string,
    patientName: string,
    field: "rate" | "value",
    val: number
  ) => {
    const newPatientDefaults = {
      ...customPatientDefaults,
      [profId]: {
        ...(customPatientDefaults[profId] || {}),
        [key]: {
          ...(customPatientDefaults[profId]?.[key] || {}),
          [field]: val,
        },
      },
    };
    setCustomPatientDefaults(newPatientDefaults);

    // 1. If it's an Apoio patient plan value, save directly to `pacientes.apoio_valor_personalizado`
    if (key.startsWith("apoio_paciente_") && field === "value") {
      const pacId = key.replace("apoio_paciente_", "");
      try {
        const { error: pacErr } = await supabase
          .from("pacientes")
          .update({ apoio_valor_personalizado: val })
          .eq("id", pacId);
        if (pacErr) {
          console.error("Erro ao atualizar apoio_valor_personalizado:", pacErr);
        }
      } catch (err) {
        console.error("Falha ao salvar valor do paciente:", err);
      }
    }

    // 2. Persist to profissionais.valores_config.patient_defaults in Supabase
    try {
      const prof = (profissionais || []).find((p: any) => p.id === profId);
      const currentConfig = (prof?.valores_config as any) || {};
      const currentDefs = currentConfig.patient_defaults || {};
      const updatedDefs = {
        ...currentDefs,
        [key]: {
          ...(currentDefs[key] || {}),
          [field]: val,
        },
      };
      const newConfig = {
        ...currentConfig,
        patient_defaults: updatedDefs,
      };

      const { error: profErr } = await supabase
        .from("profissionais")
        .update({ valores_config: newConfig })
        .eq("id", profId);
      if (profErr) {
        console.error("Erro ao salvar patient_defaults no profissional:", profErr);
      }
    } catch (err) {
      console.error("Falha ao atualizar config do profissional:", err);
    }

    // Clear active override for this field so it cleanly relies on the saved default
    setCustomRepasses((prev) => {
      const next = { ...prev };
      if (next[profId] && next[profId][key]) {
        const copyProf = { ...next[profId] };
        delete copyProf[key];
        next[profId] = copyProf;
      }
      return next;
    });

    queryClient.invalidateQueries({ queryKey: ["dir-profissionais"] });
    queryClient.invalidateQueries({ queryKey: ["dir-pacientes-min"] });
    queryClient.invalidateQueries({ queryKey: ["dir-agendamentos-repasses"] });
    queryClient.invalidateQueries({ queryKey: ["pacientes"] });
    queryClient.invalidateQueries({ queryKey: ["profissionais"] });

    const fieldLabel = field === "rate" ? `% Repasse (${Number(val.toFixed(2))}%)` : `Valor (R$ ${Number(val.toFixed(2))})`;
    toast.success(`${fieldLabel} sincronizado e salvo como padrão para ${patientName}!`);
  };

  const handleResetPatientDefault = async (
    profId: string,
    key: string,
    patientName: string
  ) => {
    const newPatientDefaults = { ...customPatientDefaults };
    if (newPatientDefaults[profId]) {
      const nextProf = { ...newPatientDefaults[profId] };
      delete nextProf[key];
      newPatientDefaults[profId] = nextProf;
      setCustomPatientDefaults(newPatientDefaults);
    }

    setCustomRepasses((prev) => {
      const next = { ...prev };
      if (next[profId]) {
        const nextProf = { ...next[profId] };
        delete nextProf[key];
        next[profId] = nextProf;
      }
      return next;
    });

    // 1. If it's an Apoio patient, reset pacientes.apoio_valor_personalizado
    if (key.startsWith("apoio_paciente_")) {
      const pacId = key.replace("apoio_paciente_", "");
      try {
        await supabase
          .from("pacientes")
          .update({ apoio_valor_personalizado: null })
          .eq("id", pacId);
      } catch (err) {
        console.error("Erro ao resetar apoio_valor_personalizado:", err);
      }
    }

    // 2. Remove from profissionais.valores_config (patient_defaults and repasses_overrides) in Supabase
    try {
      const prof = (profissionais || []).find((p: any) => p.id === profId);
      const currentConfig = (prof?.valores_config as any) || {};
      const currentDefs = { ...(currentConfig.patient_defaults || {}) };
      delete currentDefs[key];

      const currentOverrides = { ...(currentConfig.repasses_overrides || {}) };
      if (currentOverrides[periodKey]) {
        const periodCopy = { ...currentOverrides[periodKey] };
        delete periodCopy[key];
        currentOverrides[periodKey] = periodCopy;
      }

      const newConfig = {
        ...currentConfig,
        patient_defaults: currentDefs,
        repasses_overrides: currentOverrides,
      };

      await supabase
        .from("profissionais")
        .update({ valores_config: newConfig })
        .eq("id", profId);
    } catch (err) {
      console.error("Erro ao remover patient_defaults do profissional:", err);
    }

    queryClient.invalidateQueries({ queryKey: ["dir-profissionais"] });
    queryClient.invalidateQueries({ queryKey: ["dir-pacientes-min"] });
    queryClient.invalidateQueries({ queryKey: ["dir-agendamentos-repasses"] });
    queryClient.invalidateQueries({ queryKey: ["pacientes"] });
    queryClient.invalidateQueries({ queryKey: ["profissionais"] });

    toast.info(`Padrão original restaurado para ${patientName}.`);
  };

  const handleResetSpecialtyDefaults = async (
    profId: string,
    spec: string
  ) => {
    const isApoio = isApoioSpec(spec);
    const prefix = isApoio ? "apoio_paciente_" : `${spec}_paciente_`;

    const newPatientDefaults = { ...customPatientDefaults };
    if (newPatientDefaults[profId]) {
      const nextProf = { ...newPatientDefaults[profId] };
      Object.keys(nextProf).forEach((k) => {
        if (k.startsWith(prefix)) {
          delete nextProf[k];
        }
      });
      newPatientDefaults[profId] = nextProf;
      setCustomPatientDefaults(newPatientDefaults);
    }

    setCustomRepasses((prev) => {
      const next = { ...prev };
      if (next[profId]) {
        const nextProf = { ...next[profId] };
        Object.keys(nextProf).forEach((k) => {
          if (k.startsWith(prefix)) {
            delete nextProf[k];
          }
        });
        next[profId] = nextProf;
      }
      return next;
    });

    try {
      const prof = (profissionais || []).find((p: any) => p.id === profId);
      const currentConfig = (prof?.valores_config as any) || {};
      const currentDefs = { ...(currentConfig.patient_defaults || {}) };
      Object.keys(currentDefs).forEach((k) => {
        if (k.startsWith(prefix)) {
          delete currentDefs[k];
        }
      });

      const currentOverrides = { ...(currentConfig.repasses_overrides || {}) };
      if (currentOverrides[periodKey]) {
        const periodCopy = { ...currentOverrides[periodKey] };
        Object.keys(periodCopy).forEach((k) => {
          if (k.startsWith(prefix)) {
            delete periodCopy[k];
          }
        });
        currentOverrides[periodKey] = periodCopy;
      }

      const newConfig = {
        ...currentConfig,
        patient_defaults: currentDefs,
        repasses_overrides: currentOverrides,
      };

      await supabase
        .from("profissionais")
        .update({ valores_config: newConfig })
        .eq("id", profId);
    } catch (err) {
      console.error("Erro ao resetar patient_defaults da especialidade:", err);
    }

    queryClient.invalidateQueries({ queryKey: ["dir-profissionais"] });
    queryClient.invalidateQueries({ queryKey: ["dir-pacientes-min"] });
    queryClient.invalidateQueries({ queryKey: ["dir-agendamentos-repasses"] });
    queryClient.invalidateQueries({ queryKey: ["pacientes"] });
    queryClient.invalidateQueries({ queryKey: ["profissionais"] });

    toast.info(`Padrões originais restaurados para todos os pacientes de ${spec}.`);
  };

  const handleMakeProfSalaryDefault = async (profId: string, profName: string, amount: number) => {
    const next = { ...customProfSalariesDefaults, [profId]: amount };
    setCustomProfSalariesDefaults(next);

    try {
      const prof = (profissionais || []).find((p: any) => p.id === profId);
      const currentConfig = (prof?.valores_config as any) || {};
      const currentSalaries = currentConfig.salarios_por_mes || {};

      const newConfig = {
        ...currentConfig,
        salarios_por_mes: {
          ...currentSalaries,
          [periodKey]: amount,
        },
        salario_fixo: amount,
      };

      const { error } = await supabase
        .from("profissionais")
        .update({ valores_config: newConfig })
        .eq("id", profId);

      if (error) {
        console.error("Erro ao salvar salario_fixo no Supabase:", error);
      }
    } catch (err) {
      console.error("Falha ao salvar salário fixo:", err);
    }

    setCustomProfSalariesOverrides((prev) => {
      const copy = { ...prev };
      delete copy[profId];
      return copy;
    });

    queryClient.invalidateQueries({ queryKey: ["dir-profissionais"] });
    queryClient.invalidateQueries({ queryKey: ["profissionais"] });

    toast.success(`Salário fixo de ${brl(amount)} sincronizado e salvo como padrão para ${profName}!`);
  };

  const handleResetProfSalary = async (profId: string, profName: string) => {
    const isAcioniza = isAcionizaProf(profId);
    const next = { ...customProfSalariesDefaults };
    if (isAcioniza) {
      next[profId] = 300;
    } else {
      delete next[profId];
    }
    setCustomProfSalariesDefaults(next);
    setCustomProfSalariesOverrides((prev) => {
      const copy = { ...prev };
      delete copy[profId];
      return copy;
    });

    try {
      const prof = (profissionais || []).find((p: any) => p.id === profId);
      const currentConfig = (prof?.valores_config as any) || {};
      const currentSalaries = { ...(currentConfig.salarios_por_mes || {}) };
      delete currentSalaries[periodKey];

      const newConfig = { ...currentConfig, salarios_por_mes: currentSalaries };
      if (isAcioniza) {
        newConfig.salario_fixo = 300;
      } else {
        delete newConfig.salario_fixo;
      }

      await supabase
        .from("profissionais")
        .update({ valores_config: newConfig })
        .eq("id", profId);
    } catch (err) {
      console.error("Erro ao resetar salário no Supabase:", err);
    }

    queryClient.invalidateQueries({ queryKey: ["dir-profissionais"] });
    queryClient.invalidateQueries({ queryKey: ["profissionais"] });

    toast.info(`Salário fixo restaurado para ${isAcioniza ? "R$ 300,00" : "R$ 0,00"} para ${profName}.`);
  };

  const handleProfSalaryChange = (profId: string, valStr: string) => {
    const num = valStr === "" ? 0 : Number(valStr);
    setCustomProfSalariesOverrides((prev) => ({
      ...prev,
      [profId]: num,
    }));

    // Auto-save to Supabase debounced so all devices stay in sync
    const timerKey = `salary_${profId}`;
    if (saveTimeoutRef.current[timerKey]) {
      clearTimeout(saveTimeoutRef.current[timerKey]);
    }
    saveTimeoutRef.current[timerKey] = setTimeout(async () => {
      try {
        const prof = (profissionais || []).find((p: any) => p.id === profId);
        const currentConfig = (prof?.valores_config as any) || {};
        const currentSalaries = currentConfig.salarios_por_mes || {};

        const newConfig = {
          ...currentConfig,
          salarios_por_mes: {
            ...currentSalaries,
            [periodKey]: num,
          },
          salario_fixo: num,
        };

        await supabase
          .from("profissionais")
          .update({ valores_config: newConfig })
          .eq("id", profId);

        queryClient.invalidateQueries({ queryKey: ["dir-profissionais"] });
        queryClient.invalidateQueries({ queryKey: ["profissionais"] });
      } catch (err) {
        console.error("Erro ao sincronizar salário fixo no Supabase:", err);
      }
    }, 400);
  };

  const handleOverrideChange = (
    profId: string,
    key: string,
    field: "sessions" | "value" | "rate" | "unitRepVal",
    valStr: string,
    defaultSess: number,
    defaultValue: number,
    defaultRate: number,
    sessionValue: number
  ) => {
    let resolvedCurrent: { sessions: number; value: number; rate: number } = {
      sessions: defaultSess,
      value: defaultValue,
      rate: defaultRate,
    };

    setCustomRepasses((prev) => {
      const next = { ...prev };
      if (!next[profId]) {
        next[profId] = {};
      }

      const current = {
        sessions: prev[profId]?.[key]?.sessions !== undefined ? prev[profId][key].sessions : defaultSess,
        value: prev[profId]?.[key]?.value !== undefined ? prev[profId][key].value : defaultValue,
        rate: prev[profId]?.[key]?.rate !== undefined ? prev[profId][key].rate : defaultRate,
      };

      if (field === "sessions") {
        current.sessions = valStr === "" ? 0 : Number(valStr);
      } else if (field === "value") {
        current.value = valStr === "" ? 0 : Number(valStr);
      } else if (field === "rate") {
        current.rate = valStr === "" ? 0 : Number(valStr);
      } else if (field === "unitRepVal") {
        const unitValNum = valStr === "" ? 0 : Number(valStr);
        if (sessionValue > 0) {
          current.rate = Number(((unitValNum / sessionValue) * 100).toFixed(4));
        } else {
          current.rate = 0;
        }
      }

      resolvedCurrent = current;
      next[profId][key] = current;
      return next;
    });

    // Auto-save override to Supabase debounced so every device sees the change in real-time
    const timerKey = `override_${profId}_${key}`;
    if (saveTimeoutRef.current[timerKey]) {
      clearTimeout(saveTimeoutRef.current[timerKey]);
    }

    saveTimeoutRef.current[timerKey] = setTimeout(async () => {
      try {
        // If it's an Apoio patient plan value, auto-save to pacientes.apoio_valor_personalizado
        if (key.startsWith("apoio_paciente_") && field === "value") {
          const pacId = key.replace("apoio_paciente_", "");
          await supabase
            .from("pacientes")
            .update({ apoio_valor_personalizado: resolvedCurrent.value })
            .eq("id", pacId);
          queryClient.invalidateQueries({ queryKey: ["dir-pacientes-min"] });
          queryClient.invalidateQueries({ queryKey: ["pacientes"] });
        }

        const prof = (profissionais || []).find((p: any) => p.id === profId);
        const currentConfig = (prof?.valores_config as any) || {};
        const currentOverrides = currentConfig.repasses_overrides || {};
        const periodOverrides = currentOverrides[periodKey] || {};

        const newConfig = {
          ...currentConfig,
          repasses_overrides: {
            ...currentOverrides,
            [periodKey]: {
              ...periodOverrides,
              [key]: resolvedCurrent,
            },
          },
        };

        await supabase
          .from("profissionais")
          .update({ valores_config: newConfig })
          .eq("id", profId);

        queryClient.invalidateQueries({ queryKey: ["dir-profissionais"] });
        queryClient.invalidateQueries({ queryKey: ["dir-agendamentos-repasses"] });
      } catch (err) {
        console.error("Erro ao sincronizar alteração no Supabase:", err);
      }
    }, 400);
  };

  const handleSelectProf = (val: string) => {
    setSelectedProfId(val);
    if (val === "all") {
      setViewingProfDetail(null);
    } else {
      setViewingProfDetail(val);
    }
  };

  const validStatusRepasses = useMemo(() => {
    return agendamentosRepasses.filter((a: any) => {
      if (a.status === "cancelado") return false;

      let matchesStatus = true;
      if (sessionStatusFilter === "realizado_pago_falta") {
        matchesStatus = a.status === "realizado" || a.status === "pago" || a.status === "falta";
      } else if (sessionStatusFilter === "confirmado") {
        matchesStatus = a.status === "confirmado";
      } else if (sessionStatusFilter === "pago") {
        matchesStatus = a.status === "pago";
      } else if (sessionStatusFilter === "realizado") {
        matchesStatus = a.status === "realizado";
      }

      return matchesStatus;
    });
  }, [agendamentosRepasses, sessionStatusFilter]);

  const filteredRepasses = useMemo(() => {
    if (selectedProfId === "all") return validStatusRepasses;
    return validStatusRepasses.filter((a: any) => a.profissional_id === selectedProfId);
  }, [validStatusRepasses, selectedProfId]);

  const getDefaultVencimento = (
    competencia: string | Date | null | undefined,
    pacienteId?: string | null,
    especialidade?: string | null,
  ): string | null => {
    if (!competencia) return null;
    try {
      const compStr = typeof competencia === "string" ? competencia : format(competencia, "yyyy-MM-dd");
      const dateStr = compStr.length === 7 ? `${compStr}-01` : compStr;
      const parsed = new Date(dateStr + "T12:00:00");
      if (isNaN(parsed.getTime())) return null;

      if (pacienteId) {
        const p = patientDetailsMap.get(pacienteId);
        const isSessao = !isApoioSpec(especialidade) && !(p && p.valor_mensal && p.valor_mensal > 0);
        if (isSessao) {
          return dateStr;
        }
      }

      return format(addMonths(startOfMonth(parsed), 1), "yyyy-MM-dd");
    } catch {
      return null;
    }
  };

  const getResolvedVencimento = (fatura: any) => {
    if (!fatura) return null;

    const p = fatura.paciente_id ? patientDetailsMap.get(fatura.paciente_id) : null;
    const isSessao = !isApoioSpec(fatura.especialidade) && !(p && p.valor_mensal && p.valor_mensal > 0);

    if (isSessao) {
      // 1. Try to find date from linked items/agendamento
      if (fatura.id) {
        const items = (faturaItens || []).filter((item: any) => item.fatura_id === fatura.id);
        for (const item of items) {
          if (item.agendamento_id && agendamentoDateMap.has(item.agendamento_id)) {
            const rawDate = agendamentoDateMap.get(item.agendamento_id);
            if (rawDate) {
              const dt = new Date(rawDate);
              return dt.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
            }
          }
          if (item.descricao) {
            const m = item.descricao.match(/(\d{2})\/(\d{2})\/(\d{4})/);
            if (m) {
              return `${m[3]}-${m[2]}-${m[1]}`;
            }
          }
        }
      }

      // 2. If fatura.vencimento is set and NOT the old default (first day of following month)
      if (fatura.vencimento) {
        const legacyDefault = getDefaultVencimento(fatura.competencia);
        if (fatura.vencimento !== legacyDefault) {
          return fatura.vencimento;
        }
      }

      // 3. Check created_at in same month
      if (fatura.created_at) {
        const cr = new Date(fatura.created_at);
        const crStr = cr.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
        if (fatura.competencia && crStr.substring(0, 7) === String(fatura.competencia).substring(0, 7)) {
          return crStr;
        }
      }

      if (fatura.vencimento) return fatura.vencimento;
      if (fatura.competencia) return fatura.competencia;
      return null;
    }

    if (fatura.vencimento) return fatura.vencimento;
    if (fatura.competencia) {
      return getDefaultVencimento(fatura.competencia);
    }
    return null;
  };

  const getPatientPaymentStatus = (a: any) => {
    const fatItem = faturaItensMap.get(a.id);
    if (a.status === "pago" || fatItem?.faturas?.status === "paga") {
      return "paga";
    }
    const fat = fatItem?.faturas;
    if (!fat) {
      return "nao_faturado";
    }
    const resolvedVenc = getResolvedVencimento(fat);
    if (fat.status === "aberta" && resolvedVenc) {
      const today = startOfDay(new Date());
      const dueDate = startOfDay(new Date(resolvedVenc + "T12:00:00"));
      const diff = differenceInDays(today, dueDate);
      if (diff > 0) return "vencida";
    }
    return fat.status; // aberta, vencida, cancelada
  };

  const professionalPatients = useMemo(() => {
    if (!viewingProfDetail || viewingProfDetail === "all") return [];

    const map = new Map<
      string,
      {
        pacienteId: string;
        nome: string;
        totalSessões: number;
        faturamentoBruto: number;
        repasseProfissional: number;
        repasseApto: number;
        repasseBloqueado: number;
      }
    >();

    filteredRepasses.forEach((a: any) => {
      if (a.profissional_id !== viewingProfDetail) return;

      const pId = a.paciente_id;
      if (!pId) return;
      const pNome = a.pacientes?.nome || "Paciente Desconhecido";
      const val = getAppointmentValue(a);
      const spec = getAppointmentSpecialty(a);
      const { profPct } = getRepasseRates(spec);
      const repVal = val * profPct;

      const isClientePago = getPatientPaymentStatus(a) === "paga";

      let entry = map.get(pId);
      if (!entry) {
        entry = {
          pacienteId: pId,
          nome: pNome,
          totalSessões: 0,
          faturamentoBruto: 0,
          repasseProfissional: 0,
          repasseApto: 0,
          repasseBloqueado: 0,
        };
        map.set(pId, entry);
      }

      entry.totalSessões += 1;
      entry.faturamentoBruto += val;
      entry.repasseProfissional += repVal;
      if (isClientePago) {
        entry.repasseApto += repVal;
      } else {
        entry.repasseBloqueado += repVal;
      }
    });

    return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome));
  }, [filteredRepasses, viewingProfDetail]);

  const allConsolidatedRepasses = useMemo(() => {
    const groups = new Map<
      string,
      {
        profissionalId: string;
        nome: string;
        cor: string;
        especialidades: Set<string>;
        totalSessões: number;
        faturamentoBruto: number;
        repasseProfissional: number;
        comissaoClinica: number;
        repasseApto: number;
        repasseBloqueado: number;
        comissaoRecebida: number;
        comissaoPendente: number;
        sessoes: any[];
        salario: number;
        defaultSalary?: number;
        isSalaryModified?: boolean;
        isSalaryCustomized?: boolean;
        isAdm: boolean;
        cargo?: string;
      }
    >();

    // 1. Initialize all active professionals in the period
    (profissionais || []).forEach((p: any) => {
      if (!isProfActiveInPeriod(p, validInicio, validFim, true)) return;

      const isAdm = isProfissionalAdmin(p);
      const cargo = (p as any).cargo || (p.valores_config as any)?.cargo || (isAdm ? p.especialidade : null);
      const isAcioniza = isAcionizaProf(p.id);
      
      const periodMonths = periodMonthsCount;
      const baseSalary =
        customProfSalariesDefaults[p.id] !== undefined && customProfSalariesDefaults[p.id] > 0
          ? customProfSalariesDefaults[p.id]
          : isAcioniza
          ? 300
          : (customProfSalariesDefaults[p.id] ?? 0);
      const defaultSalary = baseSalary * (periodMonths > 1 ? periodMonths : 1);
      const currentSalary = customProfSalariesOverrides[p.id] !== undefined ? customProfSalariesOverrides[p.id] : defaultSalary;
      const isSalaryModified = Math.abs(currentSalary - defaultSalary) > 0.01;
      const isSalaryCustomized = isAcioniza
        ? (customProfSalariesDefaults[p.id] !== undefined && customProfSalariesDefaults[p.id] !== 300) ||
          (customProfSalariesOverrides[p.id] !== undefined && customProfSalariesOverrides[p.id] !== 300)
        : defaultSalary > 0 || (customProfSalariesOverrides[p.id] !== undefined && customProfSalariesOverrides[p.id] > 0);

      const specSet = new Set<string>();
      if (isAdm) {
        specSet.add(cargo || "Administrativo");
      } else if (p.especialidade) {
        p.especialidade.split(",").forEach((s: string) => {
          if (s.trim()) specSet.add(s.trim());
        });
      }

      groups.set(p.id, {
        profissionalId: p.id,
        nome: p.nome,
        cor: p.cor || "#3b82f6",
        especialidades: specSet,
        totalSessões: 0,
        faturamentoBruto: 0,
        repasseProfissional: currentSalary,
        comissaoClinica: 0,
        repasseApto: currentSalary,
        repasseBloqueado: 0,
        comissaoRecebida: 0,
        comissaoPendente: 0,
        sessoes: [],
        salario: currentSalary,
        defaultSalary,
        isSalaryModified,
        isSalaryCustomized,
        isAdm,
        cargo,
      });
    });

    // 2. Add sessions from validStatusRepasses
    validStatusRepasses.forEach((a: any) => {
      const profId = a.profissional_id;
      if (!profId) return;

      const spec = getAppointmentSpecialty(a);
      const isApoio = isApoioSpec(spec);
      const pacName = a.pacientes?.nome;

      if (isApoio && isCleideProf(profId) && isCleideExcludedApoioPatient(pacName)) return;
      if (isApoio && isGabrielaProf(profId) && isGabrielaExcludedApoioPatient(pacName)) return;

      let group = groups.get(profId);
      if (!group) {
        const profName = a.profissionais?.nome || "Desconhecido";
        const profCor = a.profissionais?.cor || "#000000";
        group = {
          profissionalId: profId,
          nome: profName,
          cor: profCor,
          especialidades: new Set<string>(),
          totalSessões: 0,
          faturamentoBruto: 0,
          repasseProfissional: 0,
          comissaoClinica: 0,
          repasseApto: 0,
          repasseBloqueado: 0,
          comissaoRecebida: 0,
          comissaoPendente: 0,
          sessoes: [],
          salario: 0,
          isAdm: false,
        };
        groups.set(profId, group);
      }

      group.especialidades.add(spec);
      group.sessoes.push(a);
    });

    // 3. Apply custom overrides and calculate totals per professional
    groups.forEach((group, profId) => {
      const isAcioniza = isAcionizaProf(profId);
      const isGabriela = isGabrielaProf(profId);
      const isCleide = isCleideProf(profId);

      // Group sessions by specialty and patient
      const patientSpecGroups: Record<
        string,
        {
          spec: string;
          pacId: string;
          sessions: number;
          totalVal: number;
          defaultRate: number;
          key: string;
        }
      > = {};

      group.sessoes.forEach((a: any) => {
        const spec = getAppointmentSpecialty(a);
        const pacId = a.paciente_id;
        if (!pacId) return;

        const isApoio = isApoioSpec(spec);
        if (isApoio && isCleide && isCleideExcludedApoioPatient(a.pacientes?.nome)) return;
        if (isApoio && isGabriela && isGabrielaExcludedApoioPatient(a.pacientes?.nome)) return;

        const val = getAppointmentValue(a);
        const { profPct } = getRepasseRates(spec);
        const defaultRate = isGabriela ? 100 : profPct * 100;
        const key = isApoio ? `apoio_paciente_${pacId}` : `${spec}_paciente_${pacId}`;
        const groupKey = `${spec}_${pacId}`;

        if (!patientSpecGroups[groupKey]) {
          patientSpecGroups[groupKey] = {
            spec,
            pacId,
            sessions: 0,
            totalVal: 0,
            defaultRate,
            key,
          };
        }
        patientSpecGroups[groupKey].sessions += 1;
        patientSpecGroups[groupKey].totalVal += val;
      });

      // Ensure all active Apoio patients linked to this professional are included in calculation
      const profObj = (profissionais || []).find((pr: any) => pr.id === profId);
      const isProfApoioObj = isProfApoio(profObj) || group.especialidades.has("Apoio") || group.especialidades.has("AP");

      if (isProfApoioObj) {
        const { profPct } = getRepasseRates("Apoio");
        patientDetailsMap.forEach((p, pId) => {
          if (!isPatientApoio(p)) return;
          if (isCleide && isCleideExcludedApoioPatient(p.nome)) return;
          if (isGabriela && isGabrielaExcludedApoioPatient(p.nome)) return;

          const groupKey = `Apoio_${pId}`;
          if (patientSpecGroups[groupKey]) return; // already present from sessions

          const isLinked = (p.paciente_profissional || []).some((pp: any) => pp.profissional_id === profId);
          if (!isLinked) return;

          const linkedApoioProfs = (p.paciente_profissional || []).filter((pp: any) => {
            const pr = (profissionais || []).find((x: any) => x.id === pp.profissional_id);
            return isProfApoio(pr);
          });

          const hasSessionsWithOtherApoioProf = (agendamentosRepasses || []).some((a: any) => {
            if (a.paciente_id !== pId) return false;
            if (a.profissional_id === profId) return false;
            const statusOk = a.status === "realizado" || a.status === "pago" || a.status === "falta";
            if (!statusOk) return false;
            const aSpec = getAppointmentSpecialty(a);
            if (!isApoioSpec(aSpec)) return false;
            return linkedApoioProfs.some((pp: any) => pp.profissional_id === a.profissional_id);
          });

          const shouldBelong = !hasSessionsWithOtherApoioProf || linkedApoioProfs.length === 1;
          if (!shouldBelong) return;

          const freq = p?.apoio_frequencia || "2x";
          const customVal = p?.apoio_valor_personalizado;
          const isLorenzoForAcioniza = isAcioniza && isLorenzoBragaPatient(p.nome);

          let planVal = 0;
          if (isLorenzoForAcioniza) {
            planVal = 360.00;
          } else if (customVal !== null && customVal !== undefined && String(customVal) !== "") {
            planVal = Number(customVal);
          } else if (freq === "avulso") {
            planVal = 50.00;
          } else {
            planVal = APOIO_RATES_MAP[freq] ?? 240.00;
          }

          let defaultSessions = 0;
          agendamentosRepasses.forEach((ag: any) => {
            if (ag.paciente_id === pId && ag.profissional_id === profId) {
              const agSpec = getAppointmentSpecialty(ag);
              if (isApoioSpec(agSpec)) {
                if (ag.status === "realizado" || ag.status === "pago" || ag.status === "falta") {
                  defaultSessions++;
                }
              }
            }
          });

          patientSpecGroups[groupKey] = {
            spec: "Apoio",
            pacId: pId,
            sessions: defaultSessions,
            totalVal: planVal,
            defaultRate: isGabriela ? 100 : profPct * 100,
            key: `apoio_paciente_${pId}`,
          };
        });

        const hasApoioEntries = Object.values(patientSpecGroups).some((g) => isApoioSpec(g.spec));
        if (hasApoioEntries) {
          group.especialidades.add("Apoio");
        } else if (isGabriela) {
          group.especialidades.delete("Apoio");
          group.especialidades.delete("AP");
        }
      }

      let totalSess = 0;
      let totalFat = 0;
      let totalRep = 0;

      Object.values(patientSpecGroups).forEach((data) => {
        const patientDefault = customPatientDefaults[profId]?.[data.key];
        const override = customRepasses[profId]?.[data.key];
        const defaultRate = isGabriela ? 100 : (patientDefault?.rate !== undefined ? patientDefault.rate : data.defaultRate);
        const rate = isGabriela ? 100 : (override?.rate !== undefined ? override.rate : defaultRate);
        const sessions = override?.sessions !== undefined ? override.sessions : data.sessions;

        if (isApoioSpec(data.spec)) {
          const isLorenzoForAcioniza = isAcioniza && isLorenzoBragaPatient(patientDetailsMap.get(data.pacId)?.nome);
          const isLorenzoOtherApoio = !isAcioniza && isLorenzoBragaPatient(patientDetailsMap.get(data.pacId)?.nome);
          let baseVal = isLorenzoForAcioniza ? 360.00 : isLorenzoOtherApoio ? 240.00 : data.totalVal;
          if (baseVal <= 0) {
            const p = patientDetailsMap.get(data.pacId);
            const freq = p?.apoio_frequencia || "2x";
            const customVal = p?.apoio_valor_personalizado;
            if (isLorenzoForAcioniza) {
              baseVal = 360.00;
            } else if (isLorenzoOtherApoio) {
              baseVal = 240.00;
            } else if (customVal !== null && customVal !== undefined && String(customVal) !== "") {
              baseVal = Number(customVal);
            } else if (freq === "avulso") {
              baseVal = 50.00;
            } else {
              baseVal = APOIO_RATES_MAP[freq] ?? 240.00;
            }
          }
          const defaultVal = isLorenzoForAcioniza && (!patientDefault?.value || patientDefault.value === 240)
            ? 360.00
            : isLorenzoOtherApoio && (!patientDefault?.value || patientDefault.value === 360)
              ? 240.00
              : (patientDefault?.value !== undefined ? patientDefault.value : baseVal);
          const pacSessions = (agendamentosRepasses || []).filter(
            (ag: any) => ag.paciente_id === data.pacId && ag.profissional_id === profId && (ag.status === "realizado" || ag.status === "pago" || ag.status === "falta")
          );
          const distinctMonths = new Set(pacSessions.map((ag: any) => ag.data_inicio ? String(ag.data_inicio).substring(0, 7) : "").filter(Boolean)).size;
          const monthsMultiplier = distinctMonths > 1 ? distinctMonths : 1;
          const totalVal = override?.value !== undefined ? override.value : defaultVal * monthsMultiplier;
          const repVal = totalVal * (rate / 100);

          totalSess += sessions;
          totalFat += totalVal;
          totalRep += repVal;
        } else {
          const defaultAvg = patientDefault?.value !== undefined ? patientDefault.value : (data.sessions > 0 ? data.totalVal / data.sessions : 0);
          const value = override?.value !== undefined ? override.value : defaultAvg;
          const totalVal = sessions * value;
          const repVal = totalVal * (rate / 100);

          totalSess += sessions;
          totalFat += totalVal;
          totalRep += repVal;
        }
      });

      group.totalSessões = totalSess;
      group.faturamentoBruto = totalFat;
      group.repasseProfissional = totalRep + group.salario;

      group.comissaoClinica = group.faturamentoBruto - totalRep;
      group.repasseApto = group.repasseProfissional;
      group.comissaoRecebida = group.comissaoClinica;
    });

    return Array.from(groups.values()).sort((a, b) => a.nome.localeCompare(b.nome));
  }, [validStatusRepasses, agendamentosRepasses, profissionais, patientDetailsMap, customRepasses, customPatientDefaults, customProfSalariesDefaults, customProfSalariesOverrides, effectiveInicio, effectiveFim]);

  const consolidatedRepasses = useMemo(() => {
    if (selectedProfId === "all") return allConsolidatedRepasses;
    return allConsolidatedRepasses.filter((g) => g.profissionalId === selectedProfId);
  }, [allConsolidatedRepasses, selectedProfId]);

  const totalRepasseProfissionaisGeral = useMemo(() => {
    return allConsolidatedRepasses.reduce((acc, g) => acc + g.repasseProfissional, 0);
  }, [allConsolidatedRepasses]);

  const repasseStats = useMemo(() => {
    let totalSessões = 0;
    let faturamentoBruto = 0;
    let repasseProfissional = 0;
    let comissaoClinica = 0;

    consolidatedRepasses.forEach((group) => {
      totalSessões += group.totalSessões;
      faturamentoBruto += group.faturamentoBruto;
      repasseProfissional += group.repasseProfissional;
      comissaoClinica += group.comissaoClinica;
    });

    return {
      totalSessões,
      faturamentoBruto,
      repasseProfissional,
      comissaoClinica,
      repasseApto: repasseProfissional,
      repasseBloqueado: 0,
      comissaoRecebida: comissaoClinica,
      comissaoPendente: 0,
    };
  }, [consolidatedRepasses]);

  const repasseCardsStats = useMemo(() => {
    let totalSessões = 0;
    let repasseTotal = 0;
    let comissaoTotal = 0;

    consolidatedRepasses.forEach((group) => {
      totalSessões += group.totalSessões;
      repasseTotal += group.repasseProfissional;
      comissaoTotal += group.comissaoClinica;
    });

    return {
      totalSessões,
      repasseTotal,
      comissaoTotal,
    };
  }, [consolidatedRepasses]);

  // Auto-sync monthly repasse total to localStorage for Despesas forecasting
  useEffect(() => {
    if (totalRepasseProfissionaisGeral > 0 && inicio && typeof window !== "undefined") {
      const anoMes = inicio.substring(0, 7);
      try {
        localStorage.setItem(`diretoria_repasse_total_${anoMes}`, String(totalRepasseProfissionaisGeral));
      } catch (e) {
        console.error("Failed to sync diretoria_repasse_total to localStorage", e);
      }
    }
  }, [totalRepasseProfissionaisGeral, inicio]);

  // Calculations
  const stats = useMemo(() => {
    // Faturamento Recebido (Pagas)
    const faturamentoRecebido = (faturas || [])
      .filter((f) => f.status === "paga")
      .reduce((acc, f) => acc + getFaturaEffectiveValue(f), 0);

    // Faturamento A Receber (Abertas)
    const faturamentoAReceber = (faturas || [])
      .filter((f) => f.status === "aberta")
      .reduce((acc, f) => acc + getFaturaEffectiveValue(f), 0);

    // Faturamento Vencido (Vencidas)
    const faturamentoVencido = (faturas || [])
      .filter((f) => f.status === "vencida")
      .reduce((acc, f) => acc + getFaturaEffectiveValue(f), 0);

    // Faturamento Pendente (Abertas/Vencidas)
    const faturamentoPendente = faturamentoAReceber + faturamentoVencido;

    // Faturamento Geral (Total Faturas)
    const faturamentoTotal = (faturas || [])
      .filter((f) => f.status !== "cancelada")
      .reduce((acc, f) => acc + getFaturaEffectiveValue(f), 0);

    // Despesas Operacionais (Registradas no sistema de despesas)
    const despesasOperacionais = (despesas || []).reduce((acc, d) => acc + Number(d.valor), 0);

    // Pagamento dos Profissionais (Repasses de todo o período selecionado)
    const repasseProfissionais = totalRepasseProfissionaisGeral;

    // Despesas Totais = Operacionais + Repasses dos Profissionais
    const totalDespesas = despesasOperacionais + repasseProfissionais;

    // Balanços
    const balancoReal = faturamentoRecebido - totalDespesas;
    const balancoEstimado = faturamentoTotal - totalDespesas;

    return {
      faturamentoRecebido,
      faturamentoAReceber,
      faturamentoVencido,
      faturamentoPendente,
      faturamentoTotal,
      despesasOperacionais,
      repasseProfissionais,
      totalDespesas,
      balancoReal,
      balancoEstimado,
    };
  }, [faturas, faturaItens, despesas, patientDetailsMap, totalRepasseProfissionaisGeral]);

  const caixaLiquidoReal = stats.balancoReal;
  const caixaLiquidoPrevisto = stats.balancoEstimado;

  // Billing Filters
  const [searchPatient, setSearchPatient] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [receitaReportOpen, setReceitaReportOpen] = useState(false);

  const receitaRecebidaItems = useMemo(() => {
    const parseValorNum = (val?: number | string | null) => {
      if (val == null) return 0;
      const raw = String(val).trim();
      if (!raw) return 0;
      const norm = raw.includes(",") ? raw.replace(/\./g, "").replace(",", ".") : raw;
      const n = Number(norm);
      return Number.isFinite(n) ? n : 0;
    };

    const itemsByFaturaId = new Map<string, any[]>();
    (faturaItens || []).forEach((it: any) => {
      if (!it.fatura_id) return;
      const arr = itemsByFaturaId.get(it.fatura_id) || [];
      arr.push(it);
      itemsByFaturaId.set(it.fatura_id, arr);
    });

    const result: ReceitaRecebidaItem[] = [];

    (faturas || [])
      .filter((f) => f.status === "paga")
      .forEach((f) => {
        const p = f.paciente_id ? patientDetailsMap.get(f.paciente_id) : null;
        const pacienteNome = p?.nome || "Paciente";
        const baseDesc = f.especialidade || f.observacoes || "Atendimento";
        const valorEfetivo = getFaturaEffectiveValue(f);

        const linkedItems = itemsByFaturaId.get(f.id) || [];
        const linkedObsList = linkedItems
          .map((it) => (it.agendamento_id ? agendamentoObsMap.get(it.agendamento_id) : undefined))
          .filter((obs): obs is string => Boolean(obs));

        // 1. Verificar se há pagamento dividido (ex: Pix + Espécie) com valores individuais no agendamento vinculado
        const parsedLinks = linkedObsList.map((obs) => ({
          obs,
          parsed: parsePagamentoSimples(obs),
        }));
        const splitEntry = parsedLinks.find(
          (entry) =>
            entry.parsed.pagamentos.length > 1 &&
            entry.parsed.pagamentos.some((pg) => parseValorNum(pg.valor) > 0)
        );

        if (splitEntry && valorEfetivo > 0) {
          const validSlices = splitEntry.parsed.pagamentos
            .map((pg) => ({ ...pg, numVal: parseValorNum(pg.valor) }))
            .filter((pg) => pg.numVal > 0);
          const sumSlices = validSlices.reduce((acc, pg) => acc + pg.numVal, 0);

          if (validSlices.length > 0 && sumSlices > 0) {
            let allocated = 0;
            validSlices.forEach((pg, idx) => {
              const isLast = idx === validSlices.length - 1;
              const sliceVal = isLast
                ? Math.max(0, Number((valorEfetivo - allocated).toFixed(2)))
                : Number(((pg.numVal / sumSlices) * valorEfetivo).toFixed(2));
              allocated += sliceVal;
              result.push({
                id: `${f.id}-pg-${idx}`,
                pacienteNome,
                descricao: `${baseDesc} (${idx + 1}/${validSlices.length})`,
                valor: sliceVal,
                metodoRaw: pg.forma,
                pagoEm: pg.data || f.pago_em,
                competencia: f.competencia,
              });
            });
            return;
          }
        }

        // 2. Resolver forma de pagamento única:
        // Priorizar método explícito não-padrão da fatura; caso contrário usar [Meio: ...] do agendamento vinculado
        const fatMetodoNorm = (f.metodo || "").trim().toLowerCase();
        const explicitAgMeio = parsedLinks.find(
          (entry) => /\[Meio:/i.test(entry.obs) || entry.parsed.meio !== "Pix"
        )?.parsed.meio;

        let resolvedMetodo: string | null | undefined = f.metodo;
        if ((!fatMetodoNorm || fatMetodoNorm === "pix") && explicitAgMeio) {
          resolvedMetodo = explicitAgMeio;
        } else if (!fatMetodoNorm) {
          resolvedMetodo = "pix";
        }

        result.push({
          id: f.id,
          pacienteNome,
          descricao: baseDesc,
          valor: valorEfetivo,
          metodoRaw: resolvedMetodo,
          pagoEm: f.pago_em,
          competencia: f.competencia,
        });
      });

    return result;
  }, [faturas, faturaItens, agendamentoObsMap, patientDetailsMap]);
  const [selectedBillingProfs, setSelectedBillingProfs] = useState<string[]>([]);
  const [billingProfSearch, setBillingProfSearch] = useState("");
  const [billingProfsPopoverOpen, setBillingProfsPopoverOpen] = useState(false);
  const [paymentTypeFilter, setPaymentTypeFilter] = useState<"all" | "mensal" | "sessao">("all");
  const [subTab, setSubTab] = useState<"consolidado" | "historico">("consolidado");

  const filteredBillingProfList = useMemo(() => {
    return (profissionais || [])
      .filter((p: any) => {
        if (selectedBillingProfs.includes(p.id)) return true;
        return isProfActiveInPeriod(p, validInicio, validFim);
      })
      .filter((p: any) =>
        normalizeString(p.nome).includes(normalizeString(billingProfSearch))
      )
      .sort((a: any, b: any) => {
        const aSel = selectedBillingProfs.includes(a.id);
        const bSel = selectedBillingProfs.includes(b.id);
        if (aSel && !bSel) return -1;
        if (!aSel && bSel) return 1;
        return a.nome.localeCompare(b.nome);
      });
  }, [profissionais, validInicio, validFim, selectedBillingProfs, billingProfSearch]);

  // Patient Faturas Modal state
  const [patientFaturasDialog, setPatientFaturasDialog] = useState<{
    open: boolean;
    pacienteId: string;
    pacienteNome: string;
  }>({ open: false, pacienteId: "", pacienteNome: "" });

  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [batchEditPaymentDialog, setBatchEditPaymentDialog] = useState<{
    open: boolean;
    pago_em: string;
    metodo: string;
    observacoes: string;
  }>({
    open: false,
    pago_em: format(new Date(), "yyyy-MM-dd"),
    metodo: "pix",
    observacoes: "",
  });

  const handleOpenPatientFaturas = (pacienteId: string, pacienteNome: string) => {
    setPatientFaturasDialog({ open: true, pacienteId, pacienteNome });
  };



  // Memoized consolidated billing by patient
  const consolidatedPatients = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        pacienteId: string;
        billingType: "mensal" | "sessao";
        nome: string;
        faturasPendentesCount: number;
        totalPendente: number;
        totalPago: number;
        totalGeral: number;
        temAtraso: boolean;
        faturas: any[];
      }
    >();

    for (const f of faturas || []) {
      if (selectedBillingProfs.length > 0) {
        const profIds = faturaProfIdsMap.get(f.id);
        const matchesProf = profIds ? selectedBillingProfs.some((pId) => profIds.has(pId)) : false;
        if (!matchesProf) continue;
      }

      const pId = f.paciente_id;
      if (!pId) continue;
      const patientName = patientMap.get(pId) || "Paciente Desconhecido";
      const pDetails = patientDetailsMap.get(pId);
      
      const billingType = isApoioSpec(f.especialidade) 
        ? "mensal" 
        : (pDetails && pDetails.valor_mensal && pDetails.valor_mensal > 0 ? "mensal" : "sessao");

      const key = `${pId}-${billingType}`;

      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          pacienteId: pId,
          billingType,
          nome: patientName,
          faturasPendentesCount: 0,
          totalPendente: 0,
          totalPago: 0,
          totalGeral: 0,
          temAtraso: false,
          faturas: [],
        };
        map.set(key, entry);
      }

      entry.faturas.push(f);
      const val = getFaturaEffectiveValue(f);

      if (f.status === "paga") {
        entry.totalPago += val;
      } else if (f.status === "aberta" || f.status === "vencida") {
        entry.totalPendente += val;
        entry.faturasPendentesCount += 1;

        // Calculate delay days
        const resolvedVenc = getResolvedVencimento(f);
        if (resolvedVenc) {
          const today = startOfDay(new Date());
          const dueDate = startOfDay(new Date(resolvedVenc + "T12:00:00"));
          const diff = differenceInDays(today, dueDate);
          if (diff > 0 || f.status === "vencida") {
            entry.temAtraso = true;
          }
        }
      }

      if (f.status !== "cancelada") {
        entry.totalGeral += val;
      }
    }

    return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome));
  }, [faturas, patientMap, selectedBillingProfs, faturaProfIdsMap, patientDetailsMap, faturaItens]);

  const filteredConsolidated = useMemo(() => {
    return consolidatedPatients.filter((c) => {
      const matchesPatient = normalizeString(c.nome).includes(normalizeString(searchPatient));
      const resps = responsaveisMap.get(c.pacienteId) || [];
      const matchesResp = resps.some((r) =>
        normalizeString(r.nome).includes(normalizeString(searchPatient))
      );
      const matchesSearch = matchesPatient || matchesResp;
      
      if (statusFilter === "aberta" && c.totalPendente === 0) return false;
      if (statusFilter === "paga" && c.totalPago === 0) return false;
      if (statusFilter === "vencida" && !c.temAtraso) return false;
      return matchesSearch;
    });
  }, [consolidatedPatients, searchPatient, statusFilter, responsaveisMap]);

  const patientFaturas = useMemo(() => {
    if (!patientFaturasDialog.pacienteId) return [];
    return (faturas || [])
      .filter((f) => {
        const matchesPatient = f.paciente_id === patientFaturasDialog.pacienteId;
        let matchesProf = true;
        if (selectedBillingProfs.length > 0) {
          const profIds = faturaProfIdsMap.get(f.id);
          matchesProf = profIds ? selectedBillingProfs.some((pId) => profIds.has(pId)) : false;
        }
        return matchesPatient && matchesProf;
      })
      .sort((a, b) => new Date(b.competencia).getTime() - new Date(a.competencia).getTime());
  }, [faturas, patientFaturasDialog.pacienteId, selectedBillingProfs, faturaProfIdsMap]);

  const patientDetailedRows = useMemo(() => {
    const rows: any[] = [];
    (patientFaturas || []).forEach((f) => {
      const isApoio = isApoioSpec(f.especialidade);
      let items = (faturaItens || []).filter((item: any) => item.fatura_id === f.id);
      if (isApoio) {
        items = items.filter((item: any) => !item.agendamento_id);
      }
      if (items.length === 0) {
        // Manual fatura or fatura with no items
        const rowProfId = f.profissional_id;
        if (selectedBillingProfs.length > 0 && rowProfId && !selectedBillingProfs.includes(rowProfId)) return;

        let rowDesc = f.observacoes || (f.especialidade ? `${f.especialidade} (Manual)` : "Cobrança Manual");
        if (isApoio) {
          const p = patientDetailsMap.get(f.paciente_id);
          const freq = p?.apoio_frequencia || '2x';
          rowDesc = APOIO_FREQ_LABELS[freq] || "Pacote Apoio";
        }

        let profNome = f.profissional_id ? (professionalMap.get(f.profissional_id) || "—") : "—";
        if (isApoio && profNome === "—") {
          const fatProfs = faturaProfIdsMap.get(f.id);
          if (fatProfs && fatProfs.size > 0) {
            profNome = Array.from(fatProfs)
              .map((pId: string) => professionalMap.get(pId))
              .filter(Boolean)
              .join(", ") || "—";
          } else {
            const p = patientDetailsMap.get(f.paciente_id);
            const pProfs = p?.paciente_profissional || [];
            profNome = pProfs
              .filter((pp: any) => professionalMatchesSpecialty(pp.profissional_id, f.especialidade))
              .map((pp: any) => professionalMap.get(pp.profissional_id))
              .filter(Boolean)
              .join(", ") || "—";
          }
        }

        rows.push({
          id: `fatura-${f.id}`,
          faturaId: f.id,
          paciente_id: f.paciente_id,
          competencia: f.competencia,
          vencimento: getResolvedVencimento(f),
          pago_em: f.pago_em,
          status: f.status,
          metodo: f.metodo,
          valor: isApoio ? getApoioFaturaValor(f) : (Number(f.valor) || 0),
          descricao: rowDesc,
          profissionalNome: profNome,
          especialidade: f.especialidade || null,
          fatura: f,
          isFaturaOnly: true,
        });
      } else {
        // Session items
        items.forEach((item: any) => {
          const itemProfId = item.agendamento_id ? agendamentoProfIdMap.get(item.agendamento_id) : f.profissional_id;
          const isApoioMatch = isApoio && selectedBillingProfs.length > 0 && faturaProfIdsMap.get(f.id);
          const matchedApoioProf = isApoioMatch ? selectedBillingProfs.find((pId) => faturaProfIdsMap.get(f.id)?.has(pId)) : null;

          if (selectedBillingProfs.length > 0) {
            if (isApoio) {
              const matchesApoio = faturaProfIdsMap.get(f.id) ? selectedBillingProfs.some((pId) => faturaProfIdsMap.get(f.id)?.has(pId)) : false;
              if (!matchesApoio && (!itemProfId || !selectedBillingProfs.includes(itemProfId))) return;
            } else {
              if (!itemProfId || !selectedBillingProfs.includes(itemProfId)) return;
            }
          }

          const profName = matchedApoioProf
            ? (professionalMap.get(matchedApoioProf) || "—")
            : (item.agendamento_id ? (agendamentoProfIdMap.get(item.agendamento_id) ? professionalMap.get(agendamentoProfIdMap.get(item.agendamento_id)!) : null) : null);
          let finalProfName = profName || (f.profissional_id ? (professionalMap.get(f.profissional_id) || "—") : "—");
          if (isApoio && finalProfName === "—") {
            const fatProfs = faturaProfIdsMap.get(f.id);
            if (fatProfs && fatProfs.size > 0) {
              finalProfName = Array.from(fatProfs)
                .map((pId: string) => professionalMap.get(pId))
                .filter(Boolean)
                .join(", ") || "—";
            } else {
              const p = patientDetailsMap.get(f.paciente_id);
              const pProfs = p?.paciente_profissional || [];
              finalProfName = pProfs
                .filter((pp: any) => professionalMatchesSpecialty(pp.profissional_id, f.especialidade))
                .map((pp: any) => professionalMap.get(pp.profissional_id))
                .filter(Boolean)
                .join(", ") || "—";
            }
          }

          let rowDesc = item.descricao || "Sessão";
          if (isApoio) {
            if (item.descricao && item.descricao.startsWith("Pacote Apoio")) {
              rowDesc = item.descricao;
            } else {
              const p = patientDetailsMap.get(f.paciente_id);
              const freq = p?.apoio_frequencia || '2x';
              rowDesc = APOIO_FREQ_LABELS[freq] || "Pacote Apoio";
            }
          }
          
          let itemVencimento: string | null = null;
          if (item.agendamento_id && agendamentoDateMap.has(item.agendamento_id)) {
            const agDate = agendamentoDateMap.get(item.agendamento_id);
            if (agDate) {
              const dt = new Date(agDate);
              itemVencimento = dt.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
            }
          }
          if (!itemVencimento && item.descricao) {
            const m = item.descricao.match(/(\d{2})\/(\d{2})\/(\d{4})/);
            if (m) {
              itemVencimento = `${m[3]}-${m[2]}-${m[1]}`;
            }
          }

          const isSessaoPatient = !isApoio && !(patientDetailsMap.get(f.paciente_id)?.valor_mensal > 0);
          const finalItemVencimento = isApoio
            ? getResolvedVencimento(f)
            : (isSessaoPatient ? (itemVencimento || getResolvedVencimento(f)) : getResolvedVencimento(f));

          rows.push({
            id: `item-${item.id}`,
            faturaId: f.id,
            paciente_id: f.paciente_id,
            competencia: f.competencia,
            vencimento: finalItemVencimento,
            pago_em: f.pago_em,
            status: f.status,
            metodo: f.metodo,
            valor: isApoio 
              ? getApoioFaturaValor(f) 
              : (f.status === "paga" && Number(f.valor) > 0 ? Number(f.valor) : (Number(item.total || 0))),
            descricao: rowDesc,
            profissionalNome: finalProfName,
            especialidade: f.especialidade || null,
            fatura: f,
            item: item,
            isFaturaOnly: false,
          });
        });
      }
    });

    // Sort by session date/time ascending, falling back to competence/vencimento
    return rows.sort((a, b) => {
      let timeA = parseDateFromDescription(a.descricao);
      let timeB = parseDateFromDescription(b.descricao);

      if (timeA === null && a.item?.agendamento_id) {
        const agDate = agendamentoDateMap.get(a.item.agendamento_id);
        if (agDate) timeA = new Date(agDate).getTime();
      }
      if (timeB === null && b.item?.agendamento_id) {
        const agDate = agendamentoDateMap.get(b.item.agendamento_id);
        if (agDate) timeB = new Date(agDate).getTime();
      }

      const dateA = timeA !== null ? timeA : (a.competencia ? new Date(a.competencia).getTime() : 0);
      const dateB = timeB !== null ? timeB : (b.competencia ? new Date(b.competencia).getTime() : 0);

      return dateA - dateB;
    });
  }, [patientFaturas, faturaItens, professionalMap, agendamentoProfMap, agendamentoProfIdMap, agendamentoStatusMap, agendamentoDateMap, selectedBillingProfs, patientDetailsMap, faturaProfIdsMap]);

  const selectedRows = useMemo(() => {
    return patientDetailedRows.filter((r: any) => selectedRowIds.includes(r.id));
  }, [patientDetailedRows, selectedRowIds]);

  const selectedTotalValue = useMemo(() => {
    return selectedRows.reduce((acc: number, r: any) => acc + (Number(r.valor) || 0), 0);
  }, [selectedRows]);

  const handlePrintAllBilling = () => {
    if (filteredConsolidated.length === 0) {
      toast.error("Nenhuma cobrança encontrada nos filtros selecionados para imprimir.");
      return;
    }

    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Por favor, permita pop-ups para imprimir.");
      return;
    }

    const brl = (val: number) =>
      val.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

    const getRowDateStr = (row: any) => {
      const rawDate = row.item?.agendamento_id ? agendamentoDateMap.get(row.item.agendamento_id) : null;
      if (rawDate) {
        return format(new Date(rawDate), "dd/MM/yyyy HH:mm");
      }
      if (row.competencia) {
        return format(new Date(row.competencia + "T12:00:00"), "MM/yyyy");
      }
      return "—";
    };

    const patientBlocksHtml = filteredConsolidated.map((c: any) => {
      const resps = responsaveisMap.get(c.pacienteId) || [];
      const respNames = resps.map((r: any) => `${r.nome}${r.parentesco ? ` (${r.parentesco})` : ""}`).join(", ");

      const pFats = c.faturas.filter((f: any) => {
        let matchesProf = true;
        if (selectedBillingProfs.length > 0) {
          const profIds = faturaProfIdsMap.get(f.id);
          matchesProf = profIds ? selectedBillingProfs.some((pId) => profIds.has(pId)) : false;
        }
        return matchesProf;
      });

      const rows: any[] = [];
      pFats.forEach((f: any) => {
        const isApoio = isApoioSpec(f.especialidade);
        let items = (faturaItens || []).filter((item: any) => item.fatura_id === f.id);
        if (isApoio) {
          items = items.filter((item: any) => !item.agendamento_id);
        }
        if (items.length === 0) {
          const rowProfId = f.profissional_id;
          if (selectedBillingProfs.length > 0) {
            if (isApoio) {
              const fatProfs = faturaProfIdsMap.get(f.id);
              const matchesApoio = fatProfs ? selectedBillingProfs.some((pId) => fatProfs.has(pId)) : false;
              if (!matchesApoio && (!rowProfId || !selectedBillingProfs.includes(rowProfId))) return;
            } else {
              if (!rowProfId || !selectedBillingProfs.includes(rowProfId)) return;
            }
          }

          let rowDesc = f.observacoes || (f.especialidade ? `${f.especialidade} (Manual)` : "Cobrança Manual");
          if (isApoio) {
            const p = patientDetailsMap.get(f.paciente_id);
            const freq = p?.apoio_frequencia || '2x';
            rowDesc = APOIO_FREQ_LABELS[freq] || "Pacote Apoio";
          }

          let profNome = f.profissional_id ? (professionalMap.get(f.profissional_id) || "—") : "—";
          if (isApoio && profNome === "—") {
            const fatProfs = faturaProfIdsMap.get(f.id);
            if (fatProfs && fatProfs.size > 0) {
              profNome = Array.from(fatProfs)
                .map((pId: string) => professionalMap.get(pId))
                .filter(Boolean)
                .join(", ") || "—";
            } else {
              const p = patientDetailsMap.get(f.paciente_id);
              const pProfs = p?.paciente_profissional || [];
              profNome = pProfs
                .filter((pp: any) => professionalMatchesSpecialty(pp.profissional_id, f.especialidade))
                .map((pp: any) => professionalMap.get(pp.profissional_id))
                .filter(Boolean)
                .join(", ") || "—";
            }
          }

          rows.push({
            id: `fatura-${f.id}`,
            faturaId: f.id,
            paciente_id: f.paciente_id,
            competencia: f.competencia,
            vencimento: getResolvedVencimento(f),
            pago_em: f.pago_em,
            status: f.status,
            metodo: f.metodo,
            valor: isApoio ? getApoioFaturaValor(f) : (Number(f.valor) || 0),
            descricao: rowDesc,
            profissionalNome: profNome,
            especialidade: f.especialidade || null,
            fatura: f,
            isFaturaOnly: true,
          });
        } else {
          items.forEach((item: any) => {
            const itemProfId = item.agendamento_id ? agendamentoProfIdMap.get(item.agendamento_id) : f.profissional_id;
            const isApoioMatch = isApoio && selectedBillingProfs.length > 0 && faturaProfIdsMap.get(f.id);
            const matchedApoioProf = isApoioMatch ? selectedBillingProfs.find((pId) => faturaProfIdsMap.get(f.id)?.has(pId)) : null;

            if (selectedBillingProfs.length > 0) {
              if (isApoio) {
                const matchesApoio = faturaProfIdsMap.get(f.id) ? selectedBillingProfs.some((pId) => faturaProfIdsMap.get(f.id)?.has(pId)) : false;
                if (!matchesApoio && (!itemProfId || !selectedBillingProfs.includes(itemProfId))) return;
              } else {
                if (!itemProfId || !selectedBillingProfs.includes(itemProfId)) return;
              }
            }

            const profName = matchedApoioProf
              ? (professionalMap.get(matchedApoioProf) || "—")
              : (item.agendamento_id ? (agendamentoProfIdMap.get(item.agendamento_id) ? professionalMap.get(agendamentoProfIdMap.get(item.agendamento_id)!) : null) : null);
            let finalProfName = profName || (f.profissional_id ? (professionalMap.get(f.profissional_id) || "—") : "—");
            if (isApoio && finalProfName === "—") {
              const fatProfs = faturaProfIdsMap.get(f.id);
              if (fatProfs && fatProfs.size > 0) {
                finalProfName = Array.from(fatProfs)
                  .map((pId: string) => professionalMap.get(pId))
                  .filter(Boolean)
                  .join(", ") || "—";
              } else {
                const p = patientDetailsMap.get(f.paciente_id);
                const pProfs = p?.paciente_profissional || [];
                finalProfName = pProfs
                  .filter((pp: any) => professionalMatchesSpecialty(pp.profissional_id, f.especialidade))
                  .map((pp: any) => professionalMap.get(pp.profissional_id))
                  .filter(Boolean)
                  .join(", ") || "—";
              }
            }

            let rowDesc = item.descricao || "Sessão";
            if (isApoio) {
              if (item.descricao && item.descricao.startsWith("Pacote Apoio")) {
                rowDesc = item.descricao;
              } else {
                const p = patientDetailsMap.get(f.paciente_id);
                const freq = p?.apoio_frequencia || '2x';
                rowDesc = APOIO_FREQ_LABELS[freq] || "Pacote Apoio";
              }
            }

            let itemVencimento: string | null = null;
            if (item.agendamento_id && agendamentoDateMap.has(item.agendamento_id)) {
              const agDate = agendamentoDateMap.get(item.agendamento_id);
              if (agDate) {
                const dt = new Date(agDate);
                itemVencimento = dt.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
              }
            }
            if (!itemVencimento && item.descricao) {
              const m = item.descricao.match(/(\d{2})\/(\d{2})\/(\d{4})/);
              if (m) {
                itemVencimento = `${m[3]}-${m[2]}-${m[1]}`;
              }
            }

            const isSessaoPatient = !isApoio && !(patientDetailsMap.get(f.paciente_id)?.valor_mensal > 0);
            const finalItemVencimento = isApoio
              ? getResolvedVencimento(f)
              : (isSessaoPatient ? (itemVencimento || getResolvedVencimento(f)) : getResolvedVencimento(f));

            rows.push({
              id: `item-${item.id}`,
              faturaId: f.id,
              paciente_id: f.paciente_id,
              competencia: f.competencia,
              vencimento: finalItemVencimento,
              pago_em: f.pago_em,
              status: f.status,
              metodo: f.metodo,
              valor: isApoio ? getApoioFaturaValor(f) : (Number(item.total || 0)),
              descricao: rowDesc,
              profissionalNome: finalProfName,
              especialidade: f.especialidade || null,
              fatura: f,
              item: item,
              isFaturaOnly: false,
            });
          });
        }
      });

      rows.sort((a, b) => {
        let timeA = parseDateFromDescription(a.descricao);
        let timeB = parseDateFromDescription(b.descricao);

        if (timeA === null && a.item?.agendamento_id) {
          const agDate = agendamentoDateMap.get(a.item.agendamento_id);
          if (agDate) timeA = new Date(agDate).getTime();
        }
        if (timeB === null && b.item?.agendamento_id) {
          const agDate = agendamentoDateMap.get(b.item.agendamento_id);
          if (agDate) timeB = new Date(agDate).getTime();
        }

        const dateA = timeA !== null ? timeA : (a.competencia ? new Date(a.competencia).getTime() : 0);
        const dateB = timeB !== null ? timeB : (b.competencia ? new Date(b.competencia).getTime() : 0);

        return dateA - dateB;
      });

      const profGroups = new Map<string, any[]>();
      rows.forEach((row) => {
        const list = profGroups.get(row.profissionalNome) || [];
        list.push(row);
        profGroups.set(row.profissionalNome, list);
      });

      const profSectionsHtml = Array.from(profGroups.entries()).map(([profName, groupRows]) => {
        const groupTotal = groupRows.reduce((acc, r) => acc + r.valor, 0);
        const groupRowsHtml = groupRows.map((row) => {
          let statusStyle = "color: #e11d48; font-weight: bold;";
          if (row.status === "paga") statusStyle = "color: #059669; font-weight: bold;";
          else if (row.status === "aberta") statusStyle = "color: #d97706; font-weight: bold;";
          
          return `
            <tr>
              <td style="border: 1px solid #cbd5e1; padding: 6px; font-family: monospace;">${getRowDateStr(row)}</td>
              <td style="border: 1px solid #cbd5e1; padding: 6px;">${row.descricao}</td>
              <td style="border: 1px solid #cbd5e1; padding: 6px; text-transform: capitalize; ${statusStyle}">${row.status}</td>
              <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: right; font-weight: bold;">${brl(row.valor)}</td>
            </tr>
          `;
        }).join("");

        return `
          <div style="margin-top: 15px; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; page-break-inside: avoid;">
            <div style="background-color: #f8fafc; border-bottom: 1px solid #e2e8f0; padding: 8px 12px; font-weight: bold; color: #1e293b; display: flex; justify-content: space-between;">
              <span>👤 Profissional: ${profName}</span>
              <span style="color: #4f46e5;">Subtotal: ${brl(groupTotal)}</span>
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 11px;">
              <thead>
                <tr style="background-color: #ffffff; border-bottom: 1px solid #cbd5e1; color: #475569; font-weight: bold;">
                  <th style="padding: 6px; text-align: left; width: 130px;">Data/Período</th>
                  <th style="padding: 6px; text-align: left;">Descrição da Sessão/Fatura</th>
                  <th style="padding: 6px; text-align: left; width: 80px;">Status</th>
                  <th style="padding: 6px; text-align: right; width: 90px;">Valor</th>
                </tr>
              </thead>
              <tbody>
                ${groupRowsHtml}
              </tbody>
            </table>
          </div>
        `;
      }).join("");

      return `
        <div style="margin-bottom: 40px; border-bottom: 2px dashed #cbd5e1; padding-bottom: 25px; page-break-after: auto;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start;">
            <div>
              <h2 style="margin: 0; font-size: 16px; color: #1e293b; font-weight: bold;">${c.nome}</h2>
              ${respNames ? `<div style="font-size: 11px; color: #475569; margin-top: 2px; font-weight: 500;">Responsável: ${respNames}</div>` : ""}
              <div style="font-size: 11px; color: #64748b; margin-top: 4px;">
                Tipo de Faturamento: <span style="font-weight: bold; text-transform: uppercase;">${c.billingType}</span>
              </div>
            </div>
          </div>
          
          ${rows.length === 0 ? `
            <div style="padding: 15px; border: 1px dashed #cbd5e1; border-radius: 6px; text-align: center; font-size: 12px; color: #64748b; margin-top: 15px;">
              Nenhum item ou sessão de cobrança encontrado para os filtros ativos.
            </div>
          ` : profSectionsHtml}
        </div>
      `;
    }).join("");

    const statusLabel = statusFilter === "all" ? "Todos os Status" : statusFilter;
    const profLabel = selectedBillingProfs.length === 0
      ? "Todos os Profissionais"
      : selectedBillingProfs.map((pId) => professionalMap.get(pId) || pId).join(", ");

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Relatório Geral da Central de Cobrança</title>
        <style>
          body { font-family: sans-serif; margin: 30px; color: #1e293b; }
          h1 { font-size: 20px; font-weight: bold; color: #4f46e5; margin: 0; }
          .header-title { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #cbd5e1; padding-bottom: 12px; }
          .filter-summary { background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 15px; margin-top: 15px; margin-bottom: 25px; font-size: 11px; display: grid; grid-template-cols: 1fr 1fr 1fr; gap: 10px; }
          .filter-item span { font-weight: bold; color: #64748b; text-transform: uppercase; font-size: 9px; display: block; }
          .filter-item div { font-size: 11px; font-weight: 600; margin-top: 2px; }
          @media print {
            body { margin: 15px; }
            button { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header-title">
          <div>
            <h1>Relatório Geral da Central de Cobrança</h1>
            <div style="font-size: 11px; color: #64748b; margin-top: 3px;">Espaço Multi — Gestão Financeira Consolidada</div>
          </div>
          <button onclick="window.print()" style="padding: 8px 16px; background: #4f46e5; color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: bold;">Imprimir Relatório / Salvar como PDF</button>
        </div>
        
        <div class="filter-summary">
          <div class="filter-item"><span>Período Selecionado</span><div>${inicio.split('-').reverse().join('/')} a ${fim.split('-').reverse().join('/')}</div></div>
          <div class="filter-item"><span>Filtro de Status</span><div>${statusLabel}</div></div>
          <div class="filter-item"><span>Filtro de Profissional</span><div>${profLabel}</div></div>
        </div>

        ${patientBlocksHtml}
      </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  const handleExportPatientFaturasPdf = (pacienteId: string, pacienteNome: string) => {
    if (!pacienteId) return;

    const rowsToExport = selectedRowIds.length > 0
      ? patientDetailedRows.filter((r: any) => selectedRowIds.includes(r.id))
      : patientDetailedRows;

    if (rowsToExport.length === 0) {
      toast.error("Nenhuma fatura encontrada para exportar.");
      return;
    }

    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Por favor, permita pop-ups para exportar o PDF.");
      return;
    }

    const resps = responsaveisMap.get(pacienteId) || [];
    const respNames = resps
      .map((r: any) => `${r.nome}${r.parentesco ? ` (${r.parentesco})` : ""}${r.whatsapp || r.telefone ? ` - Tel: ${r.whatsapp || r.telefone}` : ""}`)
      .join("<br/>");

    const totalPendente = rowsToExport
      .filter((r: any) => r.status === "aberta" || r.status === "vencida")
      .reduce((acc: number, r: any) => acc + (Number(r.valor) || 0), 0);
    const totalPago = rowsToExport
      .filter((r: any) => r.status === "paga")
      .reduce((acc: number, r: any) => acc + (Number(r.valor) || 0), 0);
    const totalGeral = rowsToExport
      .reduce((acc: number, r: any) => acc + (Number(r.valor) || 0), 0);

    const rowsHtml = rowsToExport.map((row: any) => {
      let statusBg = "#f1f5f9";
      let statusColor = "#475569";
      let statusText = row.status;

      if (row.status === "paga") {
        statusBg = "#dcfce7";
        statusColor = "#15803d";
        statusText = "Pago";
      } else if (row.status === "aberta") {
        statusBg = "#e0f2fe";
        statusColor = "#0369a1";
        statusText = "Em Aberto";
      } else if (row.status === "vencida") {
        statusBg = "#ffe4e6";
        statusColor = "#be123c";
        statusText = "Vencida";
      } else if (row.status === "cancelada") {
        statusBg = "#f3f4f6";
        statusColor = "#6b7280";
        statusText = "Cancelada";
      }

      const dateStr = row.competencia
        ? format(new Date(row.competencia + "T12:00:00"), "MM/yyyy")
        : "—";

      const vencStr = row.vencimento
        ? format(new Date(row.vencimento + "T12:00:00"), "dd/MM/yyyy")
        : "—";

      const pagtoStr = row.status === "paga" && row.pago_em
        ? `${format(new Date(row.pago_em), "dd/MM/yyyy")}${row.metodo ? ` (${String(row.metodo).toUpperCase()})` : ""}`
        : "—";

      return `
        <tr style="border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 8px 10px; font-size: 11px;">${dateStr}</td>
          <td style="padding: 8px 10px; font-size: 11px; font-weight: 500;">${row.descricao || "—"}</td>
          <td style="padding: 8px 10px; font-size: 11px;">${row.profissionalNome || "—"}</td>
          <td style="padding: 8px 10px; font-size: 11px;">${vencStr}</td>
          <td style="padding: 8px 10px; font-size: 11px; font-weight: bold; text-align: right;">${brl(Number(row.valor) || 0)}</td>
          <td style="padding: 8px 10px; font-size: 11px; text-align: center;">
            <span style="background-color: ${statusBg}; color: ${statusColor}; padding: 3px 8px; border-radius: 4px; font-weight: bold; font-size: 10px; display: inline-block;">
              ${statusText}
            </span>
          </td>
          <td style="padding: 8px 10px; font-size: 11px; text-align: center;">${pagtoStr}</td>
        </tr>
      `;
    }).join("");

    const nowStr = format(new Date(), "dd/MM/yyyy 'às' HH:mm");

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Extrato de Faturas - ${pacienteNome}</title>
        <style>
          body { font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 30px; color: #1e293b; background-color: #ffffff; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0284c7; padding-bottom: 15px; margin-bottom: 20px; }
          .clinic-name { font-size: 22px; font-weight: 800; color: #0284c7; margin: 0; letter-spacing: -0.5px; }
          .doc-subtitle { font-size: 12px; color: #64748b; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 600; }
          .info-card { background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 15px; margin-bottom: 20px; display: grid; grid-template-cols: 1fr 1fr; gap: 15px; }
          .info-item label { font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; display: block; margin-bottom: 3px; }
          .info-item div { font-size: 13px; font-weight: 600; color: #0f172a; }
          .summary-grid { display: grid; grid-template-cols: 1fr 1fr 1fr; gap: 12px; margin-bottom: 25px; }
          .summary-box { border-radius: 8px; padding: 12px 16px; border: 1px solid #e2e8f0; }
          .summary-box.pendente { background-color: #fef2f2; border-color: #fecaca; }
          .summary-box.pago { background-color: #f0fdf4; border-color: #bbf7d0; }
          .summary-box.total { background-color: #f8fafc; border-color: #cbd5e1; }
          .summary-box label { font-size: 10px; font-weight: 700; text-transform: uppercase; display: block; margin-bottom: 4px; }
          .summary-box.pendente label { color: #991b1b; }
          .summary-box.pago label { color: #166534; }
          .summary-box.total label { color: #334155; }
          .summary-box .val { font-size: 18px; font-weight: 800; }
          .summary-box.pendente .val { color: #dc2626; }
          .summary-box.pago .val { color: #16a34a; }
          .summary-box.total .val { color: #0f172a; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 30px; font-size: 11px; }
          th { background-color: #f1f5f9; color: #334155; font-weight: 700; padding: 10px; text-align: left; border-bottom: 2px solid #cbd5e1; text-transform: uppercase; font-size: 10px; }
          .footer-note { font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 15px; margin-top: 30px; text-align: center; }
          .print-btn { padding: 10px 20px; background-color: #0284c7; color: #ffffff; font-weight: 700; border: none; border-radius: 6px; cursor: pointer; font-size: 13px; shadow: 0 1px 2px rgba(0,0,0,0.1); }
          .print-btn:hover { background-color: #0369a1; }
          @media print {
            body { margin: 15px; }
            .no-print { display: none !important; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="clinic-name">Espaço Multi</h1>
            <div class="doc-subtitle">Extrato Financeiro de Cobranças do Paciente</div>
          </div>
          <div class="no-print" style="text-align: right;">
            <button class="print-btn" onclick="window.print()">
              🖨️ Imprimir / Salvar em PDF
            </button>
          </div>
        </div>

        <div class="info-card">
          <div class="info-item">
            <label>Paciente</label>
            <div>${pacienteNome}</div>
          </div>
          <div class="info-item">
            <label>Responsável(eis)</label>
            <div>${respNames || "Nenhum responsável cadastrado"}</div>
          </div>
          <div class="info-item">
            <label>Período de Referência</label>
            <div>${inicio.split('-').reverse().join('/')} a ${fim.split('-').reverse().join('/')}</div>
          </div>
          <div class="info-item">
            <label>Data de Emissão</label>
            <div>${nowStr}</div>
          </div>
        </div>

        <div class="summary-grid">
          <div class="summary-box pendente">
            <label>Total Pendente</label>
            <div class="val">${brl(totalPendente)}</div>
          </div>
          <div class="summary-box pago">
            <label>Total Pago</label>
            <div class="val">${brl(totalPago)}</div>
          </div>
          <div class="summary-box total">
            <label>Total Geral</label>
            <div class="val">${brl(totalGeral)}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 80px;">Competência</th>
              <th>Sessão / Descrição</th>
              <th>Profissional</th>
              <th style="width: 80px;">Vencimento</th>
              <th style="width: 90px; text-align: right;">Valor</th>
              <th style="width: 90px; text-align: center;">Status</th>
              <th style="width: 120px; text-align: center;">Pagamento</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div class="footer-note">
          Este documento é um extrato demonstrativo das cobranças vinculadas ao paciente <strong>${pacienteNome}</strong>, gerado para acompanhamento do responsável.
          <br/>
          <strong>Espaço Multi</strong> — Todos os direitos reservados.
        </div>
      </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  // WhatsApp Billing Dialog State & Helper
  const [whatsAppModal, setWhatsAppModal] = useState<{
    open: boolean;
    patientId: string;
    patientName: string;
    totalPendente: number;
  }>({
    open: false,
    patientId: "",
    patientName: "",
    totalPendente: 0,
  });

  const getPatientSummaryText = (pacienteId: string) => {
    if (!pacienteId) return "";
    const periodFats = (faturas || []).filter(
      (f) => f.paciente_id === pacienteId && (f.status === "aberta" || f.status === "vencida")
    );

    const summaryLines: string[] = [];
    const groupedSessions: Record<string, { count: number; spec: string; profName: string }> = {};
    const groupedPackages: Record<string, { desc: string; profName: string }> = {};

    periodFats.forEach((f) => {
      const isApoio = isApoioSpec(f.especialidade);
      let items = (faturaItens || []).filter((item: any) => item.fatura_id === f.id);
      if (isApoio) {
        items = items.filter((item: any) => !item.agendamento_id);
      }

      if (items.length === 0) {
        let profNome = f.profissional_id ? (professionalMap.get(f.profissional_id) || "—") : "—";
        if (isApoio && profNome === "—") {
          const fatProfs = faturaProfIdsMap.get(f.id);
          if (fatProfs && fatProfs.size > 0) {
            profNome = Array.from(fatProfs)
              .map((pId: string) => professionalMap.get(pId))
              .filter(Boolean)
              .join(", ") || "—";
          } else {
            const p = patientDetailsMap.get(f.paciente_id);
            const pProfs = p?.paciente_profissional || [];
            profNome = pProfs
              .filter((pp: any) => professionalMatchesSpecialty(pp.profissional_id, f.especialidade))
              .map((pp: any) => professionalMap.get(pp.profissional_id))
              .filter(Boolean)
              .join(", ") || "—";
          }
        }

        if (isApoio) {
          const p = patientDetailsMap.get(f.paciente_id);
          const freq = p?.apoio_frequencia || '2x';
          const desc = APOIO_FREQ_LABELS[freq] || "Pacote Apoio";
          const key = `${desc}-${profNome}`;
          groupedPackages[key] = { desc, profName: profNome };
        } else {
          const spec = f.especialidade || "Cobrança Manual";
          const key = `${spec}-${profNome}`;
          if (!groupedSessions[key]) {
            groupedSessions[key] = { count: 0, spec, profName: profNome };
          }
          groupedSessions[key].count += 1;
        }
      } else {
        items.forEach((item: any) => {
          const profId = item.agendamento_id ? agendamentoProfIdMap.get(item.agendamento_id) : f.profissional_id;
          const profName = profId ? (professionalMap.get(profId) || "—") : "—";
          
          if (isApoio) {
            const desc = item.descricao || "Pacote Apoio";
            const key = `${desc}-${profName}`;
            groupedPackages[key] = { desc, profName };
          } else {
            const spec = item.descricao ? item.descricao.split(" - ")[0].trim() : (f.especialidade || "Sessão");
            const key = `${spec}-${profName}`;
            if (!groupedSessions[key]) {
              groupedSessions[key] = { count: 0, spec, profName };
            }
            groupedSessions[key].count += 1;
          }
        });
      }
    });

    Object.values(groupedPackages).forEach((p) => {
      summaryLines.push(`• ${p.desc} (${p.profName})`);
    });

    Object.values(groupedSessions).forEach((s) => {
      summaryLines.push(`• ${s.count} sessão(ões) de ${s.spec} com ${s.profName}`);
    });

    return summaryLines.length > 0 ? "\n\nResumo:\n" + summaryLines.join("\n") : "";
  };

  const handleWhatsAppClick = (pacienteId: string, totalPendente: number, patientName: string) => {
    const resps = responsaveisMap.get(pacienteId) || [];
    const hasPhone = resps.some((r) => r.whatsapp || r.telefone);
    if (!hasPhone && resps.length > 0) {
      toast.error("Responsável sem telefone ou WhatsApp cadastrado.");
      return;
    }
    if (resps.length === 0) {
      toast.error("Nenhum responsável cadastrado para este paciente.");
      return;
    }

    setWhatsAppModal({
      open: true,
      patientId: pacienteId,
      patientName,
      totalPendente,
    });
  };

  // Billing Modals
  const [payDialog, setPayDialog] = useState<{ open: boolean; fatura: any }>({
    open: false,
    fatura: null,
  });
  const [editDialog, setEditDialog] = useState<{ open: boolean; fatura: any }>({
    open: false,
    fatura: null,
  });
  const [createDialog, setCreateDialog] = useState(false);

  // Form states
  const [payForm, setPayForm] = useState({
    pago_em: format(new Date(), "yyyy-MM-dd"),
    metodo: "pix",
    observacoes: "",
  });

  // Batch / Partial Payment Dialog
  const [batchPayDialog, setBatchPayDialog] = useState<{
    open: boolean;
    pacienteId: string;
    patientName: string;
    totalPendente: number;
    faturasCount: number;
    faturas: any[];
  }>({
    open: false,
    pacienteId: "",
    patientName: "",
    totalPendente: 0,
    faturasCount: 0,
    faturas: [],
  });

  const [batchPayForm, setBatchPayForm] = useState({
    valorPago: "",
    pago_em: format(new Date(), "yyyy-MM-dd"),
    metodo: "pix",
    observacoes: "",
  });

  const batchSimulation = useMemo(() => {
    if (!batchPayDialog.open || !batchPayDialog.pacienteId) {
      return null;
    }
    const valPaid = parseFloat(batchPayForm.valorPago.replace(",", ".")) || 0;
    const totalPendente = batchPayDialog.totalPendente;
    const saldoRestante = Math.max(0, Math.round((totalPendente - valPaid) * 100) / 100);

    const sortedFats = [...(batchPayDialog.faturas || [])].sort((a: any, b: any) => {
      const compA = a.competencia ? new Date(a.competencia).getTime() : 0;
      const compB = b.competencia ? new Date(b.competencia).getTime() : 0;
      if (compA !== compB) return compA - compB;

      const vencA = a.vencimento ? new Date(a.vencimento).getTime() : compA;
      const vencB = b.vencimento ? new Date(b.vencimento).getTime() : compB;
      if (vencA !== vencB) return vencA - vencB;

      return 0;
    });

    let budget = Math.round(valPaid * 100) / 100;
    let fullyPaidCount = 0;
    let partialFat: { originalVal: number; paidVal: number; remainingVal: number; fatura: any } | null = null;
    let openCount = 0;

    for (const fat of sortedFats) {
      const fatVal = getFaturaEffectiveValue(fat);
      if (budget <= 0.009) {
        openCount++;
      } else if (budget >= fatVal - 0.009) {
        fullyPaidCount++;
        budget = Math.round((budget - fatVal) * 100) / 100;
      } else {
        const paid = budget;
        const rem = Math.round((fatVal - paid) * 100) / 100;
        partialFat = {
          originalVal: fatVal,
          paidVal: paid,
          remainingVal: rem,
          fatura: fat,
        };
        budget = 0;
      }
    }

    return {
      valPaid,
      totalPendente,
      saldoRestante,
      fullyPaidCount,
      partialFat,
      openCount,
      isFullPayment: valPaid >= totalPendente - 0.009 && totalPendente > 0,
    };
  }, [batchPayDialog, batchPayForm.valorPago, faturaItens, patientDetailsMap]);


  const [faturaForm, setFaturaForm] = useState(() => {
    const initComp = format(startOfMonth(new Date()), "yyyy-MM-dd");
    return {
      paciente_id: "",
      competencia: initComp,
      vencimento: getDefaultVencimento(initComp) || "",
      valor: "",
      status: "aberta",
      pago_em: "",
      observacoes: "",
      profissional_id: "",
      especialidade: "",
    };
  });

  const availableSpecialties = useMemo(() => {
    if (!faturaForm.profissional_id) return [];
    const prof = (profissionais || []).find((p: any) => p.id === faturaForm.profissional_id);
    if (!prof?.especialidade) return [];
    return prof.especialidade
      .split(",")
      .map((s: string) => s.trim())
      .filter(Boolean);
  }, [faturaForm.profissional_id, profissionais]);

  const [invoiceDetailsDialog, setInvoiceDetailsDialog] = useState<{ open: boolean; fatura: any }>({
    open: false,
    fatura: null,
  });

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingItemDesc, setEditingItemDesc] = useState("");
  const [editingItemVal, setEditingItemVal] = useState("");
  const [editingItemStatus, setEditingItemStatus] = useState<string>("");

  const [newItemDesc, setNewItemDesc] = useState("");
  const [newItemVal, setNewItemVal] = useState("");

  // Helper to get pricing based on professional configuration and patient-specific discounts
  const getFaturaPrice = (pacienteId: string, profissionalId: string, especialidade: string, isAnamnese = false) => {
    if (!pacienteId) return 0;

    if (isApoioSpec(especialidade)) {
      const p = patientDetailsMap.get(pacienteId);
      if (p) {
        if (isLorenzoBragaPatient(p.nome)) {
          return 600.00;
        }
        const freq = p.apoio_frequencia || '2x';
        const customVal = p.apoio_valor_personalizado;
        if (customVal !== null && customVal !== undefined && String(customVal) !== "") {
          return Number(customVal);
        }
        return APOIO_RATES_MAP[freq] ?? 240.00;
      }
      return 240.00;
    }

    if (!profissionalId) return 0;
    const prof = (profissionais || []).find((p: any) => p.id === profissionalId);
    if (!prof) return 0;

    const config = prof.valores_config || { especialidades: [], descontos: [] };
    const valorDefault = Number(prof.valor_sessao || 0);

    // 1. Check custom patient discount
    if (Array.isArray(config.descontos) && config.descontos.length > 0) {
      const d = config.descontos.find(
        (item: any) =>
          item.paciente_id === pacienteId &&
          String(item.especialidade || "").toLowerCase() === String(especialidade || "").toLowerCase(),
      );
      if (d) {
        return isAnamnese ? Number(d.valor_avaliacao || 0) : Number(d.valor_sessao || 0);
      }
    }

    // 2. Check standard specialty rates
    if (Array.isArray(config.especialidades) && config.especialidades.length > 0) {
      const e = config.especialidades.find(
        (item: any) => String(item.nome || "").toLowerCase() === String(especialidade || "").toLowerCase(),
      );
      if (e) {
        if (isAnamnese) {
          return Number(e.valor_avaliacao || 0);
        } else {
          if (String(especialidade).toLowerCase() === "ap") return 0;
          return Number(e.valor_sessao ?? valorDefault ?? 0);
        }
      }
    }

    // 3. Default professional rate
    if (isAnamnese) {
      return 0;
    } else {
      return valorDefault;
    }
  };

  const updateFaturaFormPrice = (pacienteId: string, profissionalId: string, especialidade: string) => {
    const price = getFaturaPrice(pacienteId, profissionalId, especialidade);
    setFaturaForm((prev) => ({ ...prev, valor: price > 0 ? String(price) : "" }));
  };

  const detectedApoioConfig = useMemo(() => {
    if (!faturaForm.paciente_id || !isApoioSpec(faturaForm.especialidade)) return null;
    const p = patientDetailsMap.get(faturaForm.paciente_id);
    if (!p) return null;
    const freq = p.apoio_frequencia || '2x';
    const customVal = p.apoio_valor_personalizado;
    const freqLabel = (APOIO_FREQ_LABELS[freq] || "2x por semana").replace("Pacote Apoio - ", "");
    return {
      freq,
      freqLabel,
      customVal: customVal !== null && customVal !== undefined && String(customVal) !== "" ? Number(customVal) : null,
      price: getFaturaPrice(faturaForm.paciente_id, faturaForm.profissional_id, "Apoio")
    };
  }, [faturaForm.paciente_id, faturaForm.especialidade, patientDetailsMap, faturaForm.profissional_id]);

  const detectedDiscount = useMemo(() => {
    if (isApoioSpec(faturaForm.especialidade)) return null;
    if (!faturaForm.paciente_id || !faturaForm.profissional_id || !faturaForm.especialidade) return null;
    const prof = (profissionais || []).find((p: any) => p.id === faturaForm.profissional_id);
    if (!prof) return null;
    const config = prof.valores_config || { descontos: [] };
    if (!Array.isArray(config.descontos)) return null;

    return config.descontos.find(
      (d: any) =>
        d.paciente_id === faturaForm.paciente_id &&
        String(d.especialidade || "").toLowerCase() === String(faturaForm.especialidade || "").toLowerCase(),
    );
  }, [faturaForm.paciente_id, faturaForm.profissional_id, faturaForm.especialidade, profissionais]);

  const detectedSpecialtyRate = useMemo(() => {
    if (isApoioSpec(faturaForm.especialidade)) return null;
    if (detectedDiscount) return null;
    if (!faturaForm.profissional_id || !faturaForm.especialidade) return null;
    const prof = (profissionais || []).find((p: any) => p.id === faturaForm.profissional_id);
    if (!prof) return null;
    const config = prof.valores_config || { especialidades: [] };
    if (!Array.isArray(config.especialidades)) return null;

    return config.especialidades.find(
      (e: any) => String(e.nome || "").toLowerCase() === String(faturaForm.especialidade || "").toLowerCase(),
    );
  }, [detectedDiscount, faturaForm.profissional_id, faturaForm.especialidade, profissionais]);

  // Detailed Fatura form states for inline editing the parent invoice inside details dialog
  const [detailsFaturaForm, setDetailsFaturaForm] = useState({
    competencia: "",
    vencimento: "",
    status: "aberta",
    pago_em: "",
    metodo: "pix",
    observacoes: "",
    profissional_id: "",
    especialidade: "",
  });

  const detailsAvailableSpecialties = useMemo(() => {
    if (!detailsFaturaForm.profissional_id) return [];
    const prof = (profissionais || []).find((p: any) => p.id === detailsFaturaForm.profissional_id);
    if (!prof?.especialidade) return [];
    return prof.especialidade
      .split(",")
      .map((s: string) => s.trim())
      .filter(Boolean);
  }, [detailsFaturaForm.profissional_id, profissionais]);

  const activeDetailedFatura = useMemo(() => {
    if (!invoiceDetailsDialog.fatura?.id) return null;
    return (faturas || []).find((f) => f.id === invoiceDetailsDialog.fatura.id) || invoiceDetailsDialog.fatura;
  }, [faturas, invoiceDetailsDialog.fatura]);

  const detectedDetailsApoioConfig = useMemo(() => {
    if (!activeDetailedFatura?.paciente_id || !isApoioSpec(activeDetailedFatura?.especialidade)) return null;
    const p = patientDetailsMap.get(activeDetailedFatura.paciente_id);
    if (!p) return null;
    const freq = p.apoio_frequencia || 'avulso';
    const customVal = p.apoio_valor_personalizado;
    const freqLabels: Record<string, string> = {
      avulso: "Sessão Avulsa",
      "1x": "1x por semana",
      "2x": "2x por semana",
      "3x": "3x por semana",
      semana_toda: "Semana Toda",
    };
    return {
      freq,
      freqLabel: freqLabels[freq] || freq,
      customVal: customVal !== null && customVal !== undefined && String(customVal) !== "" ? Number(customVal) : null,
      price: getFaturaPrice(activeDetailedFatura.paciente_id, activeDetailedFatura.profissional_id, "Apoio")
    };
  }, [activeDetailedFatura, patientDetailsMap]);

  const detectedDetailsDiscount = useMemo(() => {
    if (isApoioSpec(activeDetailedFatura?.especialidade)) return null;
    if (!activeDetailedFatura?.paciente_id || !activeDetailedFatura?.profissional_id || !activeDetailedFatura?.especialidade) return null;
    const prof = (profissionais || []).find((p: any) => p.id === activeDetailedFatura.profissional_id);
    if (!prof) return null;
    const config = prof.valores_config || { descontos: [] };
    if (!Array.isArray(config.descontos)) return null;

    return config.descontos.find(
      (d: any) =>
        d.paciente_id === activeDetailedFatura.paciente_id &&
        String(d.especialidade || "").toLowerCase() === String(activeDetailedFatura.especialidade || "").toLowerCase(),
    );
  }, [activeDetailedFatura, profissionais]);

  const detectedDetailsSpecialtyRate = useMemo(() => {
    if (isApoioSpec(activeDetailedFatura?.especialidade)) return null;
    if (detectedDetailsDiscount) return null;
    if (!activeDetailedFatura?.profissional_id || !activeDetailedFatura?.especialidade) return null;
    const prof = (profissionais || []).find((p: any) => p.id === activeDetailedFatura.profissional_id);
    if (!prof) return null;
    const config = prof.valores_config || { especialidades: [] };
    if (!Array.isArray(config.especialidades)) return null;

    return config.especialidades.find(
      (e: any) => String(e.nome || "").toLowerCase() === String(activeDetailedFatura.especialidade || "").toLowerCase(),
    );
  }, [detectedDetailsDiscount, activeDetailedFatura, profissionais]);

  const handleOpenInvoiceDetails = (fatura: any) => {
    setInvoiceDetailsDialog({ open: true, fatura });
    
    let profId = fatura.profissional_id || "";
    if (isApoioSpec(fatura.especialidade) && !profId) {
      const p = patientDetailsMap.get(fatura.paciente_id);
      const matchedProf = p?.paciente_profissional?.find((pp: any) =>
        professionalMatchesSpecialty(pp.profissional_id, fatura.especialidade)
      );
      if (matchedProf) {
        profId = matchedProf.profissional_id;
      }
    }

    setDetailsFaturaForm({
      competencia: fatura.competencia || "",
      vencimento: fatura.vencimento || getResolvedVencimento(fatura) || "",
      status: fatura.status || "aberta",
      pago_em: fatura.pago_em ? format(new Date(fatura.pago_em), "yyyy-MM-dd") : "",
      metodo: fatura.metodo || "pix",
      observacoes: fatura.observacoes || "",
      profissional_id: profId,
      especialidade: fatura.especialidade || "",
    });
    setEditingItemId(null);
    setNewItemDesc("");
    const price = getFaturaPrice(fatura.paciente_id, profId, fatura.especialidade);
    setNewItemVal(price > 0 ? String(price) : "");
  };

  const handleOpenConfirmPayment = (fatura: any) => {
    setPayForm({
      pago_em: format(new Date(), "yyyy-MM-dd"),
      metodo: fatura.metodo || "pix",
      observacoes: fatura.observacoes || "",
    });
    setPayDialog({ open: true, fatura });
  };

  const handleOpenEdit = (fatura: any, defaultValor?: number | string) => {
    let valToUse = fatura?.valor;
    if (isApoioSpec(fatura?.especialidade)) {
      valToUse = getApoioFaturaValor(fatura);
    } else if (defaultValor !== undefined && defaultValor !== null && Number(defaultValor) > 0) {
      valToUse = defaultValor;
    } else if (!valToUse || Number(valToUse) === 0) {
      const items = (faturaItens || []).filter((item: any) => item.fatura_id === fatura?.id);
      const itemsTotal = items.reduce((acc: number, item: any) => acc + (Number(item.total) || 0), 0);
      if (itemsTotal > 0) {
        valToUse = itemsTotal;
      } else {
        const price = getFaturaPrice(fatura?.paciente_id, fatura?.profissional_id, fatura?.especialidade);
        if (price > 0) {
          valToUse = price;
        }
      }
    }

    setFaturaForm({
      paciente_id: fatura?.paciente_id || "",
      competencia: fatura?.competencia || "",
      vencimento: fatura?.vencimento || getResolvedVencimento(fatura) || "",
      valor: String(valToUse ?? 0),
      status: fatura?.status || "aberta",
      pago_em: fatura?.pago_em ? format(new Date(fatura.pago_em), "yyyy-MM-dd") : "",
      observacoes: fatura?.observacoes || "",
      profissional_id: fatura?.profissional_id || "",
      especialidade: fatura?.especialidade || "",
    });
    setEditDialog({ open: true, fatura });
  };

  const getDaysDelayed = (fatura: any, overrideVencimento?: string | null) => {
    const resolvedVenc = overrideVencimento || getResolvedVencimento(fatura);
    if (!fatura) return 0;
    if (fatura.status === "paga") {
      if (fatura.pago_em && resolvedVenc) {
        const payDate = startOfDay(new Date(fatura.pago_em));
        const dueDate = startOfDay(new Date(resolvedVenc + "T12:00:00"));
        const diff = differenceInDays(payDate, dueDate);
        return diff > 0 ? diff : 0;
      }
      return 0;
    }
    if (fatura.status === "cancelada") return 0;
    if (resolvedVenc) {
      const today = startOfDay(new Date());
      const dueDate = startOfDay(new Date(resolvedVenc + "T12:00:00"));
      const diff = differenceInDays(today, dueDate);
      return diff > 0 ? diff : 0;
    }
    return 0;
  };

  const filteredFaturas = useMemo(() => {
    return (faturas || [])
      .filter((f) => {
        const patientName = patientMap.get(f.paciente_id) || "";
        const matchesSearch = normalizeString(patientName).includes(normalizeString(searchPatient));
        const matchesStatus = statusFilter === "all" || f.status === statusFilter;

        let matchesProf = true;
        if (selectedBillingProfs.length > 0) {
          const profIds = faturaProfIdsMap.get(f.id);
          matchesProf = profIds ? selectedBillingProfs.some((pId) => profIds.has(pId)) : false;
        }

        return matchesSearch && matchesStatus && matchesProf;
      })
      .sort((a, b) => new Date(a.competencia).getTime() - new Date(b.competencia).getTime());
  }, [faturas, searchPatient, statusFilter, selectedBillingProfs, faturaProfIdsMap, patientMap]);
  const mensalPatients = useMemo(() => {
    return filteredConsolidated.filter((c) => c.billingType === "mensal");
  }, [filteredConsolidated]);

  const sessaoPatients = useMemo(() => {
    return filteredConsolidated.filter((c) => c.billingType === "sessao");
  }, [filteredConsolidated]);

  const renderPatientTable = (list: typeof filteredConsolidated, emptyMessage: string) => {
    if (list.length === 0) {
      return (
        <div className="p-8 text-center text-xs text-muted-foreground border border-dashed rounded-lg bg-card/30">
          {emptyMessage}
        </div>
      );
    }
    return (
      <Table containerClassName="overflow-y-auto max-h-[65vh] rounded-lg border border-border bg-card relative overflow-x-auto xl:overflow-x-hidden" className="w-full text-xs">
        <TableHeader className="bg-slate-100 dark:bg-slate-800 font-semibold text-foreground sticky top-0 z-10 shadow-xs">
            <TableRow className="text-xs">
              <TableHead className="py-2 px-2 sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap text-left w-[18%]">Paciente</TableHead>
              <TableHead className="py-2 px-1.5 sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap text-left w-[13%]">Profissionais</TableHead>
              <TableHead className="py-2 px-1.5 sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap text-left w-[16%]">Responsável</TableHead>
              <TableHead className="py-2 px-1 text-center sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap w-[6%]">Fats. Pend.</TableHead>
              <TableHead className="py-2 px-1.5 sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap w-[9%]">Soma Pend.</TableHead>
              <TableHead className="py-2 px-1.5 sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap w-[9%]">Soma Paga</TableHead>
              <TableHead className="py-2 px-1.5 sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap w-[9%]">Soma Geral</TableHead>
              <TableHead className="py-2 px-1.5 text-center sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap w-[6%]">Situação</TableHead>
              <TableHead className="py-2 px-2 w-[14%] text-right sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.map((c) => {
              const resps = responsaveisMap.get(c.pacienteId) || [];
              const primaryResp =
                resps.find((r) => r.whatsapp) ||
                resps.find((r) => r.telefone) ||
                resps[0];

              return (
                <TableRow key={c.key} className="hover:bg-muted/30 text-xs">
                  <TableCell className="font-semibold text-foreground py-2 px-2 max-w-[150px] break-words">
                    <div className="flex flex-col gap-1">
                      <div className="text-xs whitespace-normal leading-snug break-words text-foreground font-semibold" title={c.nome}>{c.nome}</div>
                      {editingCobrarDiaPatientId === c.pacienteId ? (
                        <div className="flex items-center gap-1 mt-1 bg-muted/50 p-1 rounded border border-border/60 w-max" onClick={(e) => e.stopPropagation()}>
                          <span className="text-[9px] text-muted-foreground uppercase font-bold">Dia:</span>
                          <Input
                            type="number"
                            min="1"
                            max="31"
                            value={cobrarDiaValue}
                            onChange={(e) => setCobrarDiaValue(e.target.value)}
                            className="h-6 w-[45px] text-[11px] px-1 py-0 text-center"
                            placeholder="Dia"
                          />
                          <Button
                            size="sm"
                            className="h-5 px-1 text-[9px] font-semibold cursor-pointer"
                            onClick={() => handleSaveCobrarDia(c.pacienteId)}
                            disabled={updatePatientCobrarDiaMutation.isPending}
                          >
                            OK
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-5 px-1 text-[9px] text-muted-foreground cursor-pointer"
                            onClick={() => setEditingCobrarDiaPatientId(null)}
                          >
                            X
                          </Button>
                        </div>
                      ) : (
                        (() => {
                          const p = patientDetailsMap.get(c.pacienteId);
                          if (p?.cobrar_dia) {
                            return (
                              <div className="text-[10px] text-sky-700 dark:text-sky-400 font-semibold bg-sky-50 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-800/30 rounded px-1.5 py-0.2 w-max">
                                Cobrar Dia: {p.cobrar_dia}
                              </div>
                            );
                          }
                          return null;
                        })()
                      )}
                      {(() => {
                        const p = patientDetailsMap.get(c.pacienteId);
                        const hasApoio = p?.cids_secundarios?.some((s: string) => s.toLowerCase() === "apoio" || s.toUpperCase() === "AP");
                        if (hasApoio) {
                          const freq = p?.apoio_frequencia || '2x';
                          const customVal = p?.apoio_valor_personalizado;
                          const isLorenzo = isLorenzoBragaPatient(p?.nome);
                          const rate = isLorenzo ? 600.00 : ((customVal !== null && customVal !== undefined && String(customVal) !== "")
                            ? Number(customVal)
                            : (APOIO_RATES_MAP[freq] || 240));
                          let label = "";
                          if (isLorenzo) {
                            label = `Apoio: Semana Inteira (${brl(rate)}/mês)`;
                          } else if (freq === 'avulso' && (!customVal || Number(customVal) <= 60)) {
                            label = `Apoio: Avulso (${brl(rate)}/sessão)`;
                          } else {
                            const rawFreqName = (APOIO_FREQ_LABELS[freq] || "2x por semana")
                              .replace("Pacote Apoio - ", "")
                              .replace(/\s*\(R\$.*?\)/, "");
                            label = `Apoio: ${rawFreqName} (${brl(rate)}/mês)`;
                          }
                          return (
                            <div className="space-y-1 mt-0.5">
                              <span className="text-[10px] text-muted-foreground font-normal block bg-primary/5 border border-primary/10 rounded px-1.5 py-0.5 w-max">
                                {label}
                              </span>
                            </div>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  </TableCell>
                  <TableCell className="py-2 px-1.5">
                    <div className="flex flex-wrap gap-1 max-w-[120px]">
                      {getPatientProfessionals(c.pacienteId).length > 0 ? (
                        getPatientProfessionals(c.pacienteId).map((name) => (
                          <Badge
                            key={name}
                            variant="secondary"
                            className="text-[9px] px-1 py-0.2 font-medium whitespace-nowrap"
                          >
                            {name}
                          </Badge>
                        ))
                      ) : (
                        <span className="text-[11px] text-muted-foreground italic">—</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="py-2 px-1.5 max-w-[140px] break-words">
                    {primaryResp ? (
                      <div className="flex items-start gap-1 justify-between">
                        <div className="flex-1 min-w-0">
                          <span className="font-semibold text-foreground block text-xs leading-snug whitespace-normal break-words" title={primaryResp.nome}>
                            {primaryResp.nome}
                          </span>
                          {primaryResp.parentesco && (
                            <span className="text-muted-foreground text-[10px] block leading-tight mt-0.5 whitespace-normal break-words" title={primaryResp.parentesco}>
                              {primaryResp.parentesco}
                            </span>
                          )}
                        </div>
                        {(primaryResp.whatsapp || primaryResp.telefone) && (
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-5.5 w-5.5 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 border-emerald-500/20 hover:border-emerald-500/40 shrink-0 mt-0.5"
                            onClick={() =>
                              handleWhatsAppClick(c.pacienteId, c.totalPendente, c.nome)
                            }
                            title={`Cobrança via WhatsApp: ${primaryResp.whatsapp || primaryResp.telefone} (Editar, copiar ou enviar)`}
                          >
                            <MessageCircle className="h-3 w-3 fill-emerald-600/10" />
                          </Button>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground italic">
                        Nenhum responsável
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-center font-medium py-2 px-1 whitespace-nowrap">
                    {c.faturasPendentesCount}
                  </TableCell>
                  <TableCell
                    className={`font-semibold py-2 px-1.5 whitespace-nowrap ${c.totalPendente > 0 ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground"}`}
                  >
                    {brl(c.totalPendente)}
                  </TableCell>
                  <TableCell
                    className={`font-medium py-2 px-1.5 whitespace-nowrap ${c.totalPago > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}
                  >
                    {brl(c.totalPago)}
                  </TableCell>
                  <TableCell className="font-medium text-foreground py-2 px-1.5 whitespace-nowrap">
                    {brl(c.totalGeral)}
                  </TableCell>
                  <TableCell className="py-2 px-1.5 text-center whitespace-nowrap">
                    <Badge
                      variant={
                        c.temAtraso
                          ? "destructive"
                          : c.totalPendente > 0
                            ? "outline"
                            : c.totalPago > 0
                              ? "default"
                              : "secondary"
                      }
                      className={
                        c.temAtraso
                          ? "bg-rose-500 hover:bg-rose-600 text-white border-transparent text-[9px] px-1.5 py-0.2"
                          : c.totalPendente > 0
                            ? "bg-sky-500 hover:bg-sky-600 text-white border-transparent text-[9px] px-1.5 py-0.2"
                            : c.totalPago > 0
                              ? "bg-emerald-500 hover:bg-emerald-600 text-white border-transparent text-[9px] px-1.5 py-0.2"
                              : "text-[9px] px-1.5 py-0.2"
                      }
                    >
                      {c.temAtraso
                        ? "Atrasado"
                        : c.totalPendente > 0
                          ? "No Prazo"
                          : c.totalPago > 0
                            ? "Em Dia"
                            : "Sem Faturas"}
                    </Badge>
                  </TableCell>
                  <TableCell className="py-2 px-2 text-right whitespace-nowrap">
                    <div
                      className="flex justify-end gap-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Definir Dia de Cobrança"
                        className="h-7 w-7 text-muted-foreground hover:text-primary rounded cursor-pointer shrink-0"
                        onClick={() => {
                          const currentVal = patientDetailsMap.get(c.pacienteId)?.cobrar_dia;
                          setEditingCobrarDiaPatientId(c.pacienteId);
                          setCobrarDiaValue(currentVal?.toString() || "");
                        }}
                      >
                        <Calendar className="h-3.5 w-3.5" />
                      </Button>
                      {c.totalPendente > 0 && (
                        <Button
                          variant="outline"
                          size="icon"
                          title="Confirmar / Debitar pagamento das faturas do período"
                          className="h-7 w-7 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 border-emerald-500/20 hover:border-emerald-500/40 shrink-0 cursor-pointer"
                          onClick={() => {
                            const pendingFats = (c.faturas || []).filter(
                              (f: any) => f.status === "aberta" || f.status === "vencida"
                            );
                            setBatchPayForm({
                              valorPago: c.totalPendente.toFixed(2),
                              pago_em: format(new Date(), "yyyy-MM-dd"),
                              metodo: "pix",
                              observacoes: "",
                            });
                            setBatchPayDialog({
                              open: true,
                              pacienteId: c.pacienteId,
                              patientName: c.nome,
                              totalPendente: c.totalPendente,
                              faturasCount: c.faturasPendentesCount,
                              faturas: pendingFats,
                            });
                          }}
                          disabled={confirmBatchPatientPaymentMutation.isPending}
                        >
                          <Check className="h-4.5 w-4.5" />
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7 shrink-0 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 border-emerald-500/20"
                        title="Upload e Ver Comprovantes do Paciente"
                        onClick={() => {
                          setComprovantesPatientId(c.pacienteId);
                          setComprovantesModalOpen(true);
                        }}
                      >
                        <FileCheck className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        title="Ver Faturas"
                        onClick={() => handleOpenPatientFaturas(c.pacienteId, c.nome)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Nova Cobrança para este Paciente"
                        className="h-7 w-7 text-primary hover:bg-primary/5 shrink-0"
                        onClick={() => {
                          const comp = format(startOfMonth(new Date()), "yyyy-MM-dd");
                          setFaturaForm({
                            paciente_id: c.pacienteId,
                            competencia: comp,
                            vencimento: getDefaultVencimento(comp, c.pacienteId) || "",
                            valor: "",
                            status: "aberta",
                            pago_em: "",
                            observacoes: "",
                            profissional_id: "",
                            especialidade: "",
                          });
                          setCreateDialog(true);
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
    );
  };
  return (
    <div className="space-y-6">
      {/* Mural de Tarefas */}
      <Card className="border-primary/20 shadow-md bg-gradient-to-br from-background to-muted/20">
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <CardTitle className="text-xl font-bold flex items-center gap-2 text-primary">
              <MessageCircle className="h-5 w-5 text-primary" /> Mural de Tarefas
            </CardTitle>
            <CardDescription className="text-xs">
              Deixe recados e observações importantes para outros profissionais da clínica.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2 self-start sm:self-center">
            <Calendar className="h-4 w-4 text-muted-foreground" />
            <Input
              type="date"
              value={muralDateFilter}
              onChange={(e) => setMuralDateFilter(e.target.value)}
              className="h-8 text-xs w-[140px]"
              title="Filtrar histórico por data"
            />
            {muralDateFilter && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMuralDateFilter("")}
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                title="Limpar filtro"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-0">
          {/* Form to leave a message */}
          <div className="md:col-span-5 space-y-4 border-r border-border/40 pr-0 md:pr-6">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {editingMessageId ? "Editar Mensagem" : "Escrever Mensagem"}
            </h3>
            <div className="space-y-1.5">
              <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Mensagem:</Label>
              <Textarea
                placeholder="Digite seu recado aqui..."
                value={muralContent}
                onChange={(e) => setMuralContent(e.target.value)}
                className="min-h-[120px] text-xs resize-none"
              />
            </div>
            <div className="flex gap-2">
              <Button
                onClick={() => {
                  if (!muralContent.trim()) {
                    toast.error("O conteúdo da mensagem não pode ser vazio.");
                    return;
                  }
                  if (editingMessageId) {
                    updateMuralMessageMutation.mutate({
                      id: editingMessageId,
                      conteudo: muralContent,
                    });
                  } else {
                    createMuralMessageMutation.mutate({
                      autor: loggedInName,
                      conteudo: muralContent,
                    });
                  }
                }}
                disabled={createMuralMessageMutation.isPending || updateMuralMessageMutation.isPending}
                className="flex-1 h-9 text-xs font-semibold gap-1.5"
              >
                <MessageCircle className="h-3.5 w-3.5" /> {editingMessageId ? "Salvar Alterações" : "Publicar Recado"}
              </Button>
              {editingMessageId && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setEditingMessageId(null);
                    setMuralContent("");
                  }}
                  className="h-9 text-xs font-semibold"
                >
                  Cancelar
                </Button>
              )}
            </div>
          </div>

          {/* List of messages */}
          <div className="md:col-span-7 space-y-4">
<h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Histórico de Tarefas
            </h3>
            <div className="flex flex-wrap items-center justify-between gap-2 p-1.5 rounded-lg border border-border/60 bg-muted/20 text-xs">
              <div className="flex items-center gap-1">
                <Button
                  variant={muralFilterType === "all" ? "secondary" : "ghost"}
                  size="sm"
                  className="h-7 text-[11px] font-semibold px-2 rounded cursor-pointer"
                  onClick={() => setMuralFilterType("all")}
                >
                  Todas
                </Button>
                <Button
                  variant={muralFilterType === "undone" ? "secondary" : "ghost"}
                  size="sm"
                  className="h-7 text-[11px] font-semibold text-amber-600 hover:text-amber-700 dark:text-amber-400 px-2 rounded cursor-pointer"
                  onClick={() => setMuralFilterType("undone")}
                >
                  Pendentes
                </Button>
                <Button
                  variant={muralFilterType === "done" ? "secondary" : "ghost"}
                  size="sm"
                  className="h-7 text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 px-2 rounded cursor-pointer"
                  onClick={() => setMuralFilterType("done")}
                >
                  Feitas
                </Button>
              </div>

              {pastUndoneCount > 0 && (
                <Button
                  variant={muralFilterType === "past_undone" ? "destructive" : "outline"}
                  size="sm"
                  className={`h-7 text-[10px] font-bold px-2 rounded gap-1 cursor-pointer shrink-0 ${
                    muralFilterType !== "past_undone"
                      ? "border-red-500/20 text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/20"
                      : "bg-red-500 hover:bg-red-600 text-white"
                  }`}
                  onClick={() => setMuralFilterType("past_undone")}
                  title="Mostrar tarefas não realizadas de datas passadas"
                >
                  <AlertCircle className="h-3 w-3" /> {pastUndoneCount} Atrasada{pastUndoneCount > 1 ? "s" : ""}
                </Button>
              )}
            </div>
            <div className="max-h-[260px] overflow-y-auto space-y-3 pr-2 scrollbar-thin">
              {filteredMuralRecados.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground border border-dashed rounded-lg bg-card/10">
                  Nenhum recado encontrado no período ou data selecionada.
                </div>
              ) : (
                filteredMuralRecados.map((msg) => (
                  <div
                    key={msg.id}
                    className={`p-3.5 rounded-xl border transition duration-200 relative group shadow-sm flex flex-col gap-2 ${
                      msg.feito
                        ? "border-emerald-200 dark:border-emerald-800/30 bg-emerald-50/40 dark:bg-emerald-950/10 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/20"
                        : "border-primary/10 bg-primary/5 hover:bg-primary/10"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {!(msg.autor === "Diretoria" && !msg.destinatario) ? (
                          <>
                            <span className="font-bold text-foreground">{msg.autor}</span>
                            {msg.destinatario ? (
                              <>
                                <span className="text-muted-foreground">para</span>
                                <span className="font-bold text-primary">{msg.destinatario}</span>
                              </>
                            ) : (
                              <Badge variant="outline" className="text-[9px] px-1.5 py-0 bg-primary/5 text-primary">Para todos</Badge>
                            )}
                          </>
                        ) : null}
                        {msg.feito ? (
                          <Badge className="bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-[10px] px-2 py-0.5 select-none border-transparent uppercase tracking-wider">
                            Feito
                          </Badge>
                        ) : null}
                      </div>
                      <span className="text-[10px] text-muted-foreground">
                        {format(new Date(msg.created_at), "dd/MM/yyyy HH:mm")}
                      </span>
                    </div>
                    <p className={`text-[13.5px] whitespace-pre-line leading-relaxed ${msg.feito ? "text-emerald-800 dark:text-emerald-300 font-medium" : "text-muted-foreground"}`}>
                      {msg.conteudo}
                    </p>

                    {/* Resposta / Situação se existir e não estiver editando */}
                    {msg.resposta && respondingMessageId !== msg.id && (
                      <div className="mt-1 p-2 rounded bg-card border text-xs">
                        <div className="flex items-center gap-1.5 text-muted-foreground font-semibold mb-1">
                          <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-primary" />
                          <span>Situação:</span>
                        </div>
                        <p className="text-foreground whitespace-pre-line pl-5">
                          {msg.resposta}
                        </p>
                      </div>
                    )}

                    {/* Formulário de Resposta */}
                    {respondingMessageId === msg.id && (
                      <div className="mt-2 space-y-2 p-2 rounded bg-muted/30 border border-dashed">
                        <Label className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Atualizar Situação / Resposta:</Label>
                        <Textarea
                          placeholder="Ex: Aguardando retorno, Finalizado, etc..."
                          value={respostaContent}
                          onChange={(e) => setRespostaContent(e.target.value)}
                          className="min-h-[60px] text-xs resize-none bg-background"
                        />
                        <div className="flex gap-2 justify-end">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[10px]"
                            onClick={() => {
                              setRespondingMessageId(null);
                              setRespostaContent("");
                            }}
                          >
                            Cancelar
                          </Button>
                          <Button
                            size="sm"
                            className="h-7 text-[10px]"
                            onClick={() => {
                              updateMuralMessageMutation.mutate({
                                id: msg.id,
                                resposta: respostaContent.trim() || null,
                              }, {
                                onSuccess: () => {
                                  setRespondingMessageId(null);
                                  setRespostaContent("");
                                }
                              });
                            }}
                            disabled={updateMuralMessageMutation.isPending}
                          >
                            Salvar
                          </Button>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-3 mt-1">
                      {msg.feito ? (
                        <button
                          type="button"
                          className="text-[11px] text-amber-600 hover:text-amber-700 dark:text-amber-400 hover:underline cursor-pointer bg-transparent border-0 p-0 font-medium"
                          onClick={() => {
                            updateMuralMessageMutation.mutate({ id: msg.id, feito: false });
                          }}
                        >
                          Desfazer
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="text-[11px] text-emerald-600 hover:text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer bg-transparent border-0 p-0 font-medium"
                          onClick={() => {
                            updateMuralMessageMutation.mutate({ id: msg.id, feito: true });
                          }}
                        >
                          Já Fiz
                        </button>
                      )}

                      {respondingMessageId !== msg.id && (
                        <button
                          type="button"
                          className="text-[11px] text-primary hover:text-primary-foreground/90 hover:underline cursor-pointer bg-transparent border-0 p-0 font-medium"
                          onClick={() => {
                            setRespondingMessageId(msg.id);
                            setRespostaContent(msg.resposta || "");
                          }}
                        >
                          {msg.resposta ? "Editar Situação" : "Responder"}
                        </button>
                      )}
                    </div>
                    <div className="absolute right-2 bottom-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-foreground cursor-pointer rounded"
                        onClick={() => {
                          setEditingMessageId(msg.id);
                          setMuralContent(msg.conteudo);
                        }}
                        title="Editar tarefa"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive cursor-pointer rounded"
                        onClick={() => {
                          if (confirm("Tem certeza que deseja excluir esta tarefa do mural?")) {
                            deleteMuralMessageMutation.mutate(msg.id);
                          }
                        }}
                        disabled={deleteMuralMessageMutation.isPending}
                        title="Excluir tarefa"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Date Filter */}
      <Card className="border-border shadow-sm">
        <CardContent className="flex flex-wrap items-end gap-4 p-4">
          <div className="space-y-1.5 min-w-[220px]">
            <Label className="flex items-center gap-1.5 text-muted-foreground text-xs font-semibold uppercase tracking-wider">
              <Calendar className="h-3.5 w-3.5" /> Mês de Referência
            </Label>
            <div className="flex items-center gap-2">
              <Select
                value={currentMonthValue}
                onValueChange={(val) => {
                  if (val !== "custom") handleMonthChange(val);
                }}
              >
                <SelectTrigger className="h-10 min-w-[170px]">
                  <SelectValue placeholder="Selecione o mês" />
                </SelectTrigger>
                <SelectContent>
                  {currentMonthValue === "custom" && (
                    <SelectItem value="custom" className="font-semibold text-primary">
                      Período Personalizado
                    </SelectItem>
                  )}
                  {availableMonthsList.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 whitespace-nowrap text-xs"
                onClick={() => handleMonthChange(format(subMonths(today, 1), "yyyy-MM"))}
              >
                Mês Anterior
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 whitespace-nowrap text-xs"
                onClick={() => handleMonthChange(format(today, "yyyy-MM"))}
              >
                Mês Atual
              </Button>
            </div>
          </div>
          <div className="space-y-1.5 flex-1 min-w-[160px]">
            <Label className="flex items-center gap-1.5 text-muted-foreground text-xs font-semibold uppercase tracking-wider">
              <Calendar className="h-3.5 w-3.5" /> Data Início
            </Label>
            <Input
              type="date"
              value={inicio}
              onChange={(e) => setInicio(e.target.value)}
              className="h-10"
            />
          </div>
          <div className="space-y-1.5 flex-1 min-w-[160px]">
            <Label className="flex items-center gap-1.5 text-muted-foreground text-xs font-semibold uppercase tracking-wider">
              <Calendar className="h-3.5 w-3.5" /> Data Fim
            </Label>
            <Input
              type="date"
              value={fim}
              onChange={(e) => setFim(e.target.value)}
              className="h-10"
            />
          </div>
        </CardContent>
      </Card>

      {/* Financial Overview Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card
          role="button"
          tabIndex={0}
          onClick={() => setReceitaReportOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setReceitaReportOpen(true);
            }
          }}
          title="Clique para abrir o relatório por forma de pagamento (Pix, Espécie, Débito e Crédito)"
          className="border-emerald-500/10 shadow-sm relative overflow-hidden group hover:shadow-md hover:border-emerald-500/40 transition duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-emerald-500" />
          <CardContent className="flex items-center gap-4 p-5">
            <div className="grid h-12 w-12 place-items-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/20 dark:text-emerald-400 shrink-0">
              <TrendingUp className="h-6 w-6" />
            </div>
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Receita Recebida
                </span>
                <ChevronRight className="h-4 w-4 text-emerald-600/70 group-hover:translate-x-0.5 transition-transform shrink-0" />
              </div>
              <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {brl(stats.faturamentoRecebido)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Total Faturado no período:{" "}
                <span className="font-medium">{brl(stats.faturamentoTotal)}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-amber-500/10 shadow-sm relative overflow-hidden group hover:shadow-md transition duration-200">
          <div className="absolute top-0 left-0 w-full h-1 bg-amber-500" />
          <CardContent className="flex items-center gap-4 p-5">
            <div className="grid h-12 w-12 place-items-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/20 dark:text-amber-400">
              <Clock className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Faturas Pendentes
              </div>
              <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                {brl(stats.faturamentoPendente)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                A Receber: <span className="font-medium">{brl(stats.faturamentoAReceber)}</span> |
                Vencido: <span className="font-medium">{brl(stats.faturamentoVencido)}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border-rose-500/10 shadow-sm relative overflow-hidden group hover:shadow-md transition duration-200">
          <div className="absolute top-0 left-0 w-full h-1 bg-rose-500" />
          <CardContent className="flex items-center gap-4 p-5">
            <div className="grid h-12 w-12 place-items-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/20 dark:text-rose-400">
              <TrendingDown className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Despesas Totais
              </div>
              <div className="text-2xl font-bold text-rose-600 dark:text-rose-400">
                {brl(stats.totalDespesas)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Operacional: <span className="font-medium">{brl(stats.despesasOperacionais)}</span> | Profissionais: <span className="font-medium">{brl(stats.repasseProfissionais)}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card
          className={`shadow-sm relative overflow-hidden group hover:shadow-md transition duration-200 ${
            stats.balancoReal >= 0 ? "border-emerald-500/10" : "border-rose-500/10"
          }`}
        >
          <div
            className={`absolute top-0 left-0 w-full h-1 ${
              stats.balancoReal >= 0 ? "bg-emerald-500" : "bg-rose-500"
            }`}
          />
          <CardContent className="flex items-center gap-4 p-5">
            <div
              className={`grid h-12 w-12 place-items-center rounded-xl ${
                stats.balancoReal >= 0
                  ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/20 dark:text-emerald-400"
                  : "bg-rose-50 text-rose-600 dark:bg-rose-950/20 dark:text-rose-400"
              }`}
            >
              <ArrowRightLeft className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Balanço Líquido
              </div>
              <div
                className={`text-2xl font-bold ${
                  stats.balancoReal >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {brl(stats.balancoReal)}
              </div>
              <div className="text-[11px] text-muted-foreground">
                Balanço Estimado (Total Faturado):{" "}
                <span className="font-semibold">{brl(stats.balancoEstimado)}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="cobrancas" className="w-full space-y-6">
        <TabsList className="bg-muted p-1 rounded-xl inline-flex">
          <TabsTrigger value="cobrancas" className="rounded-lg px-4 py-2 text-sm font-medium">
            Cobranças por Paciente
          </TabsTrigger>
          <TabsTrigger value="pagamentos" className="rounded-lg px-4 py-2 text-sm font-medium">
            Pagamento dos Profissionais
          </TabsTrigger>
        </TabsList>

        <TabsContent value="cobrancas" className="mt-0">
          <Card className="border-border shadow-sm">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4">
              <div>
                <CardTitle className="text-lg">Central de Cobrança</CardTitle>
                <CardDescription>
                  Acompanhamento consolidado de valores, contato com responsáveis e confirmação de
                  pagamentos.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2 self-start sm:self-center">
                <Button
                  onClick={() => {
                    setComprovantesPatientId(null);
                    setComprovantesModalOpen(true);
                  }}
                  variant="outline"
                  className="gap-1.5 border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 font-semibold"
                >
                  <FileCheck className="h-4 w-4 text-emerald-600" /> Comprovantes de Pagamento
                </Button>
                <Button
                  onClick={handlePrintAllBilling}
                  disabled={filteredConsolidated.length === 0}
                  variant="outline"
                  className="gap-1.5 border-primary/20 text-primary hover:bg-primary/5"
                >
                  <Printer className="h-4 w-4" /> Imprimir Relatório Geral
                </Button>
                <Button
                  onClick={() => {
                    const comp = format(startOfMonth(new Date()), "yyyy-MM-dd");
                    setFaturaForm({
                      paciente_id: "",
                      competencia: comp,
                      vencimento: getDefaultVencimento(comp) || "",
                      valor: "",
                      status: "aberta",
                      pago_em: "",
                      observacoes: "",
                      profissional_id: "",
                      especialidade: "",
                    });
                    setCreateDialog(true);
                  }}
                  className="gap-1.5"
                >
                  <Plus className="h-4 w-4" /> Nova Cobrança
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                  <Input
                    placeholder="Buscar paciente ou responsável..."
                    value={searchPatient}
                    onChange={(e) => setSearchPatient(e.target.value)}
                    className="pl-9 h-10"
                  />
                </div>
                <div className="w-[180px]">
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="h-10">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos os Status</SelectItem>
                      <SelectItem value="aberta">Em Aberto</SelectItem>
                      <SelectItem value="paga">Pagas</SelectItem>
                      <SelectItem value="vencida">Vencidas</SelectItem>
                      <SelectItem value="cancelada">Canceladas</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="min-w-[200px] max-w-[240px]">
                  <Popover open={billingProfsPopoverOpen} onOpenChange={setBillingProfsPopoverOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className={cn(
                          "w-full h-10 px-3 gap-2 text-xs font-normal justify-between transition-all hover:bg-accent border-input",
                          selectedBillingProfs.length > 0 && "border-primary/50 bg-primary/5 text-primary font-medium",
                        )}
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="truncate">
                            {selectedBillingProfs.length === 0
                              ? "Todos os Profissionais"
                              : selectedBillingProfs.length === 1
                              ? (profissionais || []).find((p: any) => p.id === selectedBillingProfs[0])?.nome || "1 Profissional"
                              : `${selectedBillingProfs.length} Profissionais`}
                          </span>
                          {selectedBillingProfs.length > 0 && (
                            <>
                              <div className="h-3.5 w-[1px] bg-border mx-0.5 shrink-0" />
                              <Badge variant="secondary" className="rounded-sm px-1 font-semibold h-4 text-[10px] min-w-[16px] justify-center bg-primary text-primary-foreground">
                                {selectedBillingProfs.length}
                              </Badge>
                            </>
                          )}
                        </div>
                        <ChevronDown className="h-4 w-4 opacity-50 shrink-0 ml-1" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[240px] p-2 z-50" align="start">
                      <div className="space-y-2">
                        <div className="flex items-center border-b pb-2 px-1 gap-2 border-border/80">
                          <Search className="h-4 w-4 shrink-0 opacity-50" />
                          <input
                            placeholder="Buscar profissional..."
                            className="flex h-7 w-full rounded-md bg-transparent text-xs outline-none placeholder:text-muted-foreground"
                            value={billingProfSearch}
                            onChange={(e) => setBillingProfSearch(e.target.value)}
                          />
                        </div>
                        <div className="max-h-[260px] overflow-y-auto space-y-0.5 pr-1 scrollbar-thin">
                          {filteredBillingProfList.length === 0 ? (
                            <div className="py-6 text-center text-xs text-muted-foreground">Nenhum profissional encontrado.</div>
                          ) : (
                            filteredBillingProfList.map((p: any) => {
                              const isSelected = selectedBillingProfs.includes(p.id);
                              return (
                                <div
                                  key={p.id}
                                  onClick={() => {
                                    if (isSelected) {
                                      setSelectedBillingProfs(selectedBillingProfs.filter((id) => id !== p.id));
                                    } else {
                                      setSelectedBillingProfs([...selectedBillingProfs, p.id]);
                                    }
                                  }}
                                  className={cn(
                                    "flex items-center gap-2 rounded-sm px-2 py-1.5 cursor-pointer text-xs transition-colors hover:bg-accent hover:text-accent-foreground select-none",
                                    isSelected && "bg-primary/5 font-semibold text-primary"
                                  )}
                                >
                                  <Checkbox checked={isSelected} className="h-3.5 w-3.5 pointer-events-none" />
                                  <div
                                    className="h-2 w-2 rounded-full shrink-0"
                                    style={{ backgroundColor: p.cor || "var(--primary)" }}
                                  />
                                  <span className="truncate">{p.nome}</span>
                                </div>
                              );
                            })
                          )}
                        </div>
                        
                        {selectedBillingProfs.length > 0 && (
                          <div className="border-t border-border pt-1.5 mt-1 flex items-center justify-between">
                            <button
                              onClick={() => setSelectedBillingProfs([])}
                              className="w-full text-center text-xs text-muted-foreground font-medium hover:text-foreground py-1 rounded-sm hover:bg-accent transition-colors cursor-pointer"
                            >
                              Limpar filtros
                            </button>
                          </div>
                        )}
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
                <div className="w-[190px]">
                  <Select
                    value={paymentTypeFilter}
                    onValueChange={(val: any) => setPaymentTypeFilter(val)}
                  >
                    <SelectTrigger className="h-10">
                      <SelectValue placeholder="Tipo de Faturamento" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos os Faturamentos</SelectItem>
                      <SelectItem value="mensal">Mensal</SelectItem>
                      <SelectItem value="sessao">Por Sessão</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {loadingFaturas ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  Carregando cobranças consolidadas...
                </div>
              ) : filteredConsolidated.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground border border-dashed rounded-lg">
                  Nenhuma cobrança consolidada encontrada para os filtros selecionados.
                </div>
              ) : (
                <div className="space-y-6">
                  {(paymentTypeFilter === "all" || paymentTypeFilter === "mensal") && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 font-semibold text-sm text-foreground bg-muted/40 px-3 py-2 rounded-lg border border-border/50">
                        <span className="text-primary font-bold">💳 Pagamento Mensal</span>
                        <span className="text-xs text-muted-foreground">
                          ({mensalPatients.length} {mensalPatients.length === 1 ? "paciente" : "pacientes"})
                        </span>
                      </div>
                      {renderPatientTable(mensalPatients, "Nenhum paciente com faturamento mensal.")}
                    </div>
                  )}

                  {(paymentTypeFilter === "all" || paymentTypeFilter === "sessao") && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 font-semibold text-sm text-foreground bg-muted/40 px-3 py-2 rounded-lg border border-border/50">
                        <span className="text-primary font-bold">📅 Pagamento por Sessão</span>
                        <span className="text-xs text-muted-foreground">
                          ({sessaoPatients.length} {sessaoPatients.length === 1 ? "paciente" : "pacientes"})
                        </span>
                      </div>
                      {renderPatientTable(sessaoPatients, "Nenhum paciente com faturamento por sessão.")}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="pagamentos" className="space-y-6 mt-0">
          {/* Summary Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Card className="border-border shadow-sm relative overflow-hidden group hover:shadow-md transition duration-200">
              <div className="absolute top-0 left-0 w-full h-1 bg-primary" />
              <CardContent className="flex items-center gap-4 p-5">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-primary/5 text-primary">
                  <Calendar className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Total de Sessões
                  </div>
                  <div className="text-2xl font-bold text-foreground">
                    {repasseCardsStats.totalSessões}
                  </div>
                  <div className="text-[11px] text-muted-foreground">No período selecionado</div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-emerald-500/10 shadow-sm relative overflow-hidden group hover:shadow-md transition duration-200">
              <div className="absolute top-0 left-0 w-full h-1 bg-emerald-500" />
              <CardContent className="flex items-center gap-4 p-5">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/20 dark:text-emerald-400">
                  <Check className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Repasse Profissional
                  </div>
                  <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                    {brl(repasseCardsStats.repasseTotal)}
                  </div>
                  <div className="text-[11px] text-muted-foreground">Valor total de repasses</div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-amber-500/10 shadow-sm relative overflow-hidden group hover:shadow-md transition duration-200">
              <div className="absolute top-0 left-0 w-full h-1 bg-amber-500" />
              <CardContent className="flex items-center gap-4 p-5">
                <div className="grid h-12 w-12 place-items-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/20 dark:text-amber-400">
                  <Clock className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Comissão Clínica
                  </div>
                  <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                    {brl(repasseCardsStats.comissaoTotal)}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Valor total da comissão
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>



          {/* Main Calculation Content */}
          {loadingAgendamentos || loadingFaturaItens ? (
            <Card className="border-border shadow-sm p-8 text-center text-sm text-muted-foreground">
              Carregando dados de agendamentos e faturamento...
            </Card>
          ) : (
            /* CONSOLIDATED VIEW OF ALL PROFESSIONALS */
            <Card className="border-border shadow-sm">
              <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    Resumo por Profissional
                    <Badge variant="secondary" className="font-medium text-xs">
                      {currentMonthValue !== "custom"
                        ? format(new Date(validInicio + "T12:00:00"), "MMMM 'de' yyyy", { locale: ptBR })
                        : `${format(new Date(validInicio + "T12:00:00"), "dd/MM/yyyy")} a ${format(new Date(validFim + "T12:00:00"), "dd/MM/yyyy")}`}
                    </Badge>
                  </CardTitle>
                  <CardDescription>
                    Valores totais a repassar e comissões consolidadas por profissional no período selecionado.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Select
                    value={currentMonthValue}
                    onValueChange={(val) => {
                      if (val !== "custom") handleMonthChange(val);
                    }}
                  >
                    <SelectTrigger className="w-[180px] h-9 text-xs">
                      <SelectValue placeholder="Selecione o mês" />
                    </SelectTrigger>
                    <SelectContent>
                      {currentMonthValue === "custom" && (
                        <SelectItem value="custom" className="text-xs font-semibold text-primary">
                          Período Personalizado
                        </SelectItem>
                      )}
                      {availableMonthsList.map((m) => (
                        <SelectItem key={m.value} value={m.value} className="text-xs">
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 text-xs"
                    onClick={() => handleMonthChange(format(subMonths(today, 1), "yyyy-MM"))}
                  >
                    Mês Anterior
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 text-xs"
                    onClick={() => handleMonthChange(format(today, "yyyy-MM"))}
                  >
                    Mês Atual
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-0 sm:p-6 sm:pt-0">
                {consolidatedRepasses.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted-foreground border border-dashed rounded-lg">
                    Nenhum profissional com sessões correspondentes no período.
                  </div>
                ) : (
                    <Table containerClassName="overflow-auto max-h-[60vh] rounded-lg border border-border relative" className="min-w-[760px]">
                      <TableHeader className="bg-slate-100 dark:bg-slate-800 font-semibold text-foreground sticky top-0 z-10 shadow-xs">
                        <TableRow>
                          <TableHead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 font-semibold text-foreground whitespace-nowrap">Profissional</TableHead>
                          <TableHead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 font-semibold text-foreground whitespace-nowrap">Especialidades Atendidas</TableHead>
                          <TableHead className="text-center sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 font-semibold text-foreground whitespace-nowrap">Qtd de Sessões</TableHead>
                          <TableHead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 font-semibold text-foreground whitespace-nowrap">Faturamento Bruto</TableHead>
                          <TableHead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 font-semibold text-foreground whitespace-nowrap">Repasse Profissional</TableHead>
                          <TableHead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 font-semibold text-foreground whitespace-nowrap">Comissão Clínica</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {consolidatedRepasses.map((group) => {
                          const specsArr = Array.from(group.especialidades).filter((spec) => {
                            if (group.isAdm) return true;
                            const bd = getPatientBreakdownForSpecialty(group.profissionalId, spec, group.sessoes);
                            return bd.length > 0;
                          });

                          const hasDetailsButton = true;

                          return (
                            <Fragment key={group.profissionalId}>
                              <TableRow className="hover:bg-muted/30">
                                <TableCell className="font-semibold text-foreground">
                                  <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                                    <div
                                      className="h-2.5 w-2.5 rounded-full shrink-0"
                                      style={{ backgroundColor: group.cor }}
                                    />
                                    <span className="font-semibold">{group.nome}</span>
                                    {group.isAdm && (
                                      <Badge variant="outline" className="text-[10px] px-1.5 py-0.5 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20 font-semibold shrink-0 gap-1">
                                        <span>💼</span> {group.cargo || "Administrativo"}
                                      </Badge>
                                    )}
                                    {group.salario > 0 && !group.isAdm && (
                                      <Badge variant="outline" className="text-[10px] px-1.5 py-0.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20 font-medium shrink-0">
                                        Salário: {brl(group.salario)}
                                      </Badge>
                                    )}
                                    {hasDetailsButton && (
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-6 w-6 p-0 hover:bg-muted text-muted-foreground hover:text-foreground shrink-0 rounded cursor-pointer"
                                        onClick={() => toggleExpandProf(group.profissionalId)}
                                      >
                                        {expandedProfs.has(group.profissionalId) ? (
                                          <ChevronDown className="h-3.5 w-3.5" />
                                        ) : (
                                          <ChevronRight className="h-3.5 w-3.5" />
                                        )}
                                      </Button>
                                    )}
                                  </div>
                                </TableCell>
                                <TableCell>
                                  <div className="flex flex-wrap gap-1">
                                    {specsArr.map((spec) => (
                                      <span
                                        key={spec}
                                        className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted text-muted-foreground"
                                      >
                                        {spec}
                                      </span>
                                    ))}
                                  </div>
                                </TableCell>
                                <TableCell className="text-center font-medium">
                                  {group.totalSessões}
                                </TableCell>
                                <TableCell className="font-semibold text-foreground">
                                  {brl(group.faturamentoBruto)}
                                </TableCell>
                                <TableCell className="font-semibold text-emerald-600 dark:text-emerald-400">
                                  {group.sessoes.length === 0 && group.faturamentoBruto === 0 ? (
                                    <div className="flex items-center justify-end gap-1">
                                      <div className="relative max-w-[120px] w-full">
                                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-semibold">
                                          R$
                                        </span>
                                        <Input
                                          type="number"
                                          step="any"
                                          className={cn(
                                            "h-8 text-center text-xs pl-6 pr-1 font-semibold border-muted-foreground/30 text-emerald-600 dark:text-emerald-400",
                                            group.isSalaryModified && "border-primary/60 bg-primary/5"
                                          )}
                                          value={group.salario === 0 ? "" : group.salario}
                                          placeholder="0.00"
                                          onChange={(e) => handleProfSalaryChange(group.profissionalId, e.target.value)}
                                        />
                                      </div>
                                      {group.isSalaryModified && (
                                        <TooltipProvider>
                                          <Tooltip>
                                            <TooltipTrigger asChild>
                                              <Button
                                                type="button"
                                                variant="outline"
                                                size="icon"
                                                className="h-7 w-7 text-primary hover:bg-primary hover:text-primary-foreground border-primary/30 shrink-0 rounded transition-all animate-in fade-in cursor-pointer"
                                                onClick={() => handleMakeProfSalaryDefault(group.profissionalId, group.nome, group.salario)}
                                              >
                                                <BookmarkCheck className="h-3.5 w-3.5" />
                                              </Button>
                                            </TooltipTrigger>
                                            <TooltipContent side="top">
                                              <p className="text-xs">Tornar R$ {Number(group.salario.toFixed(2))} padrão para {group.nome}</p>
                                            </TooltipContent>
                                          </Tooltip>
                                        </TooltipProvider>
                                      )}
                                      {group.isSalaryCustomized && (
                                        <TooltipProvider>
                                          <Tooltip>
                                            <TooltipTrigger asChild>
                                              <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded transition-colors cursor-pointer"
                                                onClick={() => handleResetProfSalary(group.profissionalId, group.nome)}
                                              >
                                                <RotateCcw className="h-3.5 w-3.5" />
                                              </Button>
                                            </TooltipTrigger>
                                            <TooltipContent side="top">
                                              <p className="text-xs">Restaurar para R$ 0,00</p>
                                            </TooltipContent>
                                          </Tooltip>
                                        </TooltipProvider>
                                      )}
                                    </div>
                                  ) : (
                                    brl(group.repasseProfissional)
                                  )}
                                </TableCell>
                                <TableCell className="font-semibold text-purple-600 dark:text-purple-400">
                                  {brl(group.comissaoClinica)}
                                </TableCell>
                              </TableRow>
                              {expandedProfs.has(group.profissionalId) && (
                                <TableRow className="bg-muted/10 border-t-0">
                                  <TableCell colSpan={6} className="p-4">
                                    <div className="space-y-4 w-full">
                                      {/* Fixed Salary / Base Mensal Card - Only for Admin or Acioniza */}
                                      {(group.isAdm || isAcionizaProf(group.profissionalId)) && (
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-background rounded-lg border border-emerald-500/30 bg-emerald-500/5 dark:bg-emerald-950/20 shadow-xs">
                                          <div className="flex items-center gap-2.5">
                                            <div className="h-8 w-8 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-sm shrink-0">
                                              💵
                                            </div>
                                            <div>
                                              <div className="font-semibold text-xs text-foreground">
                                                Salário Fixo / Base Mensal
                                              </div>
                                              <div className="text-[11px] text-muted-foreground">
                                                {group.isAdm
                                                  ? `Equipe Administrativa • ${group.cargo || "Administrativo"}`
                                                  : isAcionizaProf(group.profissionalId)
                                                  ? "Coordenação AP • R$ 300,00 fixo mensal"
                                                  : "Valor fixo mensal a ser repassado ao profissional além das sessões"}
                                              </div>
                                            </div>
                                          </div>
                                          <div className="flex items-center gap-2 self-end sm:self-auto">
                                            <div className="relative max-w-[130px] w-full">
                                              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-semibold">
                                                R$
                                              </span>
                                              <Input
                                                type="number"
                                                step="any"
                                                className={cn(
                                                  "h-8 text-center text-xs pl-7 pr-2 font-semibold border-muted-foreground/30 text-emerald-600 dark:text-emerald-400",
                                                  group.isSalaryModified && "border-primary/60 bg-primary/5"
                                                )}
                                                value={group.salario === 0 ? "" : group.salario}
                                                placeholder="0.00"
                                                onChange={(e) => handleProfSalaryChange(group.profissionalId, e.target.value)}
                                              />
                                            </div>
                                            {group.isSalaryModified && (
                                              <TooltipProvider>
                                                <Tooltip>
                                                  <TooltipTrigger asChild>
                                                    <Button
                                                      type="button"
                                                      variant="outline"
                                                      size="icon"
                                                      className="h-8 w-8 text-primary hover:bg-primary hover:text-primary-foreground border-primary/30 shrink-0 rounded transition-all animate-in fade-in cursor-pointer"
                                                      onClick={() => handleMakeProfSalaryDefault(group.profissionalId, group.nome, group.salario)}
                                                    >
                                                      <BookmarkCheck className="h-4 w-4" />
                                                    </Button>
                                                  </TooltipTrigger>
                                                  <TooltipContent side="top">
                                                    <p className="text-xs">Tornar R$ {Number(group.salario.toFixed(2))} padrão para {group.nome}</p>
                                                  </TooltipContent>
                                                </Tooltip>
                                              </TooltipProvider>
                                            )}
                                            {group.isSalaryCustomized && (
                                              <TooltipProvider>
                                                <Tooltip>
                                                  <TooltipTrigger asChild>
                                                    <Button
                                                      type="button"
                                                      variant="ghost"
                                                      size="icon"
                                                      className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded transition-colors cursor-pointer"
                                                      onClick={() => handleResetProfSalary(group.profissionalId, group.nome)}
                                                    >
                                                      <RotateCcw className="h-4 w-4" />
                                                    </Button>
                                                  </TooltipTrigger>
                                                  <TooltipContent side="top">
                                                    <p className="text-xs">
                                                      {isAcionizaProf(group.profissionalId) ? "Restaurar para R$ 300,00" : "Restaurar para R$ 0,00"}
                                                    </p>
                                                  </TooltipContent>
                                                </Tooltip>
                                              </TooltipProvider>
                                            )}
                                          </div>
                                        </div>
                                      )}

                                      {/* Patient Calculator Tables grouped by Specialty */}
                                      {(() => {
                                        const specs = Array.from(group.especialidades).sort();
                                        const hasAnySessions = group.sessoes.length > 0;
                                        const hasAnyBreakdown = specs.some((s) => getPatientBreakdownForSpecialty(group.profissionalId, s, group.sessoes).length > 0);

                                        if (!hasAnySessions && !hasAnyBreakdown && group.salario === 0 && !isAcionizaProf(group.profissionalId)) {
                                          return (
                                            <div className="p-4 text-center text-xs text-muted-foreground border border-dashed rounded-lg bg-background">
                                              Nenhuma sessão correspondente e nenhum salário fixo configurado para este profissional no período.
                                            </div>
                                          );
                                        }

                                        return specs.map((spec) => {
                                          const isApoio = isApoioSpec(spec);
                                          const bd = getPatientBreakdownForSpecialty(group.profissionalId, spec, group.sessoes);
                                          if (bd.length === 0) return null;

                                          const totalSess = bd.reduce((sum, item) => sum + item.sessions, 0);
                                          const totalFat = bd.reduce((sum, item) => sum + item.faturamento, 0);
                                          const totalRep = bd.reduce((sum, item) => sum + item.repVal, 0);

                                          return (
                                            <div key={spec} className="space-y-4 p-4 bg-background border border-border/60 rounded-lg shadow-sm w-full">
                                              <div className="font-semibold text-muted-foreground uppercase tracking-wider text-[10px] border-b pb-1 flex justify-between items-center">
                                                <span>Resumo de Pacientes - {spec}</span>
                                                <div className="flex items-center gap-2">
                                                  <span className="text-[9px] bg-muted px-1.5 py-0.5 rounded text-foreground font-normal">
                                                    Taxa Padrão: {isGabrielaProf(group.profissionalId) ? "100% / 0%" : getRepasseRates(spec).label}
                                                  </span>
                                                  {bd.some((i) => i.isCustomized) && (
                                                    <Button
                                                      type="button"
                                                      variant="ghost"
                                                      size="sm"
                                                      onClick={() => handleResetSpecialtyDefaults(group.profissionalId, spec)}
                                                      className="h-6 text-[10px] px-2 text-muted-foreground hover:text-destructive hover:bg-destructive/10 flex items-center gap-1 transition-colors cursor-pointer"
                                                    >
                                                      <RotateCcw className="h-3 w-3" />
                                                      Restaurar Padrão
                                                    </Button>
                                                  )}
                                                </div>
                                              </div>
                                              <div className="overflow-x-auto rounded-lg border border-border/70 bg-card/50">
                                                 <Table className="text-xs">
                                                   <TableHeader className="bg-muted/40">
                                                     <TableRow className="h-8 text-[11px]">
                                                       <TableHead className="font-semibold text-foreground whitespace-nowrap py-1 px-2">Paciente</TableHead>
                                                       {isApoio && (
                                                         <TableHead className="font-semibold text-foreground whitespace-nowrap py-1 px-1.5">Freq/Pct</TableHead>
                                                       )}
                                                       <TableHead className="font-semibold text-foreground w-[52px] text-center whitespace-nowrap py-1 px-1">Sessões</TableHead>
                                                       <TableHead className="font-semibold text-foreground w-[78px] text-center whitespace-nowrap py-1 px-1">
                                                         {isApoio ? "Plano" : "Sessão"}
                                                       </TableHead>
                                                       <TableHead className="font-semibold text-foreground w-[58px] text-center whitespace-nowrap py-1 px-1">% Rep</TableHead>
                                                       {!isApoio && (
                                                         <TableHead className="font-semibold text-foreground w-[78px] text-center whitespace-nowrap py-1 px-1">Rep/Sess</TableHead>
                                                       )}
                                                       <TableHead className="font-semibold text-foreground text-right whitespace-nowrap py-1 px-2">Repasse</TableHead>
                                                       <TableHead className="w-[32px] text-center py-1 px-0.5"></TableHead>
                                                     </TableRow>
                                                   </TableHeader>
                                                   <TableBody>
                                                     {bd.map((item) => {
                                                       let defaultSessions = 0;
                                                       let defaultFaturamento = 0;
                                                       group.sessoes.forEach((a: any) => {
                                                         const s = getAppointmentSpecialty(a);
                                                         if (s === spec && a.paciente_id === item.pacienteId) {
                                                           defaultSessions += 1;
                                                           defaultFaturamento += getAppointmentValue(a);
                                                         }
                                                       });
                                                       if (defaultSessions === 0 && (item as any).defaultSessions !== undefined) {
                                                         defaultSessions = (item as any).defaultSessions;
                                                       }

                                                       return (
                                                         <TableRow key={item.key} className="hover:bg-muted/30">
                                                           <TableCell className="font-medium text-foreground py-1.5 px-2 max-w-[130px] truncate" title={item.pacienteNome}>
                                                             {item.pacienteNome}
                                                           </TableCell>
                                                           {isApoio && (
                                                             <TableCell className="text-muted-foreground text-[10px] py-1.5 px-1.5 whitespace-nowrap">
                                                               {item.freqLabel || "—"}
                                                             </TableCell>
                                                           )}
                                                           {/* Sessões: bounded to ~3 digits */}
                                                           <TableCell className="text-center py-1.5 px-1">
                                                             <Input
                                                               type="number"
                                                               className="h-7 w-[46px] text-center text-xs px-1 border-muted-foreground/30 bg-background font-semibold mx-auto"
                                                               value={item.sessions}
                                                               onChange={(e) =>
                                                                 handleOverrideChange(
                                                                   group.profissionalId,
                                                                   item.key,
                                                                   "sessions",
                                                                   e.target.value,
                                                                   defaultSessions,
                                                                   item.defaultBaseValue,
                                                                   item.defaultBaseRate,
                                                                   item.value
                                                                 )
                                                               }
                                                             />
                                                           </TableCell>
                                                           {/* Valor: bounded to ~3-4 digits */}
                                                           <TableCell className="text-center py-1.5 px-1">
                                                             <div className="flex items-center justify-center gap-0.5">
                                                               <div className="relative w-[68px]">
                                                                 <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] text-muted-foreground font-medium">R$</span>
                                                                 <Input
                                                                   type="number"
                                                                   step="any"
                                                                   className={cn(
                                                                     "h-7 w-[68px] text-center text-xs pl-4 pr-1 border-muted-foreground/30 bg-background font-medium",
                                                                     item.isValueModified && "border-primary/60 bg-primary/5 font-semibold"
                                                                   )}
                                                                   value={Number(item.value.toFixed(2))}
                                                                   onChange={(e) =>
                                                                     handleOverrideChange(
                                                                       group.profissionalId,
                                                                       item.key,
                                                                       "value",
                                                                       e.target.value,
                                                                       defaultSessions,
                                                                       item.defaultBaseValue,
                                                                       item.defaultBaseRate,
                                                                       item.value
                                                                     )
                                                                   }
                                                                 />
                                                               </div>
                                                               {item.isValueModified && (
                                                                 <TooltipProvider>
                                                                   <Tooltip>
                                                                     <TooltipTrigger asChild>
                                                                       <Button
                                                                         type="button"
                                                                         variant="outline"
                                                                         size="icon"
                                                                         className="h-6 w-6 text-primary hover:bg-primary hover:text-primary-foreground border-primary/30 shrink-0 rounded cursor-pointer p-0"
                                                                         onClick={() => handleMakePatientDefault(group.profissionalId, item.key, item.pacienteNome, "value", item.value)}
                                                                       >
                                                                         <BookmarkCheck className="h-3 w-3" />
                                                                       </Button>
                                                                     </TooltipTrigger>
                                                                     <TooltipContent side="top">
                                                                       <p className="text-xs">Tornar R$ {Number(item.value.toFixed(2))} padrão</p>
                                                                     </TooltipContent>
                                                                   </Tooltip>
                                                                 </TooltipProvider>
                                                               )}
                                                             </div>
                                                           </TableCell>
                                                           {/* % Repasse: bounded to ~3 digits */}
                                                           <TableCell className="text-center py-1.5 px-1">
                                                             <div className="flex items-center justify-center gap-0.5">
                                                               <div className="relative w-[52px]">
                                                                 <Input
                                                                   type="number"
                                                                   step="any"
                                                                   className={cn(
                                                                     "h-7 w-[52px] text-center text-xs pr-3.5 pl-1 border-muted-foreground/30 bg-background font-medium",
                                                                     item.isRateModified && "border-primary/60 bg-primary/5 font-semibold"
                                                                   )}
                                                                   value={Number(item.rate.toFixed(2))}
                                                                   onChange={(e) =>
                                                                     handleOverrideChange(
                                                                       group.profissionalId,
                                                                       item.key,
                                                                       "rate",
                                                                       e.target.value,
                                                                       defaultSessions,
                                                                       item.defaultBaseValue,
                                                                       item.defaultBaseRate,
                                                                       item.value
                                                                     )
                                                                   }
                                                                 />
                                                                 <span className="absolute right-1 top-1/2 -translate-y-1/2 text-[9px] text-muted-foreground font-semibold">%</span>
                                                               </div>
                                                               {item.isRateModified && (
                                                                 <TooltipProvider>
                                                                   <Tooltip>
                                                                     <TooltipTrigger asChild>
                                                                       <Button
                                                                         type="button"
                                                                         variant="outline"
                                                                         size="icon"
                                                                         className="h-6 w-6 text-primary hover:bg-primary hover:text-primary-foreground border-primary/30 shrink-0 rounded cursor-pointer p-0"
                                                                         onClick={() => handleMakePatientDefault(group.profissionalId, item.key, item.pacienteNome, "rate", item.rate)}
                                                                       >
                                                                         <BookmarkCheck className="h-3 w-3" />
                                                                       </Button>
                                                                     </TooltipTrigger>
                                                                     <TooltipContent side="top">
                                                                       <p className="text-xs">Tornar {Number(item.rate.toFixed(2))}% padrão</p>
                                                                     </TooltipContent>
                                                                   </Tooltip>
                                                                 </TooltipProvider>
                                                               )}
                                                             </div>
                                                           </TableCell>
                                                           {/* Non-apoio: Repasse por Sessão */}
                                                           {!isApoio && (
                                                             <TableCell className="text-center py-1.5 px-1">
                                                               <div className="flex items-center justify-center gap-0.5">
                                                                 <div className="relative w-[68px]">
                                                                   <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[9px] text-muted-foreground font-semibold">R$</span>
                                                                   <Input
                                                                     type="number"
                                                                     step="any"
                                                                     className={cn(
                                                                       "h-7 w-[68px] text-center text-xs pl-4 pr-1 border-muted-foreground/30 bg-background font-medium",
                                                                       item.isRateModified && "border-primary/60 bg-primary/5"
                                                                     )}
                                                                     value={Number(item.unitRepVal.toFixed(2))}
                                                                     onChange={(e) =>
                                                                       handleOverrideChange(
                                                                         group.profissionalId,
                                                                         item.key,
                                                                         "unitRepVal",
                                                                         e.target.value,
                                                                         defaultSessions,
                                                                         item.defaultBaseValue,
                                                                         item.defaultBaseRate,
                                                                         item.value
                                                                       )
                                                                     }
                                                                   />
                                                                 </div>
                                                                 {item.isRateModified && (
                                                                   <TooltipProvider>
                                                                     <Tooltip>
                                                                       <TooltipTrigger asChild>
                                                                         <Button
                                                                           type="button"
                                                                           variant="outline"
                                                                           size="icon"
                                                                           className="h-6 w-6 text-primary hover:bg-primary hover:text-primary-foreground border-primary/30 shrink-0 rounded cursor-pointer p-0"
                                                                           onClick={() => handleMakePatientDefault(group.profissionalId, item.key, item.pacienteNome, "rate", item.rate)}
                                                                         >
                                                                           <BookmarkCheck className="h-3 w-3" />
                                                                         </Button>
                                                                       </TooltipTrigger>
                                                                       <TooltipContent side="top">
                                                                         <p className="text-xs">Tornar R$ {Number(item.unitRepVal.toFixed(2))}/sessão padrão</p>
                                                                       </TooltipContent>
                                                                     </Tooltip>
                                                                   </TooltipProvider>
                                                                 )}
                                                               </div>
                                                             </TableCell>
                                                           )}
                                                           <TableCell className="text-right font-bold text-xs text-emerald-600 dark:text-emerald-400 py-1.5 px-2 whitespace-nowrap">
                                                             {brl(item.repVal)}
                                                           </TableCell>
                                                           <TableCell className="text-center py-1.5 px-0.5">
                                                             {item.isCustomized && (
                                                               <TooltipProvider>
                                                                 <Tooltip>
                                                                   <TooltipTrigger asChild>
                                                                     <Button
                                                                       type="button"
                                                                       variant="ghost"
                                                                       size="icon"
                                                                       className="h-6 w-6 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded cursor-pointer p-0"
                                                                       onClick={() => handleResetPatientDefault(group.profissionalId, item.key, item.pacienteNome)}
                                                                     >
                                                                       <RotateCcw className="h-3 w-3" />
                                                                     </Button>
                                                                   </TooltipTrigger>
                                                                   <TooltipContent side="top">
                                                                     <p className="text-xs">Restaurar padrão original</p>
                                                                   </TooltipContent>
                                                                 </Tooltip>
                                                               </TooltipProvider>
                                                             )}
                                                           </TableCell>
                                                         </TableRow>
                                                       );
                                                     })}
                                                     {/* Partial Sum Row */}
                                                     <TableRow className="bg-muted/30 border-t border-muted font-semibold text-xs">
                                                       <TableCell colSpan={isApoio ? 2 : 1} className="font-bold text-foreground py-1.5 px-2 whitespace-nowrap">
                                                         Total ({spec})
                                                       </TableCell>
                                                       <TableCell className="text-center py-1.5 px-1 font-bold">
                                                         {totalSess}
                                                       </TableCell>
                                                       <TableCell className="text-center py-1.5 px-1 whitespace-nowrap text-[11px]">
                                                         {brl(totalFat)}
                                                       </TableCell>
                                                       <TableCell className="py-1.5 px-1" />
                                                       {!isApoio && <TableCell className="py-1.5 px-1" />}
                                                       <TableCell className="text-right font-bold text-emerald-600 dark:text-emerald-400 py-1.5 px-2 whitespace-nowrap">
                                                         {brl(totalRep)}
                                                       </TableCell>
                                                       <TableCell className="py-1.5 px-0.5" />
                                                     </TableRow>
                                                   </TableBody>
                                                 </Table>
                                               </div>
                                             </div>
                                           );
                                         });
                                       })()}
                                    </div>
                                  </TableCell>
                                </TableRow>
                              )}
                            </Fragment>
                          );
                        })}
                      </TableBody>
                    </Table>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Confirmar Pagamento Dialog */}
      <Dialog
        open={payDialog.open}
        onOpenChange={(open) => setPayDialog({ open, fatura: open ? payDialog.fatura : null })}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmar Pagamento</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (payDialog.fatura) {
                confirmPaymentMutation.mutate(
                  {
                    id: payDialog.fatura.id,
                    pago_em: new Date(payForm.pago_em + "T12:00:00").toISOString(),
                    metodo: payForm.metodo,
                    observacoes: payForm.observacoes,
                  },
                  {
                    onSuccess: () => setPayDialog({ open: false, fatura: null }),
                  },
                );
              }
            }}
            className="space-y-4 pt-2"
          >
            <div className="space-y-1.5">
              <Label>Paciente</Label>
              <Input
                value={payDialog.fatura ? patientMap.get(payDialog.fatura.paciente_id) || "—" : ""}
                disabled
                className="bg-muted"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Valor</Label>
                <Input
                  value={payDialog.fatura ? brl(Number(payDialog.fatura.valor)) : ""}
                  disabled
                  className="bg-muted"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Data de Pagamento</Label>
                <Input
                  type="date"
                  required
                  value={payForm.pago_em}
                  onChange={(e) => setPayForm({ ...payForm, pago_em: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Método de Pagamento</Label>
              <Select
                value={payForm.metodo}
                onValueChange={(val) => setPayForm({ ...payForm, metodo: val })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pix">PIX</SelectItem>
                  <SelectItem value="dinheiro">Dinheiro</SelectItem>
                  <SelectItem value="cartao_credito">Cartão de Crédito</SelectItem>
                  <SelectItem value="cartao_debito">Cartão de Débito</SelectItem>
                  <SelectItem value="transferencia">Transferência Bancária</SelectItem>
                  <SelectItem value="boleto">Boleto</SelectItem>
                  <SelectItem value="convenio">Convênio</SelectItem>
                  <SelectItem value="outro">Outro</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Observações</Label>
              <Textarea
                placeholder="Alguma observação sobre o pagamento..."
                rows={2}
                value={payForm.observacoes}
                onChange={(e) => setPayForm({ ...payForm, observacoes: e.target.value })}
              />
            </div>
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/20 rounded-lg border border-emerald-500/20 flex items-center justify-between gap-2">
              <div className="text-xs">
                <span className="font-bold text-emerald-800 dark:text-emerald-300 block">Comprovante de Pagamento</span>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400">Anexe imagens ou PDF do comprovante</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setComprovantesPatientId(payDialog.fatura?.paciente_id || null);
                  setComprovantesModalOpen(true);
                }}
                className="h-8 text-xs border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/30 font-semibold shrink-0 gap-1"
              >
                <FileCheck className="h-3.5 w-3.5" /> Anexar Comprovante
              </Button>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPayDialog({ open: false, fatura: null })}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={confirmPaymentMutation.isPending}>
                {confirmPaymentMutation.isPending ? "Confirmando..." : "Confirmar Pagamento"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Batch / Partial Patient Payment Dialog */}
      <Dialog
        open={batchPayDialog.open}
        onOpenChange={(open) =>
          setBatchPayDialog({
            open,
            pacienteId: open ? batchPayDialog.pacienteId : "",
            patientName: open ? batchPayDialog.patientName : "",
            totalPendente: open ? batchPayDialog.totalPendente : 0,
            faturasCount: open ? batchPayDialog.faturasCount : 0,
            faturas: open ? batchPayDialog.faturas : [],
          })
        }
      >
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Check className="h-5 w-5 text-emerald-600" />
              Baixa de Faturas do Período
            </DialogTitle>
            <DialogDescription className="text-xs">
              Confirme o pagamento integral ou debite um pagamento parcial para{" "}
              <strong className="text-foreground">{batchPayDialog.patientName}</strong>.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const valNum = parseFloat(batchPayForm.valorPago.replace(",", ".")) || 0;
              if (valNum <= 0) {
                toast.error("Informe um valor maior que zero para confirmar o pagamento.");
                return;
              }
              if (valNum > batchPayDialog.totalPendente + 0.01) {
                toast.error(
                  `O valor informado (${brl(valNum)}) não pode ser superior ao total pendente (${brl(batchPayDialog.totalPendente)}).`
                );
                return;
              }
              confirmBatchPatientPaymentMutation.mutate(
                {
                  pacienteId: batchPayDialog.pacienteId,
                  patientName: batchPayDialog.patientName,
                  valorPago: valNum,
                  pago_em: batchPayForm.pago_em,
                  metodo: batchPayForm.metodo,
                  observacoes: batchPayForm.observacoes,
                },
                {
                  onSuccess: () => {
                    setBatchPayDialog({
                      open: false,
                      pacienteId: "",
                      patientName: "",
                      totalPendente: 0,
                      faturasCount: 0,
                      faturas: [],
                    });
                  },
                }
              );
            }}
            className="space-y-4 pt-2"
          >
            {/* Resumo do Total Pendente */}
            <div className="p-3 bg-muted/40 rounded-lg border border-border flex items-center justify-between">
              <div>
                <span className="text-xs text-muted-foreground block font-medium">
                  Total Pendente ({batchPayDialog.faturasCount} {batchPayDialog.faturasCount === 1 ? "fatura" : "faturas"})
                </span>
                <span className="text-lg font-bold text-rose-600 dark:text-rose-400">
                  {brl(batchPayDialog.totalPendente)}
                </span>
              </div>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="text-xs h-8 cursor-pointer font-medium border-emerald-500/30 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 text-emerald-700 dark:text-emerald-300"
                  onClick={() =>
                    setBatchPayForm({
                      ...batchPayForm,
                      valorPago: batchPayDialog.totalPendente.toFixed(2),
                    })
                  }
                >
                  Quitar Total
                </Button>
              </div>
            </div>

            {/* Campo Valor do Pagamento */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="valorPagoInput" className="text-sm font-semibold">
                  Valor Pago / A Debitar (R$) *
                </Label>
                {batchPayDialog.totalPendente > 0 && (
                  <span className="text-[11px] text-muted-foreground">
                    Máx: {brl(batchPayDialog.totalPendente)}
                  </span>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-sm font-bold text-muted-foreground">
                  R$
                </span>
                <Input
                  id="valorPagoInput"
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="0,00"
                  value={batchPayForm.valorPago}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9.,]/g, "");
                    setBatchPayForm({ ...batchPayForm, valorPago: val });
                  }}
                  className="pl-10 text-base font-bold text-foreground"
                />
              </div>

              {/* Botões de atalho rápido */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[100, 200, 300, 500, 1000].map((sug) => {
                  if (sug >= batchPayDialog.totalPendente) return null;
                  return (
                    <Button
                      key={sug}
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-[11px] bg-muted/60 hover:bg-muted font-medium border border-border/50 cursor-pointer"
                      onClick={() =>
                        setBatchPayForm({
                          ...batchPayForm,
                          valorPago: sug.toFixed(2),
                        })
                      }
                    >
                      {brl(sug)}
                    </Button>
                  );
                })}
              </div>
            </div>

            {/* Simulação em Tempo Real do Pagamento */}
            {batchSimulation && batchSimulation.valPaid > 0 && (
              <div className="p-3 bg-slate-50 dark:bg-slate-900/60 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                  <span>Resumo do Abatimento:</span>
                  {batchSimulation.isFullPayment ? (
                    <Badge className="bg-emerald-500 hover:bg-emerald-600 text-[10px] text-white">
                      Quitação Integral
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-amber-600 dark:text-amber-400 border-amber-400 text-[10px]">
                      Pagamento Parcial
                    </Badge>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                  <div className="bg-background/80 p-2 rounded border border-border/60">
                    <span className="text-muted-foreground block text-[10px]">Valor Abatido</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                      {brl(batchSimulation.valPaid)}
                    </span>
                  </div>
                  <div className="bg-background/80 p-2 rounded border border-border/60">
                    <span className="text-muted-foreground block text-[10px]">Saldo Devedor Restante</span>
                    <span
                      className={`font-bold text-sm ${
                        batchSimulation.saldoRestante > 0
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {brl(batchSimulation.saldoRestante)}
                    </span>
                  </div>
                </div>

                <div className="space-y-1 text-[11px] text-muted-foreground pt-1">
                  {batchSimulation.fullyPaidCount > 0 && (
                    <div className="flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        <strong>{batchSimulation.fullyPaidCount}</strong>{" "}
                        {batchSimulation.fullyPaidCount === 1 ? "fatura será quitada" : "faturas serão quitadas"}{" "}
                        integralmente.
                      </span>
                    </div>
                  )}
                  {batchSimulation.partialFat && (
                    <div className="flex items-center gap-1 text-amber-700 dark:text-amber-300">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        <strong>1 fatura</strong> terá quitação parcial de{" "}
                        <strong>{brl(batchSimulation.partialFat.paidVal)}</strong> (restando{" "}
                        <strong>{brl(batchSimulation.partialFat.remainingVal)}</strong> pendentes).
                      </span>
                    </div>
                  )}
                  {batchSimulation.openCount > 0 && (
                    <div className="flex items-center gap-1 text-slate-500">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        <strong>{batchSimulation.openCount}</strong>{" "}
                        {batchSimulation.openCount === 1 ? "fatura continuará" : "faturas continuarão"} em aberto.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Data e Método */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Data de Pagamento</Label>
                <Input
                  type="date"
                  required
                  value={batchPayForm.pago_em}
                  onChange={(e) => setBatchPayForm({ ...batchPayForm, pago_em: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Método de Pagamento</Label>
                <Select
                  value={batchPayForm.metodo}
                  onValueChange={(val) => setBatchPayForm({ ...batchPayForm, metodo: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pix">PIX</SelectItem>
                    <SelectItem value="dinheiro">Dinheiro</SelectItem>
                    <SelectItem value="cartao_credito">Cartão de Crédito</SelectItem>
                    <SelectItem value="cartao_debito">Cartão de Débito</SelectItem>
                    <SelectItem value="transferencia">Transferência Bancária</SelectItem>
                    <SelectItem value="boleto">Boleto</SelectItem>
                    <SelectItem value="convenio">Convênio</SelectItem>
                    <SelectItem value="outro">Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Observações */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Observações (Opcional)</Label>
              <Textarea
                placeholder="Ex: Pago via PIX pelo responsável no balcão..."
                rows={2}
                value={batchPayForm.observacoes}
                onChange={(e) => setBatchPayForm({ ...batchPayForm, observacoes: e.target.value })}
                className="text-xs"
              />
            </div>

            {/* Anexar Comprovante */}
            <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/20 rounded-lg border border-emerald-500/20 flex items-center justify-between gap-2">
              <div className="text-xs">
                <span className="font-bold text-emerald-800 dark:text-emerald-300 block">
                  Comprovante de Pagamento
                </span>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400">
                  Anexe fotos ou PDF do comprovante
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setComprovantesPatientId(batchPayDialog.pacienteId || null);
                  setComprovantesModalOpen(true);
                }}
                className="h-7 text-xs border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/30 font-semibold shrink-0 gap-1 cursor-pointer"
              >
                <FileCheck className="h-3.5 w-3.5" /> Anexar Comprovante
              </Button>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setBatchPayDialog({
                    open: false,
                    pacienteId: "",
                    patientName: "",
                    totalPendente: 0,
                    faturasCount: 0,
                    faturas: [],
                  })
                }
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={
                  confirmBatchPatientPaymentMutation.isPending ||
                  !batchPayForm.valorPago ||
                  parseFloat(batchPayForm.valorPago.replace(",", ".")) <= 0
                }
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
              >
                {confirmBatchPatientPaymentMutation.isPending
                  ? "Confirmando..."
                  : batchSimulation && batchSimulation.valPaid > 0
                    ? `Confirmar Pagamento (${brl(batchSimulation.valPaid)})`
                    : "Confirmar Pagamento"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Editar Cobrança Dialog */}
      <Dialog
        open={editDialog.open}
        onOpenChange={(open) => setEditDialog({ open, fatura: open ? editDialog.fatura : null })}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Editar Cobrança</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (editDialog.fatura) {
                editFaturaMutation.mutate(
                  {
                    id: editDialog.fatura.id,
                    competencia: faturaForm.competencia,
                    vencimento: faturaForm.vencimento ? faturaForm.vencimento : null,
                    valor: parseFloat(faturaForm.valor.replace(",", ".")),
                    status: faturaForm.status,
                    pago_em: faturaForm.status === "paga" && faturaForm.pago_em ? faturaForm.pago_em : null,
                    observacoes: faturaForm.observacoes,
                    profissional_id: faturaForm.profissional_id || null,
                    especialidade: faturaForm.especialidade || null,
                  },
                  {
                    onSuccess: () => setEditDialog({ open: false, fatura: null }),
                  },
                );
              }
            }}
            className="space-y-4 pt-2"
          >
            <div className="space-y-1.5">
              <Label>Paciente</Label>
              <Input
                value={
                  editDialog.fatura ? patientMap.get(editDialog.fatura.paciente_id) || "—" : ""
                }
                disabled
                className="bg-muted"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Mês de Competência</Label>
                <Input
                  type="month"
                  required
                  value={faturaForm.competencia ? faturaForm.competencia.substring(0, 7) : ""}
                  onChange={(e) => {
                    const newComp = e.target.value ? e.target.value + "-01" : "";
                    const nextVenc = getDefaultVencimento(newComp, editDialog.fatura?.paciente_id, editDialog.fatura?.especialidade) || "";
                    setFaturaForm({ ...faturaForm, competencia: newComp, vencimento: nextVenc });
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Data de Vencimento</Label>
                <Input
                  type="date"
                  value={faturaForm.vencimento}
                  onChange={(e) => setFaturaForm({ ...faturaForm, vencimento: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Valor (R$)</Label>
                <Input
                  required
                  placeholder="0.00"
                  value={faturaForm.valor}
                  onChange={(e) => setFaturaForm({ ...faturaForm, valor: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select
                  value={faturaForm.status}
                  onValueChange={(val) => setFaturaForm((prev) => ({
                    ...prev,
                    status: val,
                    pago_em: val === "paga" && !prev.pago_em ? format(new Date(), "yyyy-MM-dd") : prev.pago_em
                  }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="aberta">Em Aberto</SelectItem>
                    <SelectItem value="paga">Pago</SelectItem>
                    <SelectItem value="vencida">Vencida</SelectItem>
                    <SelectItem value="cancelada">Cancelada</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>



            {faturaForm.status === "paga" && (
              <div className="space-y-1.5 animate-in fade-in duration-200">
                <Label>Data do Pagamento</Label>
                <Input
                  type="date"
                  required
                  value={faturaForm.pago_em || format(new Date(), "yyyy-MM-dd")}
                  onChange={(e) => setFaturaForm({ ...faturaForm, pago_em: e.target.value })}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Observações</Label>
              <Textarea
                placeholder="Observações da cobrança..."
                rows={2}
                value={faturaForm.observacoes}
                onChange={(e) => setFaturaForm({ ...faturaForm, observacoes: e.target.value })}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditDialog({ open: false, fatura: null })}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={editFaturaMutation.isPending}>
                {editFaturaMutation.isPending ? "Salvando..." : "Salvar Alterações"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Nova Cobrança Dialog */}
      <Dialog open={createDialog} onOpenChange={setCreateDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Nova Cobrança Manual</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!faturaForm.paciente_id) {
                toast.error("Selecione um paciente.");
                return;
              }
              createFaturaMutation.mutate(
                {
                  paciente_id: faturaForm.paciente_id,
                  competencia: faturaForm.competencia,
                  vencimento: faturaForm.vencimento || getDefaultVencimento(faturaForm.competencia, faturaForm.paciente_id, faturaForm.especialidade) || null,
                  valor: parseFloat(faturaForm.valor.replace(",", ".")),
                  status: faturaForm.status,
                  observacoes: faturaForm.observacoes,
                  profissional_id: faturaForm.profissional_id || null,
                  especialidade: faturaForm.especialidade || null,
                },
                {
                  onSuccess: () => {
                    const initComp = format(startOfMonth(new Date()), "yyyy-MM-dd");
                    setCreateDialog(false);
                    setFaturaForm({
                      paciente_id: "",
                      competencia: initComp,
                      vencimento: getDefaultVencimento(initComp) || "",
                      valor: "",
                      status: "aberta",
                      pago_em: "",
                      observacoes: "",
                      profissional_id: "",
                      especialidade: "",
                    });
                  },
                },
              );
            }}
            className="space-y-4 pt-2"
          >
            <div className="space-y-1.5">
              <Label>Paciente</Label>
              <Select
                value={faturaForm.paciente_id}
                onValueChange={(val) => {
                  setFaturaForm((prev) => {
                    const p = patientDetailsMap.get(val);
                    const isApoio = isApoioSpec(prev.especialidade) || p?.cids_secundarios?.some((s: string) => isApoioSpec(s));
                    let profId = prev.profissional_id;
                    let spec = prev.especialidade;
                    if (isApoio) {
                      spec = "Apoio";
                      if (!profId && p?.paciente_profissional?.length > 0) {
                        const matchedProf = p.paciente_profissional.find((pp: any) =>
                          professionalMatchesSpecialty(pp.profissional_id, spec)
                        );
                        if (matchedProf) {
                          profId = matchedProf.profissional_id;
                        }
                      }
                    }
                    const price = getFaturaPrice(val, profId, spec);
                    const nextVenc = getDefaultVencimento(prev.competencia, val, spec) || "";
                    return { 
                      ...prev, 
                      paciente_id: val, 
                      profissional_id: profId,
                      especialidade: spec,
                      vencimento: nextVenc,
                      valor: price > 0 ? String(price) : "" 
                    };
                  });
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o paciente..." />
                </SelectTrigger>
                <SelectContent>
                  {(pacientes || []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Mês de Competência</Label>
                <Input
                  type="date"
                  required
                  value={faturaForm.competencia}
                  onChange={(e) => {
                    const newComp = e.target.value;
                    const nextVenc = getDefaultVencimento(newComp, faturaForm.paciente_id, faturaForm.especialidade) || "";
                    setFaturaForm({ ...faturaForm, competencia: newComp, vencimento: nextVenc });
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Data de Vencimento</Label>
                <Input
                  type="date"
                  value={faturaForm.vencimento}
                  onChange={(e) => setFaturaForm({ ...faturaForm, vencimento: e.target.value })}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Valor (R$)</Label>
                <Input
                  required
                  placeholder="0.00"
                  value={faturaForm.valor}
                  onChange={(e) => setFaturaForm({ ...faturaForm, valor: e.target.value })}
                />
                {detectedApoioConfig ? (
                  detectedApoioConfig.customVal !== null ? (
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1 mt-1 animate-in fade-in duration-200">
                      🏷️ Valor Customizado do Apoio: {brl(detectedApoioConfig.customVal)} (Pacote)
                    </span>
                  ) : (
                    <span className="text-[10px] text-sky-600 dark:text-sky-400 font-semibold flex items-center gap-1 mt-1 animate-in fade-in duration-200">
                      ⭐ Pacote Apoio ({detectedApoioConfig.freqLabel}): {brl(detectedApoioConfig.price)}
                    </span>
                  )
                ) : detectedDiscount ? (
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1 mt-1 animate-in fade-in duration-200">
                    🏷️ Desconto de paciente aplicado: {brl(Number(detectedDiscount.valor_sessao || 0))}
                  </span>
                ) : detectedSpecialtyRate ? (
                  <span className="text-[10px] text-sky-600 dark:text-sky-400 font-semibold flex items-center gap-1 mt-1 animate-in fade-in duration-200">
                    ⭐ Valor padrão da especialidade: {brl(Number(detectedSpecialtyRate.valor_sessao || 0))}
                  </span>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select
                  value={faturaForm.status}
                  onValueChange={(val) => setFaturaForm({ ...faturaForm, status: val })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="aberta">Em Aberto</SelectItem>
                    <SelectItem value="paga">Pago</SelectItem>
                    <SelectItem value="vencida">Vencida</SelectItem>
                    <SelectItem value="cancelada">Cancelada</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Profissional</Label>
                <Select
                  value={faturaForm.profissional_id || "none"}
                  onValueChange={(val) => {
                    const pId = val === "none" ? "" : val;
                    const prof = (profissionais || []).find((p: any) => p.id === pId);
                    const specs = prof?.especialidade
                      ? prof.especialidade.split(",").map((s: string) => s.trim()).filter(Boolean)
                      : [];
                    const currentSpec = faturaForm.especialidade;
                    const nextSpec = specs.includes(currentSpec)
                      ? currentSpec
                      : (specs.length > 0 ? specs[0] : "");
                    setFaturaForm((prev) => {
                      const price = getFaturaPrice(prev.paciente_id, pId, nextSpec);
                      return {
                        ...prev,
                        profissional_id: pId,
                        especialidade: nextSpec,
                        valor: price > 0 ? String(price) : "",
                      };
                    });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum</SelectItem>
                    {(profissionais || [])
                      .filter((p: any) => {
                        if (p.id === faturaForm.profissional_id) return true;
                        const comp = faturaForm.competencia || inicio;
                        return isProfActiveInPeriod(p, comp, comp);
                      })
                      .map((p: any) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.nome}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
               <div className="space-y-1.5">
                <Label>Especialidade</Label>
                <Select
                  value={faturaForm.especialidade || "none"}
                  onValueChange={(val) => {
                    const spec = val === "none" ? "" : val;
                    setFaturaForm((prev) => {
                      let profId = prev.profissional_id;
                      if (isApoioSpec(spec) && !profId && prev.paciente_id) {
                        const p = patientDetailsMap.get(prev.paciente_id);
                        if (p?.paciente_profissional?.length > 0) {
                          const matchedProf = p.paciente_profissional.find((pp: any) =>
                            professionalMatchesSpecialty(pp.profissional_id, spec)
                          );
                          if (matchedProf) {
                            profId = matchedProf.profissional_id;
                          }
                        }
                      }
                      const price = getFaturaPrice(prev.paciente_id, profId, spec);
                      return {
                        ...prev,
                        especialidade: spec,
                        profissional_id: profId,
                        valor: price > 0 ? String(price) : "",
                      };
                    });
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhuma</SelectItem>
                    {availableSpecialties.map((spec: string) => (
                      <SelectItem key={spec} value={spec}>
                        {spec}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Observações</Label>
              <Textarea
                placeholder="Observações da cobrança..."
                rows={2}
                value={faturaForm.observacoes}
                onChange={(e) => setFaturaForm({ ...faturaForm, observacoes: e.target.value })}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateDialog(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createFaturaMutation.isPending}>
                {createFaturaMutation.isPending ? "Criando..." : "Criar Cobrança"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Faturas do Paciente Dialog */}
      <Dialog
        open={patientFaturasDialog.open}
        onOpenChange={(open) => {
          setSelectedRowIds([]);
          setPatientFaturasDialog({
            open,
            pacienteId: open ? patientFaturasDialog.pacienteId : "",
            pacienteNome: open ? patientFaturasDialog.pacienteNome : "",
          });
        }}
      >
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader className="flex flex-row items-center justify-between">
            <div>
              <DialogTitle className="text-xl">
                Faturas de {patientFaturasDialog.pacienteNome}
              </DialogTitle>
              <div className="text-sm text-muted-foreground mt-1">
                Visualização de todas as cobranças vinculadas a este paciente.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 mr-6">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 font-semibold cursor-pointer border-primary/20 text-primary hover:bg-primary/5"
                onClick={() =>
                  handleExportPatientFaturasPdf(
                    patientFaturasDialog.pacienteId,
                    patientFaturasDialog.pacienteNome
                  )
                }
                title="Exportar extrato financeiro para o responsável em PDF"
              >
                <Printer className="h-4 w-4" /> Exportar PDF
              </Button>
              {selectedRowIds.length > 0 && (
                <>
                  <Badge
                    variant="outline"
                    className="h-8 px-2.5 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span className="font-medium text-muted-foreground text-[11px]">Soma ({selectedRowIds.length}):</span>
                    <span>{brl(selectedTotalValue)}</span>
                  </Badge>

                  <Button
                    size="sm"
                    variant="outline"
                    className="gap-1.5 font-semibold cursor-pointer border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
                    onClick={() => {
                      const existingPayDate = selectedRows.find((r: any) => r.pago_em)?.pago_em;
                      const initialDate = existingPayDate
                        ? format(new Date(existingPayDate), "yyyy-MM-dd")
                        : format(new Date(), "yyyy-MM-dd");
                      const existingMethod = selectedRows.find((r: any) => r.metodo)?.metodo || "pix";
                      setBatchEditPaymentDialog({
                        open: true,
                        pago_em: initialDate,
                        metodo: existingMethod,
                        observacoes: "",
                      });
                    }}
                    title="Editar data de pagamento das faturas selecionadas em massa"
                  >
                    <Calendar className="h-4 w-4" /> Editar Data ({selectedRowIds.length})
                  </Button>

                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="destructive"
                        size="sm"
                        className="gap-1.5 font-semibold cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" /> Excluir ({selectedRowIds.length})
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Excluir Itens/Cobranças Selecionados</AlertDialogTitle>
                        <AlertDialogDescription>
                          Tem certeza que deseja excluir as {selectedRowIds.length} cobranças/sessões selecionadas?
                          Esta ação removerá as cobranças manuais ou sessões selecionadas, recalculando as cobranças pai quando aplicável.
                          Esta ação não pode ser desfeita.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancelar</AlertDialogCancel>
                        <AlertDialogAction
                          className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                          onClick={() => {
                            deleteMultipleFaturasOrItemsMutation.mutate(selectedRows);
                          }}
                          disabled={deleteMultipleFaturasOrItemsMutation.isPending}
                        >
                          {deleteMultipleFaturasOrItemsMutation.isPending ? "Excluindo..." : "Excluir"}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </>
              )}
              <Button
                size="sm"
                className="gap-1.5 font-semibold cursor-pointer"
                onClick={() => {
                  const comp = format(startOfMonth(new Date()), "yyyy-MM-dd");
                  setFaturaForm({
                    paciente_id: patientFaturasDialog.pacienteId,
                    competencia: comp,
                    vencimento: getDefaultVencimento(comp, patientFaturasDialog.pacienteId) || "",
                    valor: "",
                    status: "aberta",
                    pago_em: "",
                    observacoes: "",
                    profissional_id: "",
                    especialidade: "",
                  });
                  setCreateDialog(true);
                }}
              >
                <Plus className="h-4 w-4" /> Nova Cobrança
              </Button>
            </div>
          </DialogHeader>

          <div className="py-2 flex-1 overflow-hidden space-y-2">
            {selectedRowIds.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 px-3 bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/30 rounded-lg">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-emerald-900 dark:text-emerald-100">
                    {selectedRowIds.length} {selectedRowIds.length === 1 ? "fatura selecionada" : "faturas selecionadas"}
                  </span>
                  <span className="text-muted-foreground">•</span>
                  <span className="text-muted-foreground">Soma das selecionadas:</span>
                  <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                    {brl(selectedTotalValue)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 cursor-pointer shadow-xs"
                    onClick={() => {
                      const existingPayDate = selectedRows.find((r: any) => r.pago_em)?.pago_em;
                      const initialDate = existingPayDate
                        ? format(new Date(existingPayDate), "yyyy-MM-dd")
                        : format(new Date(), "yyyy-MM-dd");
                      const existingMethod = selectedRows.find((r: any) => r.metodo)?.metodo || "pix";
                      setBatchEditPaymentDialog({
                        open: true,
                        pago_em: initialDate,
                        metodo: existingMethod,
                        observacoes: "",
                      });
                    }}
                  >
                    <Calendar className="h-3.5 w-3.5" /> Editar Data de Pagamento em Massa
                  </Button>
                </div>
              </div>
            )}

            {patientDetailedRows.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground border border-dashed rounded-lg">
                Nenhuma fatura cadastrada para este paciente no período selecionado.
              </div>
            ) : (
              <Table containerClassName="overflow-auto max-h-[60vh] rounded-lg border border-border relative" className="min-w-[780px]">
                <TableHeader className="bg-slate-100 dark:bg-slate-800 font-semibold text-foreground sticky top-0 z-10 shadow-xs">
                    <TableRow>
                      <TableHead className="w-12 text-center sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap">
                        <Checkbox
                          checked={
                            patientDetailedRows.length > 0 &&
                            selectedRowIds.length === patientDetailedRows.length
                          }
                          onCheckedChange={(checked) => {
                            if (checked) {
                              setSelectedRowIds(patientDetailedRows.map((r: any) => r.id));
                            } else {
                              setSelectedRowIds([]);
                            }
                          }}
                        />
                      </TableHead>
                      <TableHead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap">Competência</TableHead>
                      <TableHead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap">Sessão / Descrição</TableHead>
                      <TableHead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap">Profissional</TableHead>
                      <TableHead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap">Vencimento</TableHead>
                      <TableHead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap">Valor</TableHead>
                      <TableHead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap">Status</TableHead>
                      <TableHead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap">Pagamento</TableHead>
                      <TableHead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 whitespace-nowrap">Dias de Atraso</TableHead>
                      <TableHead className="w-[140px] text-right sticky top-0 z-20 bg-slate-100 dark:bg-slate-800">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {patientDetailedRows.map((row: any) => {
                      const daysDelayed = getDaysDelayed(row.fatura, row.vencimento);
                      const isSelected = selectedRowIds.includes(row.id);
                      return (
                        <TableRow key={row.id} className={isSelected ? "bg-muted/50" : ""}>
                          <TableCell className="w-12 text-center">
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={(checked) => {
                                if (checked) {
                                  setSelectedRowIds([...selectedRowIds, row.id]);
                                } else {
                                  setSelectedRowIds(selectedRowIds.filter((id) => id !== row.id));
                                }
                              }}
                            />
                          </TableCell>
                          <TableCell>
                            {row.competencia
                              ? format(new Date(row.competencia + "T12:00:00"), "MM/yyyy")
                              : "—"}
                          </TableCell>
                          <TableCell>
                            <div className="font-medium text-xs text-foreground break-words max-w-[320px] md:max-w-md">{row.descricao}</div>
                          </TableCell>
                          <TableCell>
                            {row.profissionalNome && row.profissionalNome !== "—" ? (
                              <Badge
                                variant="secondary"
                                className="text-[10px] px-1.5 py-0.5 font-medium whitespace-nowrap"
                              >
                                {row.profissionalNome}
                              </Badge>
                            ) : (
                              <span className="text-xs text-muted-foreground italic">—</span>
                            )}
                          </TableCell>
                          <TableCell>
                            {row.vencimento
                              ? format(new Date(row.vencimento + "T12:00:00"), "dd/MM/yyyy")
                              : "—"}
                          </TableCell>
                          <TableCell className="font-semibold">{brl(Number(row.valor))}</TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                row.status === "paga"
                                  ? "default"
                                  : row.status === "vencida" ||
                                      (row.status === "aberta" && daysDelayed > 0)
                                    ? "destructive"
                                    : row.status === "cancelada"
                                      ? "secondary"
                                      : "outline"
                              }
                              className={
                                row.status === "paga"
                                  ? "bg-emerald-500 hover:bg-emerald-600 text-white border-transparent"
                                  : row.status === "aberta" && daysDelayed > 0
                                    ? "bg-rose-500 hover:bg-rose-600 text-white border-transparent"
                                    : row.status === "aberta"
                                      ? "bg-sky-500 hover:bg-sky-600 text-white border-transparent"
                                      : ""
                              }
                            >
                              {row.status === "aberta" && daysDelayed > 0
                                ? "Vencida (Atrasada)"
                                : row.status === "aberta"
                                  ? "Em Aberto"
                                  : row.status === "paga"
                                    ? "Pago"
                                    : row.status === "vencida"
                                      ? "Vencida"
                                      : "Cancelada"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {row.status === "paga" ? (
                              <div className="space-y-0.5">
                                <div>
                                  {row.pago_em ? format(new Date(row.pago_em), "dd/MM/yyyy") : "—"}
                                </div>
                                <div className="font-semibold uppercase tracking-wider text-[10px] text-emerald-600 dark:text-emerald-400">
                                  {row.metodo || ""}
                                </div>
                              </div>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          <TableCell>
                            {row.status === "paga" ? (
                              daysDelayed > 0 ? (
                                <span className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                                  Pago com {daysDelayed}d de atraso
                                </span>
                              ) : (
                                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                                  <Check className="h-3 w-3" /> Pago em dia
                                </span>
                              )
                            ) : row.status === "cancelada" ? (
                              "—"
                            ) : row.vencimento ? (
                              daysDelayed > 0 ? (
                                <span className="text-xs text-rose-600 dark:text-rose-400 font-semibold flex items-center gap-1">
                                  <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {daysDelayed}{" "}
                                  dias de atraso
                                </span>
                              ) : (
                                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                                  <Clock className="h-3 w-3" /> No prazo
                                </span>
                              )
                            ) : (
                              <span className="text-xs text-muted-foreground italic">
                                Sem vencimento
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div
                              className="flex justify-end gap-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {row.status !== "paga" && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="Confirmar Pagamento"
                                  className="h-8 w-8 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
                                  onClick={() => {
                                    handleOpenConfirmPayment(row.fatura);
                                  }}
                                >
                                  <Check className="h-4 w-4" />
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Ver Detalhes / Sessões"
                                className="h-8 w-8 text-primary hover:text-primary-foreground hover:bg-primary/5"
                                onClick={() => handleOpenInvoiceDetails(row.fatura)}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Editar Cobrança"
                                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                onClick={() => handleOpenEdit(row.fatura, row.valor)}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title={row.isFaturaOnly ? "Excluir Cobrança" : "Excluir Sessão"}
                                    className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Excluir {row.isFaturaOnly ? "Cobrança" : "Sessão"}</AlertDialogTitle>
                                    <AlertDialogDescription>
                                      {row.isFaturaOnly
                                        ? "Tem certeza que deseja excluir esta cobrança manual? Esta ação não pode ser desfeita."
                                        : `Tem certeza que deseja excluir a sessão "${row.descricao}" desta cobrança? O valor da cobrança pai será recalculado automaticamente.`}
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                    <AlertDialogAction
                                      className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                                      onClick={() => {
                                        if (row.isFaturaOnly) {
                                          deleteFaturaMutation.mutate(row.faturaId);
                                        } else {
                                          deleteFaturaItemMutation.mutate(row.item.id);
                                        }
                                      }}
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
            )}

            {patientDetailedRows.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-muted/30 border border-border/60 rounded-lg text-xs text-muted-foreground mt-2">
                <span>
                  Total de cobranças listadas: <strong className="text-foreground">{patientDetailedRows.length}</strong> (
                  <strong className="text-foreground">{brl(patientDetailedRows.reduce((acc: number, r: any) => acc + (Number(r.valor) || 0), 0))}</strong>)
                </span>
                {selectedRowIds.length > 0 ? (
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <span>Selecionadas ({selectedRowIds.length}):</span>
                    <strong className="text-sm">{brl(selectedTotalValue)}</strong>
                  </span>
                ) : (
                  <span>Nenhuma fatura selecionada</span>
                )}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Modal de Edição de Data de Pagamento em Massa */}
      <Dialog
        open={batchEditPaymentDialog.open}
        onOpenChange={(open) =>
          setBatchEditPaymentDialog((prev) => ({ ...prev, open }))
        }
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Calendar className="h-5 w-5 text-emerald-600" />
              Editar Data de Pagamento em Massa
            </DialogTitle>
            <DialogDescription className="text-xs">
              Defina a data de pagamento para as{" "}
              <strong className="text-foreground">{selectedRowIds.length} faturas</strong> selecionadas de{" "}
              <strong className="text-foreground">{patientFaturasDialog.pacienteNome}</strong>.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!batchEditPaymentDialog.pago_em) {
                toast.error("Informe a data de pagamento.");
                return;
              }
              batchUpdatePaymentDateMutation.mutate(
                {
                  rows: selectedRows,
                  pago_em: batchEditPaymentDialog.pago_em,
                  metodo: batchEditPaymentDialog.metodo,
                  observacoes: batchEditPaymentDialog.observacoes,
                },
                {
                  onSuccess: () => {
                    setBatchEditPaymentDialog((prev) => ({ ...prev, open: false }));
                  },
                }
              );
            }}
            className="space-y-4 pt-2"
          >
            {/* Resumo da Seleção */}
            <div className="p-3 bg-muted/40 rounded-lg border border-border flex items-center justify-between">
              <div>
                <span className="text-xs text-muted-foreground block font-medium">
                  Faturas Selecionadas ({selectedRowIds.length})
                </span>
                <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                  {brl(selectedTotalValue)}
                </span>
              </div>
              <Badge variant="outline" className="text-xs px-2.5 py-1 font-semibold border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/20">
                Data Unificada
              </Badge>
            </div>

            {/* Campo Data de Pagamento */}
            <div className="space-y-1.5">
              <Label htmlFor="batchPagoEmInput" className="text-sm font-semibold">
                Nova Data de Pagamento *
              </Label>
              <Input
                id="batchPagoEmInput"
                type="date"
                required
                value={batchEditPaymentDialog.pago_em}
                onChange={(e) =>
                  setBatchEditPaymentDialog({
                    ...batchEditPaymentDialog,
                    pago_em: e.target.value,
                  })
                }
                className="text-sm font-medium"
              />
              <p className="text-[11px] text-muted-foreground">
                Todas as faturas selecionadas constarão como pagas exatamente nesta mesma data.
              </p>
            </div>

            {/* Campo Método de Pagamento */}
            <div className="space-y-1.5">
              <Label className="text-sm font-semibold">Forma de Pagamento</Label>
              <Select
                value={batchEditPaymentDialog.metodo}
                onValueChange={(val) =>
                  setBatchEditPaymentDialog({
                    ...batchEditPaymentDialog,
                    metodo: val,
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pix">PIX</SelectItem>
                  <SelectItem value="dinheiro">Dinheiro / Espécie</SelectItem>
                  <SelectItem value="cartao_debito">Cartão de Débito</SelectItem>
                  <SelectItem value="cartao_credito">Cartão de Crédito</SelectItem>
                  <SelectItem value="boleto">Boleto Bancário</SelectItem>
                  <SelectItem value="transferencia">Transferência Bancária</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Campo Observações Opcionais */}
            <div className="space-y-1.5">
              <Label className="text-sm font-semibold">Observações (Opcional)</Label>
              <Input
                placeholder="Ex: Quitação mensal confirmada"
                value={batchEditPaymentDialog.observacoes}
                onChange={(e) =>
                  setBatchEditPaymentDialog({
                    ...batchEditPaymentDialog,
                    observacoes: e.target.value,
                  })
                }
                className="text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setBatchEditPaymentDialog((prev) => ({ ...prev, open: false }))
                }
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={batchUpdatePaymentDateMutation.isPending}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1.5 cursor-pointer"
              >
                {batchUpdatePaymentDateMutation.isPending ? (
                  <>Atualizando...</>
                ) : (
                  <>
                    <Check className="h-4 w-4" /> Aplicar a {selectedRowIds.length} {selectedRowIds.length === 1 ? "Fatura" : "Faturas"}
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Detalhes da Cobrança Dialog */}
      <Dialog
        open={invoiceDetailsDialog.open}
        onOpenChange={(open) =>
          setInvoiceDetailsDialog({
            open,
            fatura: open ? invoiceDetailsDialog.fatura : null,
          })
        }
      >
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold flex items-center gap-2">
              <span>Detalhes da Cobrança</span>
              {activeDetailedFatura && (
                <Badge variant="outline" className="text-sm bg-primary/5">
                  {patientMap.get(activeDetailedFatura.paciente_id) || "—"}
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>

          {activeDetailedFatura && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 py-4">
              {/* Left Column: General Info Form */}
              <div className="lg:col-span-5 space-y-4 border-r border-border/60 pr-0 lg:pr-6">
                <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                  Informações Gerais
                </h3>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    editFaturaMutation.mutate({
                      id: activeDetailedFatura.id,
                      competencia: detailsFaturaForm.competencia,
                      vencimento: detailsFaturaForm.vencimento ? detailsFaturaForm.vencimento : null,
                      valor: Number(activeDetailedFatura.valor) || 0,
                      status: detailsFaturaForm.status,
                      pago_em: detailsFaturaForm.status === "paga" && detailsFaturaForm.pago_em ? detailsFaturaForm.pago_em : null,
                      metodo: detailsFaturaForm.status === "paga" ? detailsFaturaForm.metodo : null,
                      observacoes: detailsFaturaForm.observacoes,
                      profissional_id: detailsFaturaForm.profissional_id || null,
                      especialidade: detailsFaturaForm.especialidade || null,
                    });
                  }}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Mês de Competência</Label>
                      <Input
                        type="month"
                        required
                        value={detailsFaturaForm.competencia ? detailsFaturaForm.competencia.substring(0, 7) : ""}
                        onChange={(e) =>
                          setDetailsFaturaForm({
                            ...detailsFaturaForm,
                            competencia: e.target.value ? e.target.value + "-01" : "",
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Vencimento</Label>
                      <Input
                        type="date"
                        value={detailsFaturaForm.vencimento}
                        onChange={(e) =>
                          setDetailsFaturaForm({
                            ...detailsFaturaForm,
                            vencimento: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Profissional Principal</Label>
                      <Select
                        value={detailsFaturaForm.profissional_id || "none"}
                        onValueChange={(val) => {
                          const pId = val === "none" ? "" : val;
                          const prof = (profissionais || []).find((p: any) => p.id === pId);
                          const specs = prof?.especialidade
                            ? prof.especialidade.split(",").map((s: string) => s.trim()).filter(Boolean)
                            : [];
                          const currentSpec = detailsFaturaForm.especialidade;
                          const nextSpec = specs.includes(currentSpec)
                            ? currentSpec
                            : (specs.length > 0 ? specs[0] : "");
                          setDetailsFaturaForm({
                            ...detailsFaturaForm,
                            profissional_id: pId,
                            especialidade: nextSpec,
                          });
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Nenhum</SelectItem>
                          {(profissionais || [])
                            .filter((p: any) => {
                              if (p.id === detailsFaturaForm.profissional_id) return true;
                              const comp = detailsFaturaForm.competencia || inicio;
                              return isProfActiveInPeriod(p, comp, comp);
                            })
                            .map((p: any) => (
                              <SelectItem key={p.id} value={p.id}>
                                {p.nome}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Especialidade Principal</Label>
                      <Select
                        value={detailsFaturaForm.especialidade || "none"}
                        onValueChange={(val) =>
                          setDetailsFaturaForm({
                            ...detailsFaturaForm,
                            especialidade: val === "none" ? "" : val,
                          })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Nenhuma</SelectItem>
                          {detailsAvailableSpecialties.map((spec: string) => (
                            <SelectItem key={spec} value={spec}>
                              {spec}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Status</Label>
                    <Select
                      value={detailsFaturaForm.status}
                      onValueChange={(val) =>
                        setDetailsFaturaForm((prev) => ({
                          ...prev,
                          status: val,
                          pago_em: val === "paga" && !prev.pago_em ? format(new Date(), "yyyy-MM-dd") : prev.pago_em,
                        }))
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="aberta">Em Aberto</SelectItem>
                        <SelectItem value="paga">Pago</SelectItem>
                        <SelectItem value="vencida">Vencida</SelectItem>
                        <SelectItem value="cancelada">Cancelada</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {detailsFaturaForm.status === "paga" && (
                    <div className="grid grid-cols-2 gap-4 animate-in fade-in duration-200">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Data do Pagamento</Label>
                        <Input
                          type="date"
                          required
                          value={detailsFaturaForm.pago_em || format(new Date(), "yyyy-MM-dd")}
                          onChange={(e) =>
                            setDetailsFaturaForm({ ...detailsFaturaForm, pago_em: e.target.value })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Método</Label>
                        <Select
                          value={detailsFaturaForm.metodo || "pix"}
                          onValueChange={(val) =>
                            setDetailsFaturaForm({ ...detailsFaturaForm, metodo: val })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="pix">PIX</SelectItem>
                            <SelectItem value="dinheiro">Dinheiro</SelectItem>
                            <SelectItem value="cartao_credito">Cartão de Crédito</SelectItem>
                            <SelectItem value="cartao_debito">Cartão de Débito</SelectItem>
                            <SelectItem value="transferencia">Transferência Bancária</SelectItem>
                            <SelectItem value="boleto">Boleto</SelectItem>
                            <SelectItem value="convenio">Convênio</SelectItem>
                            <SelectItem value="outro">Outro</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Observações</Label>
                    <Textarea
                      placeholder="Observações da cobrança..."
                      rows={2}
                      value={detailsFaturaForm.observacoes}
                      onChange={(e) =>
                        setDetailsFaturaForm({ ...detailsFaturaForm, observacoes: e.target.value })
                      }
                    />
                  </div>

                  <Button
                    type="submit"
                    className="w-full font-semibold"
                    disabled={editFaturaMutation.isPending}
                  >
                    {editFaturaMutation.isPending ? "Salvando..." : "Salvar Informações Gerais"}
                  </Button>
                </form>
              </div>

              {/* Right Column: Sessions List, Edit and Add */}
              <div className="lg:col-span-7 space-y-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between border-b border-border pb-3 mb-4">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
                      Sessões e Itens Faturados
                    </h3>
                    <div className="text-right">
                      <span className="text-xs text-muted-foreground block font-semibold uppercase">
                        Valor Total
                      </span>
                      <span className="text-2xl font-bold text-primary">
                        {brl(Number(isApoioSpec(activeDetailedFatura?.especialidade) ? getApoioFaturaValor(activeDetailedFatura) : activeDetailedFatura?.valor) || 0)}
                      </span>
                    </div>
                  </div>

                  {/* Sessions Table */}
                  <div className="border border-border rounded-lg overflow-hidden bg-card/50">
                    <Table>
                      <TableHeader className="bg-muted/40 font-semibold">
                        <TableRow>
                          <TableHead>Descrição da Sessão</TableHead>
                          <TableHead className="w-[120px]">Valor (R$)</TableHead>
                          <TableHead className="w-[130px]">Status</TableHead>
                          <TableHead className="w-[100px] text-right">Ações</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(() => {
                          let items = (faturaItens || []).filter((item: any) => item.fatura_id === activeDetailedFatura?.id);
                          if (isApoioSpec(activeDetailedFatura?.especialidade)) {
                            items = items.filter((item: any) => !item.agendamento_id);
                          }
                          const sortedItems = items.sort((a: any, b: any) => {
                            const dateA = a.agendamento_id ? agendamentoDateMap.get(a.agendamento_id) : null;
                            const dateB = b.agendamento_id ? agendamentoDateMap.get(b.agendamento_id) : null;
                            if (dateA && dateB) {
                              return new Date(dateA).getTime() - new Date(dateB).getTime();
                            }
                            return (a.descricao || "").localeCompare(b.descricao || "");
                          });
                          if (sortedItems.length === 0) {
                            return (
                              <TableRow>
                                <TableCell colSpan={4} className="text-center py-6 text-xs text-muted-foreground italic">
                                  Nenhuma sessão faturada vinculada. A cobrança é manual ou está sem itens.
                                </TableCell>
                              </TableRow>
                            );
                          }
                          return sortedItems.map((item: any) => {
                            const isEditing = editingItemId === item.id;
                            const appStatus = item.agendamento_id ? agendamentoStatusMap.get(item.agendamento_id) : null;
                            return (
                              <TableRow key={item.id} className="hover:bg-muted/10">
                                <TableCell>
                                  {isEditing ? (
                                    <Input
                                      value={editingItemDesc}
                                      onChange={(e) => setEditingItemDesc(e.target.value)}
                                      className="h-8 text-xs"
                                    />
                                  ) : (
                                    <span className="text-xs font-semibold text-foreground bg-muted/60 px-1.5 py-0.5 rounded border border-border/50">
                                      {item.descricao}
                                    </span>
                                  )}
                                </TableCell>
                                <TableCell>
                                  {isEditing ? (
                                    <Input
                                      value={editingItemVal}
                                      onChange={(e) => setEditingItemVal(e.target.value)}
                                      placeholder="0.00"
                                      className="h-8 text-xs font-semibold"
                                    />
                                  ) : (
                                    <span className="text-xs font-semibold text-foreground">
                                      {brl(Number(item.total) || 0)}
                                    </span>
                                  )}
                                </TableCell>
                                <TableCell>
                                  {isEditing && item.agendamento_id ? (
                                    <Select
                                      value={editingItemStatus}
                                      onValueChange={setEditingItemStatus}
                                    >
                                      <SelectTrigger className="h-8 text-xs">
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="realizado">Realizado</SelectItem>
                                        <SelectItem value="pago">Pago</SelectItem>
                                        <SelectItem value="falta">Falta</SelectItem>
                                        <SelectItem value="confirmado">Confirmado</SelectItem>
                                      </SelectContent>
                                    </Select>
                                  ) : item.agendamento_id ? (
                                    <Badge
                                      variant={
                                        appStatus === "pago"
                                          ? "default"
                                          : appStatus === "falta"
                                            ? "destructive"
                                            : "outline"
                                      }
                                      className={
                                        appStatus === "pago"
                                          ? "bg-emerald-500 hover:bg-emerald-600 text-white border-transparent text-[10px] px-1.5 py-0.5"
                                          : appStatus === "realizado"
                                            ? "bg-sky-500 hover:bg-sky-600 text-white border-transparent text-[10px] px-1.5 py-0.5"
                                            : appStatus === "falta"
                                              ? "bg-rose-500 hover:bg-rose-600 text-white border-transparent text-[10px] px-1.5 py-0.5"
                                              : "text-[10px] px-1.5 py-0.5"
                                      }
                                    >
                                      {appStatus === "pago"
                                        ? "Pago"
                                        : appStatus === "realizado"
                                          ? "Realizado"
                                          : appStatus === "falta"
                                            ? "Falta"
                                            : appStatus || "—"}
                                    </Badge>
                                  ) : (
                                    <span className="text-xs text-muted-foreground italic">Manual</span>
                                  )}
                                </TableCell>
                                <TableCell className="text-right">
                                  <div className="flex justify-end gap-1">
                                    {isEditing ? (
                                      <>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-7 w-7 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                                          onClick={async () => {
                                            const val = parseFloat(editingItemVal.replace(",", "."));
                                            if (isNaN(val) || val < 0) {
                                              toast.error("Valor inválido.");
                                              return;
                                            }
                                            if (!editingItemDesc.trim()) {
                                              toast.error("Descrição é obrigatória.");
                                              return;
                                            }
                                            try {
                                              if (item.agendamento_id && editingItemStatus && editingItemStatus !== appStatus) {
                                                await updateAppointmentStatusMutation.mutateAsync({
                                                  id: item.agendamento_id,
                                                  status: editingItemStatus,
                                                });
                                              }
                                              await editFaturaItemMutation.mutateAsync({
                                                id: item.id,
                                                descricao: editingItemDesc,
                                                valor_unitario: val,
                                              });
                                              setEditingItemId(null);
                                            } catch (err) {
                                              // Handled by query mutation onError
                                            }
                                          }}
                                          disabled={editFaturaItemMutation.isPending || updateAppointmentStatusMutation.isPending}
                                        >
                                          <Check className="h-4 w-4" />
                                        </Button>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                          onClick={() => setEditingItemId(null)}
                                        >
                                          <X className="h-4 w-4" />
                                        </Button>
                                      </>
                                    ) : (
                                      <>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                          onClick={() => {
                                            setEditingItemId(item.id);
                                            setEditingItemDesc(item.descricao || "");
                                            setEditingItemVal(String(item.valor_unitario || item.total || 0));
                                            setEditingItemStatus(appStatus || "");
                                          }}
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                        </Button>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                          onClick={() => {
                                            if (
                                              confirm(
                                                `Tem certeza que deseja excluir a sessão "${item.descricao}" desta cobrança?`
                                              )
                                            ) {
                                              deleteFaturaItemMutation.mutate(item.id);
                                            }
                                          }}
                                          disabled={deleteFaturaItemMutation.isPending}
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                      </>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                            );
                          });
                        })()}
                      </TableBody>
                    </Table>
                  </div>
                </div>

                {/* Add Session Form */}
                <div className="border border-border/80 bg-muted/20 p-3 rounded-lg space-y-2 mt-4">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Adicionar Sessão / Item Manual
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <div className="sm:col-span-8">
                      <Input
                        placeholder="Ex: Psicoterapia - 24/06/2026 16:00"
                        value={newItemDesc}
                        onChange={(e) => setNewItemDesc(e.target.value)}
                        className="h-9 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <Input
                        placeholder="0.00"
                        value={newItemVal}
                        onChange={(e) => setNewItemVal(e.target.value)}
                        className="h-9 text-xs font-semibold"
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <Button
                        type="button"
                        size="icon"
                        className="h-9 w-full sm:w-9"
                        onClick={() => {
                          const val = parseFloat(newItemVal.replace(",", "."));
                          if (isNaN(val) || val < 0) {
                            toast.error("Valor inválido.");
                            return;
                          }
                          if (!newItemDesc.trim()) {
                            toast.error("Descrição é obrigatória.");
                            return;
                          }
                          createFaturaItemMutation.mutate({
                            fatura_id: activeDetailedFatura.id,
                            descricao: newItemDesc,
                            valor_unitario: val,
                          }, {
                            onSuccess: () => {
                              setNewItemDesc("");
                              setNewItemVal("");
                            }
                          });
                        }}
                        disabled={createFaturaItemMutation.isPending}
                      >
                        <Plus className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                  {detectedDetailsDiscount && (
                    <div className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold mt-1 animate-in fade-in duration-200">
                      🏷️ Desconto de paciente aplicado: {brl(Number(detectedDetailsDiscount.valor_sessao || 0))}
                    </div>
                  )}
                  {detectedDetailsSpecialtyRate && (
                    <div className="text-[10px] text-sky-600 dark:text-sky-400 font-semibold mt-1 animate-in fade-in duration-200">
                      ⭐ Valor padrão da especialidade: {brl(Number(detectedDetailsSpecialtyRate.valor_sessao || 0))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Central de Comprovantes de Pagamento Dialog */}
      <ComprovantesPagamentoDialog
        open={comprovantesModalOpen}
        onOpenChange={setComprovantesModalOpen}
        pacientes={pacientes}
        faturas={faturas}
        initialPacienteId={comprovantesPatientId}
      />

      {/* WhatsApp Cobrança com Aprendizado e Menções Dialog */}
      <WhatsAppCobrancaDialog
        open={whatsAppModal.open}
        onOpenChange={(open) => setWhatsAppModal((prev) => ({ ...prev, open }))}
        patientId={whatsAppModal.patientId}
        patientName={whatsAppModal.patientName}
        totalPendente={whatsAppModal.totalPendente}
        responsaveis={responsaveisMap.get(whatsAppModal.patientId) || []}
        mesRef={(() => {
          const months = [
            "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
            "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
          ];
          const monthIndex = inicio ? parseInt(inicio.split("-")[1], 10) - 1 : -1;
          return months[monthIndex] || "";
        })()}
        summaryText={getPatientSummaryText(whatsAppModal.patientId)}
        defaultPix="54.747.611/0001-27"
        clinicaNome="Espaço Multi"
      />
      {/* Relatório de Receita Recebida por Forma de Pagamento */}
      <ReceitaRecebidaReportDialog
        open={receitaReportOpen}
        onOpenChange={setReceitaReportOpen}
        inicio={inicio}
        fim={fim}
        items={receitaRecebidaItems}
      />
    </div>
  );
}

function DiretoriaPage() {
  const { loading } = useAuth();
  const [unlocked, setUnlocked] = useState(() => {
    if (typeof window !== "undefined") {
      return window.sessionStorage.getItem("diretoria_unlocked") === "true";
    }
    return false;
  });

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center text-muted-foreground">
        Carregando...
      </div>
    );
  }

  if (!unlocked) {
    return (
      <PasswordGate
        onUnlock={() => {
          setUnlocked(true);
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem("diretoria_unlocked", "true");
          }
        }}
      />
    );
  }

  return <DiretoriaPageContent />;
}
