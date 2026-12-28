import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  CheckCircle2,
  Calendar,
  Users,
  FileText,
  Plus,
  Search,
  Pencil,
  Trash2,
  Check,
  Clock,
  AlertTriangle,
  Undo2,
  TrendingUp,
  Settings,
  Activity,
  Eye,
  Download,
  Printer,
  UserCheck,
  Loader2,
  Info as InfoIcon,
  Sparkles,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { GrupoNotasFiscaisDialog } from "@/components/GrupoNotasFiscaisDialog";
import { BatchEditRelatoriosDialog } from "@/components/BatchEditRelatoriosDialog";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend as RechartsLegend,
} from "recharts";
import { format, startOfMonth, endOfMonth, differenceInDays, addDays, parseISO, isAfter, subMonths } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { formatCPF, encodeEnderecoToObs } from "@/components/PacienteFormDialog";
import { PlanoAbaDialog } from "@/components/PlanoAbaDialog";
import { cn, isProfissionalAdmin } from "@/lib/utils";

// Helper to split compound responsible names (e.g. "Thaís Pereira Amorim e Paulo Cruz Ferreira") into individual persons
export function splitResponsibleNames(name: string): string[] {
  if (!name) return [];
  const parts = name.split(/\s+(?:e|\/|&|\+|e\/ou)\s+/i);
  return parts
    .map((p) => p.replace(/^(?:mãe|pai|responsável|resp\.?|avó|avô|tio|tia)\s*:\s*/i, "").trim())
    .filter((p) => p.length > 1);
}

export const Route = createFileRoute("/_app/relatorios")({
  component: RelatoriosPage,
});

function RelatoriosPage() {
  const qc = useQueryClient();
  const today = new Date();
  const isInitialEditRef = useRef<boolean>(false);
  const initialEditMonthsRef = useRef<string>("");

  // 1. Existing general metrics state
  const [inicio, setInicio] = useState(format(startOfMonth(today), "yyyy-MM-dd"));
  const [fim, setFim] = useState(format(endOfMonth(today), "yyyy-MM-dd"));

  // 2. Report control state
  const [activeTab, setActiveTab] = useState("metricas");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"todos" | "pendente" | "atrasado" | "entregue">("todos");
  const [refMonthFilter, setRefMonthFilter] = useState<string>("todos");
  
  // Dialog form state
  const [dialogOpen, setDialogOpen] = useState(false);
  const [manageTypesOpen, setManageTypesOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<any>(null);
  
  // Custom document types state
  const [newTypeName, setNewTypeName] = useState("");
  const [editingTypeId, setEditingTypeId] = useState("");
  const [editingTypeName, setEditingTypeName] = useState("");

  // 3. Accountant communication and recurring invoices state
  const [accountantDialogOpen, setAccountantDialogOpen] = useState(false);
  const [accountantFilterMonth, setAccountantFilterMonth] = useState<string>("");
  const [accountantSelectedIds, setAccountantSelectedIds] = useState<Record<string, boolean>>({});
  const [grupoNfDialogOpen, setGrupoNfDialogOpen] = useState(false);
  const [manterNoGrupoNf, setManterNoGrupoNf] = useState(false);
  const [accountantPhone, setAccountantPhone] = useState(() => {
    if (typeof window !== "undefined") {
      return window.localStorage.getItem("telefone_contador") || "";
    }
    return "";
  });

  // 4. Batch selection and batch edit state
  const [selectedRequestIds, setSelectedRequestIds] = useState<string[]>([]);
  const [batchEditDialogOpen, setBatchEditDialogOpen] = useState(false);
  const [isBatchUpdating, setIsBatchUpdating] = useState(false);

  const [formData, setFormData] = useState({
    id: "",
    paciente_id: "",
    responsavel_id: "",
    responsavel_nome: "",
    responsavel_cpf: "",
    responsavel_email: "",
    responsavel_endereco: "",
    profissional_id: "",
    tipo_documento_id: "",
    meses_referencia: [format(new Date(), "yyyy-MM")] as string[],
    data_solicitacao: format(new Date(), "yyyy-MM-dd"),
    data_limite: format(addDays(new Date(), 10), "yyyy-MM-dd"),
    data_entrega: "",
    observacoes: "",
    valor_total: "",
    especialidades: "",
  });

  const [isCalculatingTotal, setIsCalculatingTotal] = useState(false);
  const [calculationSummary, setCalculationSummary] = useState("");

  // Queries
  const { data: agendamentos = [] } = useQuery({
    queryKey: ["rel-agendamentos", inicio, fim],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agendamentos")
        .select("id, status, data_inicio, profissional:profissionais(nome)")
        .gte("data_inicio", `${inicio}T00:00:00`)
        .lte("data_inicio", `${fim}T23:59:59`);
      if (error) throw error;
      return data as any[];
    },
  });

  const { data: pacientesAtivos = 0 } = useQuery({
    queryKey: ["rel-pacientes-ativos"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("pacientes")
        .select("*", { count: "exact", head: true })
        .eq("status", "ativo");
      if (error) throw error;
      return count ?? 0;
    },
  });

  // Fetch report requests with fallback handling
  const { data: reportRequests = [] } = useQuery({
    queryKey: ["controle-relatorios"],
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from("controle_relatorios")
          .select("*, paciente:pacientes(nome), profissional:profissionais(nome, telefone), tipo_documento:tipos_documento(nome)")
          .order("data_solicitacao", { ascending: false });
        if (error) {
          console.warn("Table controle_relatorios may not exist yet:", error.message);
          return [];
        }
        return data ?? [];
      } catch (err) {
        console.error(err);
        return [];
      }
    },
  });

  // Fetch active patients list
  const { data: activePatients = [] } = useQuery({
    queryKey: ["active-patients-list"],
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from("pacientes")
          .select("id, nome, cids_secundarios, cpf, endereco, valor_mensal, observacoes, apoio_frequencia, apoio_valor_personalizado")
          .eq("status", "ativo")
          .order("nome");
        if (error) {
          const { data: fbData, error: fbErr } = await supabase
            .from("pacientes")
            .select("id, nome, cids_secundarios, cpf, valor_mensal, observacoes, apoio_frequencia, apoio_valor_personalizado")
            .eq("status", "ativo")
            .order("nome");
          if (fbErr) throw fbErr;
          return fbData ?? [];
        }
        return data ?? [];
      } catch (err) {
        console.warn("Aviso ao buscar pacientes:", err);
        return [];
      }
    },
  });

  // Fetch responsibles list for auto-suggestion
  const { data: responsaveis = [] } = useQuery({
    queryKey: ["responsaveis-all"],
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from("responsaveis")
          .select("id, paciente_id, nome, parentesco, telefone, cpf, email, endereco, created_at")
          .order("created_at", { ascending: true });
        if (error) {
          const { data: fbData, error: fbErr } = await supabase
            .from("responsaveis")
            .select("id, paciente_id, nome, parentesco, telefone, email, created_at")
            .order("created_at", { ascending: true });
          if (fbErr) throw fbErr;
          return fbData ?? [];
        }
        return data ?? [];
      } catch (err) {
        console.warn("Aviso ao buscar responsaveis:", err);
        return [];
      }
    },
  });

  // Fetch all active professionals for assignment
  const { data: activeProfessionals = [] } = useQuery({
    queryKey: ["active-professionals-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profissionais")
        .select("id, nome, telefone, valores_config, ativo")
        .order("nome");
      if (error) throw error;
      return (data ?? []).filter((p: any) => !isProfissionalAdmin(p));
    },
  });

  // Fetch patient-professional links
  const { data: pacienteProfissionais = [] } = useQuery({
    queryKey: ["paciente-profissional-all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("paciente_profissional")
        .select("paciente_id, profissional_id, profissionais(id, nome, telefone)");
      if (error) throw error;
      return data ?? [];
    },
  });

  // Fetch all document types with fallback
  const { data: tiposDocumento = [] } = useQuery({
    queryKey: ["tipos-documento"],
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from("tipos_documento")
          .select("*")
          .order("nome");
        if (error) {
          console.warn("Table tipos_documento may not exist yet:", error.message);
          return [];
        }
        return data ?? [];
      } catch (err) {
        console.error(err);
        return [];
      }
    },
  });

  // Computed requests list with dynamic status calculation
  const computedRequests = useMemo(() => {
    const todayStr = format(new Date(), "yyyy-MM-dd");
    const todayParsed = parseISO(todayStr);

    return reportRequests.map((req: any) => {
      const dataLimite = parseISO(req.data_limite);
      const entregue = !!req.data_entrega;
      
      let status: "entregue" | "atrasado" | "pendente" = "pendente";
      let diasRestantes = 0;
      let diasAtraso = 0;

      if (entregue) {
        status = "entregue";
        const dataEntrega = parseISO(req.data_entrega);
        if (isAfter(dataEntrega, dataLimite)) {
          diasAtraso = differenceInDays(dataEntrega, dataLimite);
        }
      } else {
        if (isAfter(todayParsed, dataLimite)) {
          status = "atrasado";
          diasAtraso = differenceInDays(todayParsed, dataLimite);
        } else {
          status = "pendente";
          diasRestantes = differenceInDays(dataLimite, todayParsed);
        }
      }

      return {
        ...req,
        statusLabel: status,
        diasRestantes,
        diasAtraso,
      };
    });
  }, [reportRequests]);

  // General metrics calculations
  const stats = useMemo(() => {
    const total = agendamentos.length;
    const realizados = agendamentos.filter((a) => a.status === "realizado").length;
    const cancelados = agendamentos.filter((a) => a.status === "cancelado").length;
    const taxa = total > 0 ? Math.round((realizados / total) * 100) : 0;

    const porProfissional: Record<string, number> = {};
    agendamentos.forEach((a) => {
      const nome = a.profissional?.nome ?? "—";
      porProfissional[nome] = (porProfissional[nome] ?? 0) + 1;
    });
    const ranking = Object.entries(porProfissional).sort((a, b) => b[1] - a[1]);

    return { total, realizados, cancelados, taxa, ranking };
  }, [agendamentos]);

  // Report status stats summary
  const reportStats = useMemo(() => {
    const total = computedRequests.length;
    const entregues = computedRequests.filter((r) => r.statusLabel === "entregue").length;
    const atrasados = computedRequests.filter((r) => r.statusLabel === "atrasado").length;
    const pendentes = computedRequests.filter((r) => r.statusLabel === "pendente").length;
    return { total, entregues, atrasados, pendentes };
  }, [computedRequests]);

  // Extrai meses de referência (YYYY-MM) de meses_referencia ou observacoes ([Mês de Referência: YYYY-MM])
  const extractInvoiceRefMonths = (req: any): string[] => {
    const rawList: string[] = [];
    if (typeof req?.meses_referencia === "string" && req.meses_referencia.trim()) {
      req.meses_referencia.split(",").forEach((m: string) => {
        const t = m.trim();
        if (/^\d{4}-\d{2}$/.test(t)) rawList.push(t);
      });
    }
    const obs = typeof req?.observacoes === "string" ? req.observacoes : "";
    if (obs) {
      const tagRegex = /\[M[eê]s(?:es)?\s+de\s+Refer[eê]ncia:\s*([^\]]+)\]/gi;
      let match: RegExpExecArray | null;
      while ((match = tagRegex.exec(obs)) !== null) {
        const inner = match[1] || "";
        const ymMatches = inner.match(/\d{4}-\d{2}/g);
        if (ymMatches) rawList.push(...ymMatches);
      }
    }
    return Array.from(new Set(rawList));
  };

  const formatRefMonthShort = (ym: string): string => {
    try {
      const d = parseISO(`${ym}-01`);
      const label = format(d, "MMM/yyyy", { locale: ptBR });
      return label.charAt(0).toUpperCase() + label.slice(1);
    } catch {
      return ym;
    }
  };

  // Filter and search logic
  const filteredRequests = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return computedRequests.filter((req) => {
      const pacienteNome = req.paciente?.nome || "";
      const responsavelNome = req.responsavel_nome || "";
      const profissionalNome = req.profissional?.nome || "";
      const tipoNome = req.tipo_documento?.nome || "Relatório de Evolução";
      const refMonths = extractInvoiceRefMonths(req);
      const refMonthsText = refMonths.map((m) => `${m} ${formatRefMonthShort(m)}`).join(" ").toLowerCase();

      const matchesSearch =
        !q ||
        pacienteNome.toLowerCase().includes(q) ||
        responsavelNome.toLowerCase().includes(q) ||
        profissionalNome.toLowerCase().includes(q) ||
        tipoNome.toLowerCase().includes(q) ||
        refMonthsText.includes(q);

      const matchesStatus = statusFilter === "todos" || req.statusLabel === statusFilter;

      const matchesRefMonth =
        refMonthFilter === "todos" ||
        refMonths.includes(refMonthFilter) ||
        (refMonths.length === 0 && (req.data_solicitacao || "").substring(0, 7) === refMonthFilter);

      return matchesSearch && matchesStatus && matchesRefMonth;
    });
  }, [computedRequests, searchQuery, statusFilter, refMonthFilter]);

  // Selected patient data and registration links
  const selectedPatientData = useMemo(() => {
    if (!formData.paciente_id) return null;
    return activePatients.find((p: any) => p.id === formData.paciente_id) || null;
  }, [formData.paciente_id, activePatients]);

  // Suggested elements
  const suggestedResponsibles = useMemo(() => {
    if (!formData.paciente_id) return [];
    const rawResps = responsaveis.filter((r: any) => r.paciente_id === formData.paciente_id);
    const result: any[] = [];
    rawResps.forEach((r: any) => {
      const splitNames = splitResponsibleNames(r.nome);
      if (splitNames.length > 1) {
        splitNames.forEach((sName: string, idx: number) => {
          result.push({
            ...r,
            id: `${r.id}_${idx}`,
            rawId: r.id,
            nome: sName,
            cpf: idx === 0 ? r.cpf : null,
          });
        });
      } else {
        result.push({
          ...r,
          rawId: r.id,
        });
      }
    });
    return result;
  }, [formData.paciente_id, responsaveis]);

  const isResponsavelFromCadastro = useMemo(() => {
    if (!formData.paciente_id || !formData.responsavel_nome) return false;
    return suggestedResponsibles.some(
      (r: any) => r.nome?.trim().toLowerCase() === formData.responsavel_nome.trim().toLowerCase()
    );
  }, [formData.paciente_id, formData.responsavel_nome, suggestedResponsibles]);

  const isCpfFromCadastro = useMemo(() => {
    if (!selectedPatientData?.cpf || !formData.responsavel_cpf) return false;
    const cleanPatientCpf = selectedPatientData.cpf.replace(/\D/g, "");
    const cleanFormCpf = formData.responsavel_cpf.replace(/\D/g, "");
    return cleanPatientCpf === cleanFormCpf && cleanPatientCpf.length > 0;
  }, [selectedPatientData, formData.responsavel_cpf]);

  const suggestedProfessionals = useMemo(() => {
    if (!formData.paciente_id) return [];
    return pacienteProfissionais
      .filter((pp: any) => pp.paciente_id === formData.paciente_id)
      .map((pp: any) => pp.profissionais);
  }, [formData.paciente_id, pacienteProfissionais]);

  // Tipo de documento selecionado e se é Nota Fiscal
  const selectedTipoDoc = useMemo(() => {
    return tiposDocumento.find((t: any) => t.id === formData.tipo_documento_id);
  }, [tiposDocumento, formData.tipo_documento_id]);

  const isTipoNotaFiscal = useMemo(() => {
    if (!selectedTipoDoc?.nome) return false;
    return selectedTipoDoc.nome.toLowerCase().includes("nota fiscal");
  }, [selectedTipoDoc]);

  // Lista dos últimos 12 meses para seleção de Nota Fiscal
  const availableMonths = useMemo(() => {
    const months: { value: string; label: string; yearMonth: string }[] = [];
    const now = new Date();
    for (let i = 0; i < 12; i++) {
      const d = subMonths(now, i);
      const value = format(d, "yyyy-MM");
      const label = format(d, "MMM/yy", { locale: ptBR });
      const fullLabel = format(d, "MMMM 'de' yyyy", { locale: ptBR });
      months.push({
        value,
        label: label.charAt(0).toUpperCase() + label.slice(1),
        yearMonth: fullLabel.charAt(0).toUpperCase() + fullLabel.slice(1),
      });
    }
    return months;
  }, []);

  // Atalhos de seleção de meses
  const selectMonthPreset = (preset: "current" | "previous" | "last2" | "last3") => {
    const now = new Date();
    const current = format(now, "yyyy-MM");
    const prev = format(subMonths(now, 1), "yyyy-MM");
    const prev2 = format(subMonths(now, 2), "yyyy-MM");
    const prev3 = format(subMonths(now, 3), "yyyy-MM");

    let months: string[] = [];
    if (preset === "current") months = [current];
    else if (preset === "previous") months = [prev];
    else if (preset === "last2") months = [prev2, prev];
    else if (preset === "last3") months = [prev3, prev2, prev];

    setFormData((prevForm) => ({ ...prevForm, meses_referencia: months }));
  };

  const toggleMonth = (monthVal: string) => {
    setFormData((prev) => {
      const currentList = prev.meses_referencia || [];
      const exists = currentList.includes(monthVal);
      const nextMonths = exists
        ? currentList.filter((m) => m !== monthVal)
        : [...currentList, monthVal].sort();
      return { ...prev, meses_referencia: nextMonths };
    });
  };

  // Especialidades que o paciente frequenta (consultas anteriores + cadastro)
  const { data: patientConsultationSpecialties = [] } = useQuery({
    queryKey: ["patient-consultation-specialties", formData.paciente_id],
    queryFn: async () => {
      if (!formData.paciente_id) return [];
      const pac = activePatients.find((p: any) => p.id === formData.paciente_id);
      const fromPac = Array.isArray(pac?.cids_secundarios) ? pac.cids_secundarios : [];

      const { data: ags } = await supabase
        .from("agendamentos")
        .select("servicos(nome), profissionais(especialidade)")
        .eq("paciente_id", formData.paciente_id)
        .neq("status", "cancelado")
        .limit(100);

      const fromAgs: string[] = [];
      ags?.forEach((a: any) => {
        if (a.servicos?.nome) fromAgs.push(a.servicos.nome);
        if (a.profissionais?.especialidade) {
          a.profissionais.especialidade.split(",").forEach((s: string) => fromAgs.push(s.trim()));
        }
      });

      return Array.from(new Set([...fromPac, ...fromAgs])).filter(Boolean);
    },
    enabled: !!formData.paciente_id,
  });

  const handleToggleSpecialty = (spec: string) => {
    setFormData((prev) => {
      const current = prev.especialidades
        ? prev.especialidades.split(",").map((s) => s.trim()).filter(Boolean)
        : [];
      const exists = current.some((s) => s.toLowerCase() === spec.toLowerCase());
      const next = exists
        ? current.filter((s) => s.toLowerCase() !== spec.toLowerCase())
        : [...current, spec];
      return { ...prev, especialidades: next.join(", ") };
    });
  };

  // Mês alvo para checagem de profissionais ativos
  const targetPeriodMonth = useMemo(() => {
    if (isTipoNotaFiscal && formData.meses_referencia.length > 0) {
      return formData.meses_referencia[formData.meses_referencia.length - 1];
    }
    return formData.data_solicitacao ? formData.data_solicitacao.substring(0, 7) : format(new Date(), "yyyy-MM");
  }, [isTipoNotaFiscal, formData.meses_referencia, formData.data_solicitacao]);

  const activeProfsForPeriod = useMemo(() => {
    return activeProfessionals.filter((p: any) => {
      if (p.id === formData.profissional_id) return true;
      if (p.ativo) return true;
      const config = p.valores_config as any;
      if (config?.ativo_ate) {
        return targetPeriodMonth <= config.ativo_ate;
      }
      return false;
    });
  }, [activeProfessionals, formData.profissional_id, targetPeriodMonth]);

  // Escolher um dos responsáveis cadastrados do paciente
  const handlePickResponsible = (resp: any) => {
    const patientCpf = selectedPatientData?.cpf ? formatCPF(selectedPatientData.cpf) : "";
    const respCpf = resp.cpf ? formatCPF(resp.cpf) : patientCpf;
    const respEmail = resp.email || "";
    const respEndereco = resp.endereco || (selectedPatientData as any)?.endereco || "";

    setFormData((prev) => ({
      ...prev,
      responsavel_id: resp.rawId || resp.id,
      responsavel_nome: resp.nome,
      responsavel_cpf: respCpf,
      responsavel_email: respEmail,
      responsavel_endereco: respEndereco,
    }));
  };

  // Handler when selecting patient in dropdown
  const handleSelectPatient = (patientId: string) => {
    const patient = activePatients.find((p: any) => p.id === patientId);

    // 1. List of responsibles for this patient (including split compound names)
    const rawResps = responsaveis.filter((r: any) => r.paciente_id === patientId);
    const parsedResps: any[] = [];
    rawResps.forEach((r: any) => {
      const splitNames = splitResponsibleNames(r.nome);
      if (splitNames.length > 1) {
        splitNames.forEach((sName: string, idx: number) => {
          parsedResps.push({
            ...r,
            id: `${r.id}_${idx}`,
            rawId: r.id,
            nome: sName,
            cpf: idx === 0 ? r.cpf : null,
          });
        });
      } else {
        parsedResps.push({
          ...r,
          rawId: r.id,
        });
      }
    });

    // Se houver EXATAMENTE 1 responsável cadastrado, pré-seleciona ele.
    // Se houver 2 OU MAIS (como pai e mãe), NÃO sugere ambos juntos nem escolhe às cegas:
    // O usuário escolhe clicando diretamente no botão do responsável que emitirá a nota fiscal.
    const autoResp = parsedResps.length === 1 ? parsedResps[0] : null;

    const patientCpf = patient?.cpf ? formatCPF(patient.cpf) : "";
    const finalRespName = autoResp ? autoResp.nome : "";
    const finalRespId = autoResp ? autoResp.rawId || autoResp.id : "";
    const finalCpf = autoResp?.cpf
      ? formatCPF(autoResp.cpf)
      : (autoResp ? patientCpf : "");
    const finalEmail = autoResp?.email || "";
    const finalEndereco = autoResp?.endereco || (patient as any)?.endereco || "";

    // Default assigned professional
    const assignedProfs = pacienteProfissionais
      .filter((pp: any) => pp.paciente_id === patientId)
      .map((pp: any) => pp.profissionais)
      .filter(Boolean);
    const defaultProfId = assignedProfs.length === 1 ? assignedProfs[0].id : "";

    // Especialidades cadastradas
    const patientSpecs = Array.isArray(patient?.cids_secundarios) && patient.cids_secundarios.length > 0
      ? patient.cids_secundarios.join(", ")
      : "";

    setFormData((prev) => ({
      ...prev,
      paciente_id: patientId,
      responsavel_id: finalRespId,
      responsavel_nome: finalRespName,
      responsavel_cpf: finalCpf,
      responsavel_email: finalEmail,
      responsavel_endereco: finalEndereco,
      profissional_id: defaultProfId || prev.profissional_id,
      especialidades: prev.especialidades || patientSpecs,
    }));
  };

  // Filter invoice requests within selected month or accountant filter
  const invoiceRequestsForSelectedMonth = useMemo(() => {
    return computedRequests.filter((req: any) => {
      const isInvoice = req.tipo_documento?.nome?.toLowerCase() === "nota fiscal";
      if (!isInvoice) return false;

      if (accountantFilterMonth && accountantFilterMonth !== "todos" && accountantFilterMonth !== "periodo") {
        const reqMeses = req.meses_referencia || "";
        const reqObs = req.observacoes || "";
        const reqDateMonth = req.data_solicitacao ? req.data_solicitacao.substring(0, 7) : "";
        const hasExplicitRefMonth =
          Boolean(reqMeses) || /\[Mês de Referência:\s*\d{4}-\d{2}/i.test(reqObs);
        return (
          reqMeses.includes(accountantFilterMonth) ||
          reqObs.includes(accountantFilterMonth) ||
          (!hasExplicitRefMonth && reqDateMonth === accountantFilterMonth)
        );
      }

      return req.data_solicitacao >= inicio && req.data_solicitacao <= fim;
    });
  }, [computedRequests, accountantFilterMonth, inicio, fim]);

  // Invoices currently selected by user checkboxes inside accountant dialog
  const activeInvoicesForAccountant = useMemo(() => {
    return invoiceRequestsForSelectedMonth.filter(
      (req) => accountantSelectedIds[req.id] !== false
    );
  }, [invoiceRequestsForSelectedMonth, accountantSelectedIds]);

  const accountantTotalAmount = useMemo(() => {
    return activeInvoicesForAccountant.reduce(
      (sum, req) => sum + (Number(req.valor_total) || 0),
      0
    );
  }, [activeInvoicesForAccountant]);

  // Função para calcular o total das consultas/faturas para os meses selecionados (alinhado com a Diretoria)
  const calcTotalForMonths = async (monthsToCalc: string[], patientId: string) => {
    if (!patientId || monthsToCalc.length === 0) {
      setCalculationSummary("");
      return;
    }

    setIsCalculatingTotal(true);
    try {
      const sortedMonths = [...monthsToCalc].sort();
      const firstMonthDate = parseISO(`${sortedMonths[0]}-01`);
      const lastMonthDate = parseISO(`${sortedMonths[sortedMonths.length - 1]}-01`);
      const minDate = format(startOfMonth(firstMonthDate), "yyyy-MM-dd");
      const maxDate = format(endOfMonth(lastMonthDate), "yyyy-MM-dd");

      // 1. Buscar faturas do paciente para estes meses
      const { data: faturasData } = await supabase
        .from("faturas")
        .select("id, competencia, valor, status, especialidade, profissional_id, observacoes")
        .eq("paciente_id", patientId)
        .gte("competencia", minDate)
        .lte("competencia", maxDate)
        .neq("status", "cancelada");

      const fatIds = (faturasData || []).map((f: any) => f.id);
      let faturaItensData: any[] = [];
      if (fatIds.length > 0) {
        const { data: itemsData } = await supabase
          .from("fatura_itens")
          .select("id, fatura_id, total, valor_unitario, agendamento_id, descricao")
          .in("fatura_id", fatIds);
        faturaItensData = itemsData || [];
      }

      const pac = activePatients.find((p: any) => p.id === patientId);

      const isApoioSpec = (spec: any) => {
        if (!spec) return false;
        const s = String(spec).trim().toLowerCase();
        return s === "apoio" || s === "ap";
      };

      const APOIO_RATES_MAP: Record<string, number> = {
        "1x": 140.0,
        "2x": 240.0,
        "3x": 340.0,
      };

      const getApoioFaturaValor = (fatura: any) => {
        if (!pac) return Number(fatura?.valor) || 0;
        const freq = pac.apoio_frequencia || "2x";
        const customVal = pac.apoio_valor_personalizado;
        if (customVal !== null && customVal !== undefined && String(customVal) !== "") {
          const numVal = Number(customVal);
          if (freq !== "avulso" || numVal > 60) return numVal;
          const sessionsCount = faturaItensData.filter(
            (item: any) => item.fatura_id === fatura?.id && item.agendamento_id
          ).length;
          return sessionsCount > 0 ? sessionsCount * numVal : numVal;
        }
        if (freq === "avulso") {
          const sessionsCount = faturaItensData.filter(
            (item: any) => item.fatura_id === fatura?.id && item.agendamento_id
          ).length;
          return sessionsCount > 0 ? sessionsCount * 50.0 : 50.0;
        }
        return APOIO_RATES_MAP[freq] ?? 240.0;
      };

      const getFaturaEffectiveValue = (fatura: any) => {
        if (!fatura) return 0;
        if (isApoioSpec(fatura.especialidade)) {
          if (fatura.status === "paga" && Number(fatura.valor) > 0) return Number(fatura.valor);
          return getApoioFaturaValor(fatura);
        }
        if (fatura.status === "paga" && Number(fatura.valor) > 0) return Number(fatura.valor);
        if (fatura.observacoes?.includes("Saldo restante") && Number(fatura.valor) > 0) return Number(fatura.valor);
        const items = faturaItensData.filter((item: any) => item.fatura_id === fatura.id);
        if (items.length > 0) {
          const itemsTotal = items.reduce((acc: number, item: any) => acc + (Number(item.total) || 0), 0);
          if (itemsTotal > 0) return itemsTotal;
        }
        return Number(fatura.valor) || 0;
      };

      let total = 0;
      const monthsWithFatura = new Set<string>();

      if (faturasData && faturasData.length > 0) {
        faturasData.forEach((f: any) => {
          const compMonth = f.competencia ? f.competencia.substring(0, 7) : "";
          if (monthsToCalc.includes(compMonth)) {
            const fatVal = getFaturaEffectiveValue(f);
            total += fatVal;
            if (fatVal > 0) {
              monthsWithFatura.add(compMonth);
            }
          }
        });
      }

      // 2. Se algum mês selecionado não possui fatura gerada no banco:
      const missingMonths = monthsToCalc.filter((m) => !monthsWithFatura.has(m));
      if (missingMonths.length > 0) {
        const pacValorMensal = pac?.valor_mensal ? Number(pac.valor_mensal) : 0;
        const apoioMensal = getApoioFaturaValor(null);

        if (apoioMensal > 0) {
          total += apoioMensal * missingMonths.length;
        } else if (pacValorMensal > 1) {
          total += pacValorMensal * missingMonths.length;
        } else if (editingRequest?.valor_total && Number(editingRequest.valor_total) > 1 && monthsWithFatura.size === 0) {
          const oldMonthsCount = editingRequest.meses_referencia
            ? editingRequest.meses_referencia.split(",").length
            : 1;
          const basePerMonth = Number(editingRequest.valor_total) / oldMonthsCount;
          total = basePerMonth * monthsToCalc.length;
        }
      }

      if (total > 0) {
        setFormData((prev) => ({ ...prev, valor_total: total.toFixed(2) }));
        const formattedTotal = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(total);
        setCalculationSummary(
          `Soma calculada: ${formattedTotal} (${monthsToCalc.length} ${monthsToCalc.length === 1 ? "mês" : "meses"})`
        );
      } else {
        setCalculationSummary("Nenhuma fatura encontrada para os meses selecionados (insira manualmente se necessário).");
      }
    } catch (err) {
      console.error("Erro ao calcular valor total dos meses:", err);
    } finally {
      setIsCalculatingTotal(false);
    }
  };

  // Cálculo automático do "Valor Total" com a soma dos valores das consultas dos meses referidos
  useEffect(() => {
    if (!formData.paciente_id) {
      setCalculationSummary("");
      return;
    }

    // Se acabou de abrir a edição e os meses não foram alterados pelo usuário:
    if (isInitialEditRef.current) {
      isInitialEditRef.current = false;
      if (editingRequest?.valor_total) {
        const formatted = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(editingRequest.valor_total));
        const monthsCount = formData.meses_referencia?.length || 1;
        setCalculationSummary(`Valor registrado: ${formatted} (${monthsCount} ${monthsCount === 1 ? "mês" : "meses"})`);
        return;
      }
    }

    const prevMonth = format(subMonths(new Date(), 1), "yyyy-MM");
    const monthsToCalc = isTipoNotaFiscal && formData.meses_referencia.length > 0
      ? formData.meses_referencia
      : (formData.meses_referencia.length > 0 ? formData.meses_referencia : [prevMonth]);

    calcTotalForMonths(monthsToCalc, formData.paciente_id);
  }, [formData.paciente_id, formData.meses_referencia, formData.data_solicitacao, isTipoNotaFiscal, activePatients]);

  const getInvoicesTextSummary = () => {
    const isFilteredByMonth =
      accountantFilterMonth &&
      accountantFilterMonth !== "todos" &&
      accountantFilterMonth !== "periodo";

    let periodoDesc = "";
    if (isFilteredByMonth) {
      try {
        const parsed = parseISO(`${accountantFilterMonth}-01`);
        const mName = format(parsed, "MMMM 'de' yyyy", { locale: ptBR });
        periodoDesc = mName.charAt(0).toUpperCase() + mName.slice(1);
      } catch {
        periodoDesc = accountantFilterMonth;
      }
    } else {
      const dateStart = format(parseISO(inicio), "dd/MM/yyyy");
      const dateEnd = format(parseISO(fim), "dd/MM/yyyy");
      periodoDesc = `${dateStart} a ${dateEnd}`;
    }

    const formattedTotalConsolidado = new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(accountantTotalAmount);

    let text = `*Relatório de Solicitações de Notas Fiscais*\n`;
    text += `*Competência/Período:* ${periodoDesc}\n`;
    text += `*Total de Solicitações:* ${activeInvoicesForAccountant.length}\n`;
    text += `*Valor Total Consolidado:* ${formattedTotalConsolidado}\n\n`;

    if (activeInvoicesForAccountant.length === 0) {
      text += `Nenhum pedido de nota fiscal selecionado neste período.`;
      return text;
    }

    activeInvoicesForAccountant.forEach((req: any, index: number) => {
      const paciente = req.paciente?.nome || "—";
      const responsavel = req.responsavel_nome || "—";
      const cpf = req.responsavel_cpf ? formatCPF(req.responsavel_cpf) : "—";
      const email = req.responsavel_email || "—";
      const endereco = req.responsavel_endereco || "—";
      const mesesRef = req.meses_referencia || "—";
      const valorTotal = req.valor_total 
        ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(req.valor_total))
        : "—";
      const especialidades = req.especialidades || "—";
      const dataSol = req.data_solicitacao ? format(parseISO(req.data_solicitacao), "dd/MM/yyyy") : "—";
      const obs = req.observacoes || "Nenhuma";
      
      text += `${index + 1}. *Paciente:* ${paciente}\n`;
      text += `   *Responsável:* ${responsavel} (CPF: ${cpf})\n`;
      if (email !== "—") text += `   *E-mail:* ${email}\n`;
      if (endereco !== "—") text += `   *Endereço:* ${endereco}\n`;
      if (mesesRef !== "—") text += `   *Meses de Referência:* ${mesesRef}\n`;
      text += `   *Valor Total:* ${valorTotal}\n`;
      text += `   *Especialidades:* ${especialidades}\n`;
      text += `   *Data Solicitação:* ${dataSol}\n`;
      if (obs !== "Nenhuma" && !obs.includes("Mês de Referência")) {
        text += `   *Observações:* ${obs}\n`;
      }
      text += `\n`;
    });
    
    return text;
  };

  const getAccountantWhatsAppLink = () => {
    const cleanNumber = accountantPhone.replace(/\D/g, "");
    const formattedNumber = cleanNumber.length <= 11 && !cleanNumber.startsWith("55") ? `55${cleanNumber}` : cleanNumber;
    const textSummary = getInvoicesTextSummary();
    return `https://wa.me/${formattedNumber}?text=${encodeURIComponent(textSummary)}`;
  };

  const handleCopyInvoicesSummary = () => {
    const summary = getInvoicesTextSummary();
    navigator.clipboard.writeText(summary);
    toast.success("Resumo copiado para a área de transferência!");
  };

  const exportInvoicesToCSV = () => {
    if (activeInvoicesForAccountant.length === 0) {
      toast.error("Nenhuma nota fiscal selecionada para exportação.");
      return;
    }
    
    const headers = [
      "Paciente",
      "Responsável Solicitante",
      "CPF do Responsável",
      "E-mail do Responsável",
      "Endereço do Responsável",
      "Meses de Referência",
      "Valor Total das Sessões",
      "Especialidades Atendidas",
      "Profissional Responsável",
      "Data de Solicitação",
      "Prazo Limite",
      "Status",
      "Data de Entrega",
      "Observações"
    ];
    
    const rows = activeInvoicesForAccountant.map((req: any) => [
      req.paciente?.nome || "—",
      req.responsavel_nome || "—",
      req.responsavel_cpf ? formatCPF(req.responsavel_cpf) : "—",
      req.responsavel_email || "—",
      req.responsavel_endereco || "—",
      req.meses_referencia || "—",
      req.valor_total ? String(req.valor_total) : "—",
      req.especialidades || "—",
      req.profissional?.nome || "—",
      req.data_solicitacao || "—",
      req.data_limite || "—",
      req.statusLabel || "—",
      req.data_entrega || "—",
      req.observacoes || "—"
    ]);
    
    const csvContent = [
      headers.join(","),
      ...rows.map(e => e.map(val => `"${String(val).replace(/"/g, '""')}"`).join(","))
    ].join("\n");
    
    const blob = new Blob(["\ufeff" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    const filenameSuffix = accountantFilterMonth && accountantFilterMonth !== "periodo" ? accountantFilterMonth : `${inicio}_a_${fim}`;
    link.setAttribute("download", `solicitacoes_notas_fiscais_${filenameSuffix}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("CSV exportado com sucesso!");
  };

  // Mutations
  const saveMutation = useMutation({
    mutationFn: async (data: typeof formData) => {
      const cleanCpf = data.responsavel_cpf ? data.responsavel_cpf.replace(/\D/g, "") : null;
      const mesesStr = Array.isArray(data.meses_referencia) && data.meses_referencia.length > 0
        ? data.meses_referencia.join(", ")
        : null;

      // Garantir que o mês de referência da Nota Fiscal fique gravado também em observacoes
      const selectedTipoForSave = tiposDocumento.find((t: any) => t.id === data.tipo_documento_id);
      const isNotaForSave = selectedTipoForSave?.nome?.toLowerCase().includes("nota fiscal");
      let obsToSave = (data.observacoes || "").trim();
      if (isNotaForSave && mesesStr) {
        const refTag = `[Mês de Referência: ${mesesStr}]`;
        const withoutOldRef = obsToSave
          .replace(/\[M[eê]s(?:es)?\s+de\s+Refer[eê]ncia:[^\]]*\]/gi, "")
          .trim();
        obsToSave = withoutOldRef ? `${refTag}\n${withoutOldRef}` : refTag;
      }

      const payload: any = {
        paciente_id: data.paciente_id,
        responsavel_nome: data.responsavel_nome,
        responsavel_cpf: cleanCpf,
        responsavel_email: data.responsavel_email?.trim() || null,
        responsavel_endereco: data.responsavel_endereco?.trim() || null,
        meses_referencia: mesesStr,
        profissional_id: data.profissional_id === "none" || !data.profissional_id ? null : data.profissional_id,
        tipo_documento_id: data.tipo_documento_id || null,
        data_solicitacao: data.data_solicitacao,
        data_limite: data.data_limite,
        data_entrega: data.data_entrega || null,
        observacoes: obsToSave || null,
        valor_total: data.valor_total ? Number(data.valor_total) : null,
        especialidades: data.especialidades || null,
      };

      const saveReq = async (id?: string) => {
        if (id) {
          let res = await supabase.from("controle_relatorios").update(payload).eq("id", id);
          if (res.error && (res.error.message?.includes("responsavel_email") || res.error.message?.includes("responsavel_endereco") || res.error.message?.includes("meses_referencia"))) {
            delete payload.responsavel_email;
            delete payload.responsavel_endereco;
            delete payload.meses_referencia;
            res = await supabase.from("controle_relatorios").update(payload).eq("id", id);
          }
          if (res.error) throw res.error;
        } else {
          let res = await supabase.from("controle_relatorios").insert(payload);
          if (res.error && (res.error.message?.includes("responsavel_email") || res.error.message?.includes("responsavel_endereco") || res.error.message?.includes("meses_referencia"))) {
            delete payload.responsavel_email;
            delete payload.responsavel_endereco;
            delete payload.meses_referencia;
            res = await supabase.from("controle_relatorios").insert(payload);
          }
          if (res.error) throw res.error;
        }
      };

      await saveReq(data.id);

      // Sincronizar dados com o cadastro do paciente e responsável
      if (data.paciente_id) {
        try {
          // 1. Atualizar CPF e Endereço no paciente caso necessário
          const pacUpdate: any = {};
          if (cleanCpf) pacUpdate.cpf = cleanCpf;
          if (data.responsavel_endereco?.trim()) pacUpdate.endereco = data.responsavel_endereco.trim();
          if (Object.keys(pacUpdate).length > 0) {
            let pRes = await supabase.from("pacientes").update(pacUpdate).eq("id", data.paciente_id);
            if (pRes.error && (pRes.error.message?.includes("endereco") || (pRes.error as any).code === "PGRST204")) {
              delete pacUpdate.endereco;
              if (Object.keys(pacUpdate).length > 0) {
                await supabase.from("pacientes").update(pacUpdate).eq("id", data.paciente_id);
              }
              // Garantir persistência do endereço nas observações caso a coluna não exista no banco
              if (data.responsavel_endereco?.trim()) {
                const { data: curPac } = await supabase.from("pacientes").select("observacoes").eq("id", data.paciente_id).single();
                if (curPac) {
                  const updatedObs = encodeEnderecoToObs(curPac.observacoes, data.responsavel_endereco.trim());
                  await supabase.from("pacientes").update({ observacoes: updatedObs }).eq("id", data.paciente_id);
                }
              }
            }
          }

          // 2. Atualizar ou criar responsável
          if (data.responsavel_id) {
            const respUpdate: any = {
              nome: data.responsavel_nome,
              cpf: cleanCpf,
              email: data.responsavel_email?.trim() || null,
              endereco: data.responsavel_endereco?.trim() || null,
            };
            let rRes = await supabase.from("responsaveis").update(respUpdate).eq("id", data.responsavel_id);
            if (rRes.error && (rRes.error.message?.includes("cpf") || rRes.error.message?.includes("endereco"))) {
              delete respUpdate.cpf;
              delete respUpdate.endereco;
              await supabase.from("responsaveis").update(respUpdate).eq("id", data.responsavel_id);
            }
          } else if (data.responsavel_nome && data.responsavel_nome.trim()) {
            const { data: curResps } = await supabase
              .from("responsaveis")
              .select("id")
              .eq("paciente_id", data.paciente_id);

            if (!curResps || curResps.length === 0) {
              const newRespPayload: any = {
                paciente_id: data.paciente_id,
                nome: data.responsavel_nome.trim(),
                cpf: cleanCpf,
                email: data.responsavel_email?.trim() || null,
                endereco: data.responsavel_endereco?.trim() || null,
              };
              let nRes = await supabase.from("responsaveis").insert(newRespPayload);
              if (nRes.error && (nRes.error.message?.includes("cpf") || nRes.error.message?.includes("endereco"))) {
                delete newRespPayload.cpf;
                delete newRespPayload.endereco;
                await supabase.from("responsaveis").insert(newRespPayload);
              }
            }
          }

          // 3. Se marcado para manter no Grupo Recorrente de Notas Fiscais
          if (manterNoGrupoNf && isTipoNotaFiscal) {
            const pac = activePatients.find((p: any) => p.id === data.paciente_id);
            const currentObs = pac?.observacoes || "";
            const cleanObs = currentObs.replace(/<!--GRUPO_NF:.*?-->/g, "").trim();
            const tagPayload = {
              ativo: true,
              responsavel_id: data.responsavel_id || null,
              responsavel_nome: data.responsavel_nome,
              responsavel_cpf: cleanCpf,
              responsavel_email: data.responsavel_email || null,
              responsavel_endereco: data.responsavel_endereco || null,
              profissional_id: data.profissional_id === "none" ? null : data.profissional_id,
              especialidades: data.especialidades || null,
              valor_padrao: data.valor_total ? Number(data.valor_total) : null,
            };
            const newObs = `${cleanObs}\n\n<!--GRUPO_NF:${JSON.stringify(tagPayload)}-->`.trim();
            await supabase.from("pacientes").update({ observacoes: newObs }).eq("id", data.paciente_id);

            if (typeof window !== "undefined") {
              const localStr = window.localStorage.getItem("grupo_recorrente_notas_fiscais");
              let localArr: any[] = [];
              try { localArr = JSON.parse(localStr || "[]"); } catch {}
              const existingIdx = localArr.findIndex((m: any) => m.paciente_id === data.paciente_id);
              const memberObj = {
                paciente_id: data.paciente_id,
                paciente_nome: pac?.nome || data.responsavel_nome,
                ...tagPayload,
              };
              if (existingIdx >= 0) {
                localArr[existingIdx] = memberObj;
              } else {
                localArr.push(memberObj);
              }
              window.localStorage.setItem("grupo_recorrente_notas_fiscais", JSON.stringify(localArr));
            }
          }
        } catch (syncErr) {
          console.warn("Aviso ao sincronizar dados com cadastro do paciente:", syncErr);
        }
      }
    },
    onSuccess: () => {
      toast.success("Registro salvo com sucesso!");
      qc.invalidateQueries({ queryKey: ["controle-relatorios"] });
      qc.invalidateQueries({ queryKey: ["active-patients-list"] });
      qc.invalidateQueries({ queryKey: ["responsaveis-all"] });
      qc.invalidateQueries({ queryKey: ["pacientes"] });
      setDialogOpen(false);
      resetForm();
    },
    onError: (err: any) => {
      toast.error("Erro ao salvar: " + err.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("controle_relatorios").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Registro excluído com sucesso!");
      qc.invalidateQueries({ queryKey: ["controle-relatorios"] });
    },
    onError: (err: any) => {
      toast.error("Erro ao excluir: " + err.message);
    },
  });

  const toggleDeliveryMutation = useMutation({
    mutationFn: async ({ id, dataEntrega }: { id: string; dataEntrega: string | null }) => {
      const { error } = await supabase
        .from("controle_relatorios")
        .update({ data_entrega: dataEntrega })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Entrega atualizada com sucesso!");
      qc.invalidateQueries({ queryKey: ["controle-relatorios"] });
    },
    onError: (err: any) => {
      toast.error("Erro ao atualizar entrega: " + err.message);
    },
  });

  // Document Types CRUD Mutations
  const addTipoMutation = useMutation({
    mutationFn: async (nome: string) => {
      const { error } = await supabase.from("tipos_documento").insert({ nome });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tipo de documento adicionado com sucesso!");
      setNewTypeName("");
      qc.invalidateQueries({ queryKey: ["tipos-documento"] });
    },
    onError: (err: any) => {
      toast.error("Erro ao adicionar tipo: " + err.message);
    },
  });

  const updateTipoMutation = useMutation({
    mutationFn: async ({ id, nome }: { id: string; nome: string }) => {
      const { error } = await supabase.from("tipos_documento").update({ nome }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tipo de documento atualizado com sucesso!");
      setEditingTypeId("");
      setEditingTypeName("");
      qc.invalidateQueries({ queryKey: ["tipos-documento"] });
      qc.invalidateQueries({ queryKey: ["controle-relatorios"] });
    },
    onError: (err: any) => {
      toast.error("Erro ao atualizar tipo: " + err.message);
    },
  });

  const deleteTipoMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("tipos_documento").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Tipo de documento excluído com sucesso!");
      qc.invalidateQueries({ queryKey: ["tipos-documento"] });
      qc.invalidateQueries({ queryKey: ["controle-relatorios"] });
    },
    onError: (err: any) => {
      toast.error("Erro ao excluir tipo: " + err.message);
    },
  });

  const resetForm = () => {
    const previousMonth = format(subMonths(new Date(), 1), "yyyy-MM");
    setFormData({
      id: "",
      paciente_id: "",
      responsavel_id: "",
      responsavel_nome: "",
      responsavel_cpf: "",
      responsavel_email: "",
      responsavel_endereco: "",
      profissional_id: "",
      tipo_documento_id: "",
      meses_referencia: [previousMonth],
      data_solicitacao: format(new Date(), "yyyy-MM-dd"),
      data_limite: format(addDays(new Date(), 10), "yyyy-MM-dd"),
      data_entrega: "",
      observacoes: "",
      valor_total: "",
      especialidades: "",
    });
    setCalculationSummary("");
    setEditingRequest(null);
    setManterNoGrupoNf(false);
    isInitialEditRef.current = false;
    initialEditMonthsRef.current = "";
  };

  const handleOpenNewDialog = () => {
    resetForm();
    const previousMonth = format(subMonths(new Date(), 1), "yyyy-MM");
    const relEvolucao = tiposDocumento.find((t: any) => t.nome === "Relatório de Evolução");
    setFormData((prev) => ({
      ...prev,
      tipo_documento_id: relEvolucao?.id || tiposDocumento[0]?.id || "",
      meses_referencia: [previousMonth],
    }));
    setDialogOpen(true);
  };

  const handleOpenEditDialog = (req: any) => {
    setEditingRequest(req);
    isInitialEditRef.current = true;

    // Checar se o paciente já é do grupo de nota fiscal
    const pac = activePatients.find((p: any) => p.id === req.paciente_id);
    const hasTag = (pac?.observacoes || "").includes("<!--GRUPO_NF:");
    setManterNoGrupoNf(hasTag);

    // Checar se o tipo de documento é Nota Fiscal
    const tipo = tiposDocumento.find((t: any) => t.id === req.tipo_documento_id);
    const isNota = tipo?.nome ? tipo.nome.toLowerCase().includes("nota fiscal") : true;

    // Para Nota Fiscal, o mês padrão é o MÊS ANTERIOR (ex.: solicitado em Set/26 refere-se a Ago/26)
    const prevMonthFromDate = format(
      subMonths(req.data_solicitacao ? parseISO(req.data_solicitacao) : new Date(), 1),
      "yyyy-MM"
    );

    const extractedMonths = extractInvoiceRefMonths(req);
    const parsedMonths =
      extractedMonths.length > 0
        ? extractedMonths
        : [isNota ? prevMonthFromDate : (req.data_solicitacao ? req.data_solicitacao.substring(0, 7) : prevMonthFromDate)];

    initialEditMonthsRef.current = parsedMonths.join(",");

    setFormData({
      id: req.id,
      paciente_id: req.paciente_id,
      responsavel_id: "",
      responsavel_nome: req.responsavel_nome || "",
      responsavel_cpf: formatCPF(req.responsavel_cpf || ""),
      responsavel_email: req.responsavel_email || "",
      responsavel_endereco: req.responsavel_endereco || "",
      profissional_id: req.profissional_id || "",
      tipo_documento_id: req.tipo_documento_id || "",
      meses_referencia: parsedMonths,
      data_solicitacao: req.data_solicitacao,
      data_limite: req.data_limite,
      data_entrega: req.data_entrega || "",
      observacoes: req.observacoes || "",
      valor_total: req.valor_total !== null && req.valor_total !== undefined ? String(req.valor_total) : "",
      especialidades: req.especialidades || "",
    });
    setDialogOpen(true);
  };

  const handleTipoDocumentoChange = (val: string) => {
    const selected = tiposDocumento.find((t: any) => t.id === val);
    const isNota = selected?.nome?.toLowerCase()?.includes("nota fiscal");
    const prevMonth = format(subMonths(new Date(), 1), "yyyy-MM");

    setFormData((prev) => {
      let nextMonths = prev.meses_referencia;
      if (isNota && (!nextMonths || nextMonths.length === 0)) {
        nextMonths = [prevMonth];
      }
      return {
        ...prev,
        tipo_documento_id: val,
        meses_referencia: nextMonths,
      };
    });
  };

  const handleDataSolicitacaoChange = (val: string) => {
    try {
      const parsed = parseISO(val);
      const limit = addDays(parsed, 10);
      setFormData((prev) => ({
        ...prev,
        data_solicitacao: val,
        data_limite: format(limit, "yyyy-MM-dd"),
      }));
    } catch (err) {
      setFormData((prev) => ({ ...prev, data_solicitacao: val }));
    }
  };

  const handleDeleteRequest = (id: string, pacienteNome: string) => {
    if (confirm(`Tem certeza que deseja excluir o registro de ${pacienteNome}?`)) {
      deleteMutation.mutate(id);
    }
  };

  const handleQuickDeliver = (id: string) => {
    const todayStr = format(new Date(), "yyyy-MM-dd");
    toggleDeliveryMutation.mutate({ id, dataEntrega: todayStr });
  };

  const handleQuickUndoDeliver = (id: string) => {
    toggleDeliveryMutation.mutate({ id, dataEntrega: null });
  };

  // Batch selection and batch action handlers
  const handleToggleSelectRequest = (id: string) => {
    setSelectedRequestIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllRequests = () => {
    const allFilteredIds = filteredRequests.map((r) => r.id);
    const isAllSelected =
      allFilteredIds.length > 0 &&
      allFilteredIds.every((id) => selectedRequestIds.includes(id));

    if (isAllSelected) {
      setSelectedRequestIds((prev) =>
        prev.filter((id) => !allFilteredIds.includes(id))
      );
    } else {
      setSelectedRequestIds((prev) => Array.from(new Set([...prev, ...allFilteredIds])));
    }
  };

  const handleBatchMarkDelivered = async () => {
    if (selectedRequestIds.length === 0) return;
    const todayStr = format(new Date(), "yyyy-MM-dd");
    setIsBatchUpdating(true);
    try {
      const { error } = await supabase
        .from("controle_relatorios")
        .update({ data_entrega: todayStr })
        .in("id", selectedRequestIds);
      if (error) throw error;
      toast.success(
        `${selectedRequestIds.length} ${
          selectedRequestIds.length === 1 ? "solicitação marcada" : "solicitações marcadas"
        } como entregue!`
      );
      qc.invalidateQueries({ queryKey: ["controle-relatorios"] });
      setSelectedRequestIds([]);
    } catch (err: any) {
      toast.error("Erro ao marcar entregas: " + err.message);
    } finally {
      setIsBatchUpdating(false);
    }
  };

  const handleBatchUndoDelivered = async () => {
    if (selectedRequestIds.length === 0) return;
    setIsBatchUpdating(true);
    try {
      const { error } = await supabase
        .from("controle_relatorios")
        .update({ data_entrega: null })
        .in("id", selectedRequestIds);
      if (error) throw error;
      toast.success(
        `Entrega de ${selectedRequestIds.length} ${
          selectedRequestIds.length === 1 ? "solicitação desmarcada" : "solicitações desmarcada"
        }!`
      );
      qc.invalidateQueries({ queryKey: ["controle-relatorios"] });
      setSelectedRequestIds([]);
    } catch (err: any) {
      toast.error("Erro ao desmarcar entregas: " + err.message);
    } finally {
      setIsBatchUpdating(false);
    }
  };

  const handleBatchDelete = async () => {
    if (selectedRequestIds.length === 0) return;
    if (
      !confirm(
        `Tem certeza que deseja excluir ${selectedRequestIds.length} ${
          selectedRequestIds.length === 1 ? "solicitação selecionada" : "solicitações selecionadas"
        }? Esta ação não pode ser desfeita.`
      )
    ) {
      return;
    }
    setIsBatchUpdating(true);
    try {
      const { error } = await supabase
        .from("controle_relatorios")
        .delete()
        .in("id", selectedRequestIds);
      if (error) throw error;
      toast.success(
        `${selectedRequestIds.length} ${
          selectedRequestIds.length === 1 ? "solicitação excluída" : "solicitações excluídas"
        } com sucesso!`
      );
      qc.invalidateQueries({ queryKey: ["controle-relatorios"] });
      setSelectedRequestIds([]);
    } catch (err: any) {
      toast.error("Erro ao excluir solicitações: " + err.message);
    } finally {
      setIsBatchUpdating(false);
    }
  };

  const getWhatsAppReminderLink = (req: any) => {
    const profNome = req.profissional?.nome || "";
    const profTelefone = req.profissional?.telefone || "";
    if (!profTelefone) return "";

    const pacienteNome = req.paciente?.nome || "";
    const responsavelNome = req.responsavel_nome || "";
    const docTipo = req.tipo_documento?.nome || "documento";
    const dataLimite = req.data_limite
      ? format(parseISO(req.data_limite), "dd/MM/yyyy")
      : "";

    const mensagem = `Olá, ${profNome}! A família solicitou o ${docTipo} do(a) paciente ${pacienteNome} (solicitado por ${responsavelNome}). O prazo limite de entrega é o dia ${dataLimite}.`;

    const cleanNumber = profTelefone.replace(/\D/g, "");
    const formattedNumber = cleanNumber.length <= 11 && !cleanNumber.startsWith("55") ? `55${cleanNumber}` : cleanNumber;

    return `https://wa.me/${formattedNumber}?text=${encodeURIComponent(mensagem)}`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.paciente_id) {
      toast.error("Por favor, selecione um paciente.");
      return;
    }
    if (!formData.responsavel_nome.trim()) {
      toast.error("Por favor, informe o responsável solicitante.");
      return;
    }
    if (!formData.tipo_documento_id) {
      toast.error("Por favor, selecione um tipo de documento.");
      return;
    }
    saveMutation.mutate(formData);
  };

  // --- Módulo de Evolução AT ABA ---
  const [selectedAbaPacienteId, setSelectedAbaPacienteId] = useState("todos");
  
  const { data: abaPacientesDb = [] } = useQuery({
    queryKey: ["aba-pacientes-db"],
    queryFn: async () => {
      const { data } = await supabase
        .from("agendamentos")
        .select("paciente_id, pacientes(id, nome, cids_secundarios)")
        .not("plano_aba", "is", null);
      return data ?? [];
    },
  });

  const abaPatients = useMemo(() => {
    const map = new Map<string, any>();
    (activePatients || []).forEach((p: any) => {
      const isAba = Array.isArray(p.cids_secundarios) && p.cids_secundarios.some((s: any) => String(s).toLowerCase().includes("aba"));
      map.set(p.id, { ...p, hasAbaTag: isAba, hasSavedPlans: false });
    });
    (abaPacientesDb || []).forEach((r: any) => {
      if (r.pacientes && !map.has(r.pacientes.id)) {
        map.set(r.pacientes.id, { ...r.pacientes, hasAbaTag: true, hasSavedPlans: true });
      } else if (r.pacientes && map.has(r.pacientes.id)) {
        map.get(r.pacientes.id).hasSavedPlans = true;
      }
    });
    return Array.from(map.values()).sort((a, b) => (a.nome || "").localeCompare(b.nome || ""));
  }, [activePatients, abaPacientesDb]);

  const [abaInicio, setAbaInicio] = useState(() => {
    const d = addDays(new Date(), -180); // Default last 6 months
    return format(startOfMonth(d), "yyyy-MM-dd");
  });
  const [abaFim, setAbaFim] = useState(format(new Date(), "yyyy-MM-dd"));
  const [selectedAbaProgram, setSelectedAbaProgram] = useState("");
  const [viewAbaOpen, setViewAbaOpen] = useState(false);
  const [viewAbaSession, setViewAbaSession] = useState<any>(null);
  const [editAbaOpen, setEditAbaOpen] = useState(false);
  const [editAbaSession, setEditAbaSession] = useState<any>(null);

  // Query ABA sessions (all or filtered by patient)
  const { data: abaSessions = [], isLoading: isLoadingAba } = useQuery({
    queryKey: ["aba-sessions", selectedAbaPacienteId, abaInicio, abaFim],
    queryFn: async () => {
      let query = supabase
        .from("agendamentos")
        .select("id, paciente_id, data_inicio, data_fim, status, paciente:pacientes(id, nome), profissional:profissionais(id, nome), plano_aba")
        .not("plano_aba", "is", null)
        .gte("data_inicio", `${abaInicio}T00:00:00`)
        .lte("data_inicio", `${abaFim}T23:59:59`)
        .order("data_inicio", { ascending: true });

      if (selectedAbaPacienteId && selectedAbaPacienteId !== "todos") {
        query = query.eq("paciente_id", selectedAbaPacienteId);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });

  // Calculate session-by-session stats for charts and tables
  const chartData = useMemo(() => {
    return abaSessions.map((session: any) => {
      const plano = session.plano_aba as any;
      const programas = plano?.programas || [];
      let totRI = 0, totAP = 0, totAT = 0, totE = 0, totRespostas = 0;
      
      programas.forEach((prog: any) => {
        const tCount = prog.tentativas_prog || 12;
        for (let i = 1; i <= tCount; i++) {
          const res = prog.respostas?.[i] || "";
          if (res === "RI") totRI++;
          else if (res === "AP") totAP++;
          else if (res === "AT") totAT++;
          else if (res === "E") totE++;
          
          if (["RI", "AP", "AT", "E"].includes(res)) {
            totRespostas++;
          }
        }
      });

      const pctRI = totRespostas > 0 ? Math.round((totRI / totRespostas) * 100) : 0;
      const pctAP = totRespostas > 0 ? Math.round((totAP / totRespostas) * 100) : 0;
      const pctAT = totRespostas > 0 ? Math.round((totAT / totRespostas) * 100) : 0;
      const pctE = totRespostas > 0 ? Math.round((totE / totRespostas) * 100) : 0;

      const pacNome = session.paciente?.nome || activePatients.find((p: any) => p.id === session.paciente_id)?.nome || "Paciente";

      return {
        id: session.id,
        pacienteId: session.paciente_id,
        pacienteNome: pacNome,
        dataCompleta: format(parseISO(session.data_inicio), "dd/MM/yyyy HH:mm"),
        dataLabel: format(parseISO(session.data_inicio), "dd/MM"),
        profissional: session.profissional?.nome || "—",
        supervisor: plano?.supervisor_nome || "—",
        totRI,
        totAP,
        totAT,
        totE,
        totRespostas,
        pctRI,
        pctAP,
        pctAT,
        pctE,
        plano,
      };
    });
  }, [abaSessions, activePatients]);

  const tableSessions = useMemo(() => {
    return [...chartData].reverse();
  }, [chartData]);

  const abaMetrics = useMemo(() => {
    if (chartData.length === 0) return { avgRI: 0 };
    const sumRI = chartData.reduce((acc, curr) => acc + curr.pctRI, 0);
    return {
      avgRI: Math.round(sumRI / chartData.length),
    };
  }, [chartData]);

  // Extract unique programs list
  const uniquePrograms = useMemo(() => {
    const names = new Set<string>();
    abaSessions.forEach((session: any) => {
      const programs = session.plano_aba?.programas || [];
      programs.forEach((p: any) => {
        if (p.nome) names.add(p.nome);
      });
    });
    return Array.from(names).sort();
  }, [abaSessions]);

  // Handle program-specific chart selection
  useEffect(() => {
    if (uniquePrograms.length > 0 && !uniquePrograms.includes(selectedAbaProgram)) {
      setSelectedAbaProgram(uniquePrograms[0]);
    }
  }, [uniquePrograms, selectedAbaProgram]);

  const programChartData = useMemo(() => {
    if (!selectedAbaProgram) return [];
    
    return chartData.map((session: any) => {
      const prog = (session.plano?.programas || []).find((p: any) => p.nome === selectedAbaProgram);
      if (!prog) return null;
      
      let totRI = 0, totAP = 0, totAT = 0, totE = 0, totRespostas = 0;
      const tCount = prog.tentativas_prog || 12;
      for (let i = 1; i <= tCount; i++) {
        const res = prog.respostas?.[i] || "";
        if (res === "RI") totRI++;
        else if (res === "AP") totAP++;
        else if (res === "AT") totAT++;
        else if (res === "E") totE++;
        
        if (["RI", "AP", "AT", "E"].includes(res)) {
          totRespostas++;
        }
      }
      
      const pctRI = totRespostas > 0 ? Math.round((totRI / totRespostas) * 100) : 0;
      
      return {
        dataLabel: session.dataLabel,
        dataCompleta: session.dataCompleta.split(' ')[0],
        pctRI,
        totRI,
        totRespostas,
      };
    }).filter(Boolean);
  }, [chartData, selectedAbaProgram]);

  // Export individual session data as CSV
  const downloadSessionCSV = (session: any) => {
    const plano = session.plano;
    if (!plano) return;
    
    const headers = [
      "N.o",
      "Programa",
      "Descricao",
      "Tentativas Programadas",
      ...Array.from({ length: plano.tentativas_max || 19 }, (_, i) => `T${i + 1}`),
      "Total RI",
      "Total AP",
      "Total AT",
      "Total E"
    ];
    
    const metaRows = [
      ["Paciente", activePatients.find((p: any) => p.id === selectedAbaPacienteId)?.nome || ""],
      ["Terapeuta", session.profissional],
      ["Supervisor ABA", session.supervisor],
      ["Data/Hora", session.dataCompleta],
      ["Tentativas Maximas", String(plano.tentativas_max || 19)],
      ["Preferencias", (plano.avaliacoes_preferencia || []).join(" | ")],
      ["Observacoes Medicas", plano.observacoes_medica || ""],
      []
    ];

    const programRows = (plano.programas || []).map((prog: any, idx: number) => {
      const row = [
        String(idx + 1),
        prog.nome || "",
        prog.descricao || "",
        String(prog.tentativas_prog || 12)
      ];
      
      let totRI = 0, totAP = 0, totAT = 0, totE = 0;
      for (let i = 1; i <= (plano.tentativas_max || 19); i++) {
        const res = prog.respostas?.[i] || "";
        row.push(res);
        
        if (i <= (prog.tentativas_prog || 12)) {
          if (res === "RI") totRI++;
          else if (res === "AP") totAP++;
          else if (res === "AT") totAT++;
          else if (res === "E") totE++;
        }
      }
      
      row.push(String(totRI), String(totAP), String(totAT), String(totE));
      return row;
    });

    const csvContent = [
      ...metaRows.map((r: string[]) => r.map((val: string) => `"${val.replace(/"/g, '""')}"`).join(",")),
      headers.join(","),
      ...programRows.map((r: string[]) => r.map((val: string) => `"${val.replace(/"/g, '""')}"`).join(","))
    ].join("\n");
    
    const blob = new Blob(["\ufeff" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    const pacNome = activePatients.find((p: any) => p.id === selectedAbaPacienteId)?.nome || "paciente";
    const dataCompacta = session.dataCompleta.split(' ')[0].replace(/\//g, "-");
    link.setAttribute("download", `sessao_aba_${pacNome.replace(/\s+/g, "_")}_${dataCompacta}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Sessão baixada com sucesso!");
  };

  const handlePrintConsolidated = () => {
    if (chartData.length === 0) {
      toast.error("Nenhuma sessão disponível para exportar.");
      return;
    }
    
    const pacNome = activePatients.find((p: any) => p.id === selectedAbaPacienteId)?.nome || "";
    
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Por favor, permita pop-ups para imprimir.");
      return;
    }
    
    const sortedData = [...chartData].sort((a: any, b: any) => a.dataCompleta.localeCompare(b.dataCompleta));
    
    const tableRowsHtml = sortedData.map((session: any, idx: number) => {
      return `
        <tr>
          <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-weight: bold;">${idx + 1}</td>
          <td style="border: 1px solid #cbd5e1; padding: 6px; font-family: monospace;">${session.dataCompleta.split(' ')[0]}</td>
          <td style="border: 1px solid #cbd5e1; padding: 6px;">${session.profissional}</td>
          <td style="border: 1px solid #cbd5e1; padding: 6px;">${session.supervisor}</td>
          <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-weight: bold; color: #059669;">${session.pctRI}%</td>
          <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; color: #d97706;">${session.pctAP}%</td>
          <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; color: #dc2626;">${session.pctAT}%</td>
          <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; color: #4f46e5;">${session.pctE}%</td>
        </tr>
      `;
    }).join("");

    const avgRI = abaMetrics.avgRI;
    const avgAP = chartData.length > 0 ? Math.round(chartData.reduce((acc, curr) => acc + curr.pctAP, 0) / chartData.length) : 0;
    const avgAT = chartData.length > 0 ? Math.round(chartData.reduce((acc, curr) => acc + curr.pctAT, 0) / chartData.length) : 0;
    const avgE = chartData.length > 0 ? Math.round(chartData.reduce((acc, curr) => acc + curr.pctE, 0) / chartData.length) : 0;

    const programsSummaryHtml = uniquePrograms.map((progName: string) => {
      const progScores = sortedData.map((session: any) => {
        const prog = (session.plano?.programas || []).find((p: any) => p.nome === progName);
        if (!prog) return null;
        let totRI = 0, totRespostas = 0;
        const tCount = prog.tentativas_prog || 12;
        for (let i = 1; i <= tCount; i++) {
          const res = prog.respostas?.[i] || "";
          if (res === "RI") totRI++;
          if (["RI", "AP", "AT", "E"].includes(res)) totRespostas++;
        }
        return totRespostas > 0 ? Math.round((totRI / totRespostas) * 100) : 0;
      }).filter(v => v !== null) as number[];

      const initialScore = progScores.length > 0 ? `${progScores[0]}%` : "—";
      const finalScore = progScores.length > 0 ? `${progScores[progScores.length - 1]}%` : "—";

      return `
        <tr>
          <td style="border: 1px solid #cbd5e1; padding: 6px; font-weight: bold;">${progName}</td>
          <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center;">${initialScore}</td>
          <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-weight: bold; color: #4f46e5;">${finalScore}</td>
          <td style="border: 1px solid #cbd5e1; padding: 6px; text-align: center; font-weight: bold; color: #059669;">
            ${progScores.length > 1 ? (progScores[progScores.length - 1] >= progScores[0] ? "📈 Melhora" : "📉 Estável/Oscilando") : "—"}
          </td>
        </tr>
      `;
    }).join("");

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Relatório de Evolução Consolidada ABA - ${pacNome}</title>
        <style>
          body { font-family: sans-serif; margin: 30px; color: #1e293b; }
          h1 { font-size: 22px; font-weight: bold; color: #4f46e5; margin-bottom: 5px; }
          .header-title { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #e2e8f0; padding-bottom: 10px; }
          .meta-grid { display: grid; grid-template-cols: 1fr 1fr; gap: 15px; margin-top: 20px; margin-bottom: 25px; font-size: 13px; }
          .meta-item { border-bottom: 1px solid #e2e8f0; padding-bottom: 5px; }
          .meta-label { font-weight: bold; color: #64748b; font-size: 11px; text-transform: uppercase; }
          .meta-value { font-weight: 500; font-size: 13px; margin-top: 2px; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 12px; }
          th { background-color: #f8fafc; border: 1px solid #cbd5e1; padding: 8px; text-align: left; font-weight: bold; font-size: 11px; color: #475569; }
          td { border: 1px solid #cbd5e1; padding: 8px; }
          .section-title { font-size: 15px; font-weight: bold; color: #334155; margin-top: 30px; margin-bottom: 10px; border-left: 4px solid #4f46e5; padding-left: 8px; }
          .totals-summary { display: flex; gap: 20px; margin-top: 20px; margin-bottom: 20px; }
          .tot-card { flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; text-align: center; }
          .tot-val { font-size: 18px; font-weight: bold; margin-top: 5px; }
          @media print {
            body { margin: 15px; }
            button { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="header-title">
          <div>
            <h1>Relatório Clínico de Evolução Consolidada</h1>
            <div style="font-size: 12px; color: #64748b; margin-top: 4px;">Espaço Multi — Intervenção Comportamental (ABA)</div>
          </div>
          <button onclick="window.print()" style="padding: 8px 16px; background: #4f46e5; color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: bold;">Salvar como PDF</button>
        </div>
        
        <div class="meta-grid">
          <div class="meta-item"><div class="meta-label">Paciente</div><div class="meta-value" style="font-size: 15px; font-weight: bold;">${pacNome}</div></div>
          <div class="meta-item"><div class="meta-label">Período de Análise</div><div class="meta-value">${abaInicio.split('-').reverse().join('/')} a ${abaFim.split('-').reverse().join('/')}</div></div>
          <div class="meta-item"><div class="meta-label">Total de Sessões Registradas</div><div class="meta-value">${chartData.length} sessões</div></div>
          <div class="meta-item"><div class="meta-label">Média Geral de Acertos Independentes (RI)</div><div class="meta-value" style="color: #047857; font-weight: bold;">${avgRI}%</div></div>
        </div>

        <div class="section-title">Resumo de Desempenho Clínico Geral</div>
        <div class="totals-summary">
          <div class="tot-card" style="background-color: #ecfdf5; border-color: #a7f3d0;"><div class="meta-label" style="color: #065f46;">Independente (RI)</div><div class="tot-val" style="color: #047857;">${avgRI}%</div></div>
          <div class="tot-card" style="background-color: #fffbeb; border-color: #fde68a;"><div class="meta-label" style="color: #92400e;">Ajuda Parcial (AP)</div><div class="tot-val" style="color: #b45309;">${avgAP}%</div></div>
          <div class="tot-card" style="background-color: #fef2f2; border-color: #fecaca;"><div class="meta-label" style="color: #991b1b;">Ajuda Total (AT)</div><div class="tot-val" style="color: #b91c1c;">${avgAT}%</div></div>
          <div class="tot-card" style="background-color: #f5f3ff; border-color: #ddd6fe;"><div class="meta-label" style="color: #3730a3;">Ecoico (E)</div><div class="tot-val" style="color: #4f46e5;">${avgE}%</div></div>
        </div>

        <div class="section-title">Evolução por Habilidade / Programa</div>
        <table>
          <thead>
            <tr>
              <th>Programa</th>
              <th style="width: 120px; text-align: center;">Nível Inicial (% RI)</th>
              <th style="width: 120px; text-align: center;">Nível Atual (% RI)</th>
              <th style="width: 150px; text-align: center;">Status de Evolução</th>
            </tr>
          </thead>
          <tbody>
            ${programsSummaryHtml}
          </tbody>
        </table>

        <div class="section-title">Histórico Detalhado de Sessões</div>
        <table>
          <thead>
            <tr>
              <th style="width: 30px; text-align: center;">Nº</th>
              <th style="width: 90px;">Data</th>
              <th>Terapeuta</th>
              <th>Supervisor ABA</th>
              <th style="width: 60px; text-align: center;">% RI</th>
              <th style="width: 60px; text-align: center;">% AP</th>
              <th style="width: 60px; text-align: center;">% AT</th>
              <th style="width: 60px; text-align: center;">% E</th>
            </tr>
          </thead>
          <tbody>
            ${tableRowsHtml}
          </tbody>
        </table>
      </body>
      </html>
    `;
    
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  const handlePrintSession = (session: any) => {
    const plano = session.plano;
    if (!plano) return;
    const pacNome = activePatients.find((p: any) => p.id === selectedAbaPacienteId)?.nome || "";
    
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Por favor, permita pop-ups para imprimir.");
      return;
    }
    
    let grandRI = 0, grandAP = 0, grandAT = 0, grandE = 0, grandRespostas = 0;
    const tableRowsHtml = (plano.programas || []).map((prog: any, idx: number) => {
      let totRI = 0, totAP = 0, totAT = 0, totE = 0;
      const trialsHtml = Array.from({ length: plano.tentativas_max || 19 }).map((_, i) => {
        const tNum = i + 1;
        const isEnabled = tNum <= (prog.tentativas_prog || 12);
        const res = prog.respostas?.[tNum] || "";
        
        if (isEnabled) {
          if (res === "RI") { totRI++; grandRI++; grandRespostas++; }
          else if (res === "AP") { totAP++; grandAP++; grandRespostas++; }
          else if (res === "AT") { totAT++; grandAT++; grandRespostas++; }
          else if (res === "E") { totE++; grandE++; grandRespostas++; }
        }
        
        let cellStyle = "color: #94a3b8; font-weight: normal;";
        if (!isEnabled) cellStyle = "background-color: #f1f5f9; color: transparent;";
        else if (res === "RI") cellStyle = "background-color: #d1fae5; color: #065f46; font-weight: bold;";
        else if (res === "AP") cellStyle = "background-color: #fef3c7; color: #92400e; font-weight: bold;";
        else if (res === "AT") cellStyle = "background-color: #fee2e2; color: #991b1b; font-weight: bold;";
        else if (res === "E") cellStyle = "background-color: #e0e7ff; color: #3730a3; font-weight: bold;";
        
        return `<td style="text-align: center; font-size: 10px; border: 1px solid #cbd5e1; width: 22px; height: 22px; ${cellStyle}">${isEnabled ? (res || "-") : ""}</td>`;
      }).join("");
      
      return `
        <tr>
          <td style="border: 1px solid #cbd5e1; padding: 4px; font-weight: bold; text-align: center;">${idx + 1}</td>
          <td style="border: 1px solid #cbd5e1; padding: 4px; font-weight: bold;">${prog.nome || ""}</td>
          <td style="border: 1px solid #cbd5e1; padding: 4px; font-size: 11px; color: #475569;">${prog.descricao || ""}</td>
          <td style="border: 1px solid #cbd5e1; padding: 4px; text-align: center;">${prog.tentativas_prog || 12}</td>
          ${trialsHtml}
          <td style="border: 1px solid #cbd5e1; padding: 4px; text-align: center; font-weight: bold; background-color: #ecfdf5;">${totRI}</td>
          <td style="border: 1px solid #cbd5e1; padding: 4px; text-align: center; font-weight: bold; background-color: #fffbeb;">${totAP}</td>
          <td style="border: 1px solid #cbd5e1; padding: 4px; text-align: center; font-weight: bold; background-color: #fef2f2;">${totAT}</td>
          <td style="border: 1px solid #cbd5e1; padding: 4px; text-align: center; font-weight: bold; background-color: #f5f3ff;">${totE}</td>
        </tr>
      `;
    }).join("");

    const pctRI = grandRespostas > 0 ? Math.round((grandRI / grandRespostas) * 100) : 0;
    const pctAP = grandRespostas > 0 ? Math.round((grandAP / grandRespostas) * 100) : 0;
    const pctAT = grandRespostas > 0 ? Math.round((grandAT / grandRespostas) * 100) : 0;
    const pctE = grandRespostas > 0 ? Math.round((grandE / grandRespostas) * 100) : 0;

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Plano de Intervenção ABA - ${pacNome} - ${session.dataCompleta.split(' ')[0]}</title>
        <style>
          body { font-family: sans-serif; margin: 30px; color: #1e293b; }
          h1 { font-size: 20px; font-weight: bold; color: #4f46e5; margin-bottom: 5px; }
          .meta-grid { display: grid; grid-template-cols: 1fr 1fr; gap: 15px; margin-top: 20px; margin-bottom: 20px; font-size: 13px; }
          .meta-item { border-bottom: 1px solid #e2e8f0; padding-bottom: 5px; }
          .meta-label { font-weight: bold; color: #64748b; font-size: 11px; text-transform: uppercase; }
          .meta-value { font-weight: 500; font-size: 13px; margin-top: 2px; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 12px; }
          th { background-color: #f8fafc; border: 1px solid #cbd5e1; padding: 6px; text-align: left; font-weight: bold; font-size: 11px; color: #475569; }
          td { border: 1px solid #cbd5e1; padding: 6px; }
          .totals-summary { display: flex; gap: 20px; margin-top: 20px; border-top: 2px solid #e2e8f0; padding-top: 15px; }
          .tot-card { flex: 1; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; text-align: center; }
          .tot-val { font-size: 18px; font-weight: bold; margin-top: 5px; }
          @media print {
            body { margin: 15px; }
            button { display: none; }
          }
        </style>
      </head>
      <body>
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <h1>Folha de Registro de Sessão — Plano ABA</h1>
          <button onclick="window.print()" style="padding: 6px 12px; background: #4f46e5; color: white; border: none; border-radius: 4px; cursor: pointer; font-weight: bold;">Imprimir Relatório</button>
        </div>
        <div style="font-size: 12px; color: #64748b;">Relatório Gerencial de Desempenho Clínico</div>
        
        <div class="meta-grid">
          <div class="meta-item"><div class="meta-label">Paciente</div><div class="meta-value">${pacNome}</div></div>
          <div class="meta-item"><div class="meta-label">Terapeuta Responsável</div><div class="meta-value">${session.profissional}</div></div>
          <div class="meta-item"><div class="meta-label">Supervisor ABA</div><div class="meta-value">${session.supervisor}</div></div>
          <div class="meta-item"><div class="meta-label">Data da Sessão</div><div class="meta-value">${session.dataCompleta}</div></div>
          <div class="meta-item" style="grid-column: span 2;"><div class="meta-label">Itens/Atividades de Preferência</div><div class="meta-value">${(plano.avaliacoes_preferencia || []).join(", ") || "Nenhum cadastrado"}</div></div>
          <div class="meta-item" style="grid-column: span 2;"><div class="meta-label">Observações Médicas / Medicamentos</div><div class="meta-value" style="font-style: italic;">${plano.observacoes_medica || "Nenhuma"}</div></div>
        </div>
        
        <table>
          <thead>
            <tr>
              <th style="width: 30px; text-align: center;">Nº</th>
              <th>Programa</th>
              <th>Descrição</th>
              <th style="width: 50px; text-align: center;">Tents</th>
              ${Array.from({ length: plano.tentativas_max || 19 }).map((_, i) => `<th style="text-align: center; width: 22px;">${i + 1}</th>`).join("")}
              <th style="width: 30px; text-align: center;">RI</th>
              <th style="width: 30px; text-align: center;">AP</th>
              <th style="width: 30px; text-align: center;">AT</th>
              <th style="width: 30px; text-align: center;">E</th>
            </tr>
          </thead>
          <tbody>
            ${tableRowsHtml}
          </tbody>
        </table>
        
        <div class="totals-summary">
          <div class="tot-card" style="background-color: #ecfdf5; border-color: #a7f3d0;"><div class="meta-label" style="color: #065f46;">Resposta Independente (RI)</div><div class="tot-val" style="color: #047857;">${grandRI} (${pctRI}%)</div></div>
          <div class="tot-card" style="background-color: #fffbeb; border-color: #fde68a;"><div class="meta-label" style="color: #92400e;">Ajuda Parcial (AP)</div><div class="tot-val" style="color: #b45309;">${grandAP} (${pctAP}%)</div></div>
          <div class="tot-card" style="background-color: #fef2f2; border-color: #fecaca;"><div class="meta-label" style="color: #991b1b;">Ajuda Total (AT)</div><div class="tot-val" style="color: #b91c1c;">${grandAT} (${pctAT}%)</div></div>
          <div class="tot-card" style="background-color: #f5f3ff; border-color: #ddd6fe;"><div class="meta-label" style="color: #3730a3;">Ecoico (E)</div><div class="tot-val" style="color: #4f46e5;">${grandE} (${pctE}%)</div></div>
        </div>
      </body>
      </html>
    `;
    
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  return (
    <div className="space-y-6">
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid w-full max-w-xl grid-cols-3">
          <TabsTrigger value="metricas" className="gap-2">
            <TrendingUp className="h-4 w-4" /> Métricas de Atendimento
          </TabsTrigger>
          <TabsTrigger value="relatorios" className="gap-2">
            <FileText className="h-4 w-4" /> Entrega de Relatórios
          </TabsTrigger>
          <TabsTrigger value="aba-evolucao" className="gap-2">
            <Activity className="h-4 w-4" /> Evolução AT ABA
          </TabsTrigger>
        </TabsList>

        <TabsContent value="metricas" className="mt-4 space-y-4">
          <Card>
            <CardContent className="flex flex-wrap items-end gap-3 p-4">
              <div className="space-y-1.5">
                <Label>Início</Label>
                <Input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Fim</Label>
                <Input type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <RelatorioStat icon={Calendar} label="Agendamentos" value={String(stats.total)} />
            <RelatorioStat
              icon={CheckCircle2}
              label="Realizados"
              value={`${stats.realizados} (${stats.taxa}%)`}
            />
            <RelatorioStat icon={Users} label="Pacientes ativos" value={String(pacientesAtivos)} />
          </div>

          <div className="grid gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Agendamentos por profissional</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {stats.ranking.length === 0 && (
                  <p className="text-sm text-muted-foreground">Sem dados no período.</p>
                )}
                {stats.ranking.map(([nome, qtd]) => {
                  const max = stats.ranking[0]?.[1] ?? 1;
                  const pct = (qtd / max) * 100;
                  return (
                    <div key={nome}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span>{nome}</span>
                        <span className="text-muted-foreground">{qtd}</span>
                      </div>
                      <div className="h-2 rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="relatorios" className="mt-4 space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <RelatorioStat icon={FileText} label="Total de Solicitações" value={String(reportStats.total)} />
            <RelatorioStat
              icon={Clock}
              label="Pendentes (No Prazo)"
              value={String(reportStats.pendentes)}
              variant="default"
            />
            <RelatorioStat
              icon={AlertTriangle}
              label="Atrasados"
              value={String(reportStats.atrasados)}
              variant={reportStats.atrasados > 0 ? "destructive" : "default"}
            />
            <RelatorioStat
              icon={CheckCircle2}
              label="Entregues"
              value={String(reportStats.entregues)}
              variant="success"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 max-w-2xl">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar paciente, responsável, tipo ou profissional…"
                  className="pl-9"
                />
              </div>

              <div className="w-[180px]">
                <Select
                  value={statusFilter}
                  onValueChange={(val: any) => setStatusFilter(val)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Filtrar por status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os status</SelectItem>
                    <SelectItem value="pendente">Pendente</SelectItem>
                    <SelectItem value="atrasado">Atrasado</SelectItem>
                    <SelectItem value="entregue">Entregue</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="w-[190px]">
                <Select
                  value={refMonthFilter}
                  onValueChange={(val: string) => setRefMonthFilter(val)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Mês de referência" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os meses</SelectItem>
                    {availableMonths.map((m) => (
                      <SelectItem key={m.value} value={m.value}>
                        Ref: {m.yearMonth}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <Button
                onClick={() => setGrupoNfDialogOpen(true)}
                className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm font-medium"
              >
                <Sparkles className="h-4 w-4" /> Solicitações do Mês (Grupo NF)
              </Button>
              <Button
                onClick={() => {
                  setAccountantFilterMonth("periodo");
                  setAccountantDialogOpen(true);
                }}
                variant="outline"
                className="gap-1.5 border-emerald-600/30 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-600/20 dark:text-emerald-400 dark:hover:bg-emerald-950/20"
              >
                <FileText className="h-4 w-4" /> Enviar para Contador
              </Button>
              <Button onClick={handleOpenNewDialog} variant="outline" className="gap-1.5">
                <Plus className="h-4 w-4" /> Registrar Solicitação
              </Button>
            </div>
          </div>

          <Card>
            <CardContent className="p-0">
              {/* Barra de Ações em Lote */}
              {selectedRequestIds.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 bg-primary/10 border-b border-primary/20 px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-primary">
                      {selectedRequestIds.length} {selectedRequestIds.length === 1 ? "solicitação selecionada" : "solicitações selecionadas"}
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => setSelectedRequestIds([])}
                    >
                      Limpar seleção
                    </Button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => setBatchEditDialogOpen(true)}
                      className="gap-1.5 h-8 bg-primary hover:bg-primary/90 text-primary-foreground font-medium shadow-xs"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Editar em Lote
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isBatchUpdating}
                      onClick={handleBatchMarkDelivered}
                      className="gap-1.5 h-8 border-emerald-600/30 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-600/20 dark:text-emerald-400 dark:hover:bg-emerald-950/20"
                    >
                      <Check className="h-3.5 w-3.5" /> Marcar Entregues
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isBatchUpdating}
                      onClick={handleBatchUndoDelivered}
                      className="gap-1.5 h-8 text-muted-foreground hover:text-foreground"
                    >
                      Desmarcar Entrega
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isBatchUpdating}
                      onClick={handleBatchDelete}
                      className="gap-1.5 h-8 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Excluir
                    </Button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10 text-center">
                        <Checkbox
                          checked={
                            filteredRequests.length > 0 &&
                            filteredRequests.every((r) => selectedRequestIds.includes(r.id))
                          }
                          onCheckedChange={handleToggleSelectAllRequests}
                          aria-label="Selecionar todas as solicitações"
                        />
                      </TableHead>
                      <TableHead>Paciente</TableHead>
                      <TableHead>Documento</TableHead>
                      <TableHead>Responsável Solicitante</TableHead>
                      <TableHead>Profissional</TableHead>
                      <TableHead>Data Solicitação</TableHead>
                      <TableHead>Prazo Limite</TableHead>
                      <TableHead>Status / Tempo</TableHead>
                      <TableHead>Data Entrega</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRequests.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={10} className="h-24 text-center text-muted-foreground">
                          Nenhum registro encontrado.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredRequests.map((req) => {
                        const pacienteNome = req.paciente?.nome || "—";
                        const profNome = req.profissional?.nome || "Não atribuído";
                        const docTipo = req.tipo_documento?.nome || "Relatório de Evolução";
                        const hasPhone = !!req.profissional?.telefone;
                        const isSelected = selectedRequestIds.includes(req.id);
                        
                        return (
                          <TableRow key={req.id} className={cn("group transition-colors", isSelected && "bg-primary/5")}>
                            <TableCell className="w-10 text-center">
                              <Checkbox
                                checked={isSelected}
                                onCheckedChange={() => handleToggleSelectRequest(req.id)}
                                aria-label={`Selecionar ${pacienteNome}`}
                              />
                            </TableCell>
                            <TableCell className="font-medium">{pacienteNome}</TableCell>
                            <TableCell>
                              <div className="flex flex-col items-start gap-1">
                                <Badge variant="outline" className="font-normal border-primary/20 bg-primary/5 text-primary text-[11px] px-2 py-0.5 whitespace-nowrap">
                                  {docTipo}
                                </Badge>
                                {(() => {
                                  const isNf = docTipo.toLowerCase().includes("nota fiscal");
                                  if (!isNf) return null;
                                  const refMonths = extractInvoiceRefMonths(req);
                                  const valorFmt =
                                    req.valor_total !== null && req.valor_total !== undefined && Number(req.valor_total) > 0
                                      ? new Intl.NumberFormat("pt-BR", {
                                          style: "currency",
                                          currency: "BRL",
                                        }).format(Number(req.valor_total))
                                      : null;
                                  return (
                                    <div className="flex flex-wrap items-center gap-1">
                                      {refMonths.length > 0 ? (
                                        <span
                                          className="inline-flex items-center gap-1 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800 px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap"
                                          title={`Mês de referência da Nota Fiscal: ${refMonths.map(formatRefMonthShort).join(", ")}`}
                                        >
                                          <Calendar className="h-2.5 w-2.5 shrink-0" />
                                          Ref: {refMonths.map(formatRefMonthShort).join(", ")}
                                        </span>
                                      ) : (
                                        <span className="text-[10px] text-muted-foreground italic">
                                          Ref: não informada
                                        </span>
                                      )}
                                      {valorFmt && (
                                        <span className="text-[10px] font-mono font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                          {valorFmt}
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="font-medium">{req.responsavel_nome || "—"}</div>
                              {req.responsavel_cpf && (
                                <div className="text-[11px] text-muted-foreground font-mono">
                                  CPF: {formatCPF(req.responsavel_cpf)}
                                </div>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1.5">
                                <span className="truncate max-w-[120px]" title={profNome}>{profNome}</span>
                                {hasPhone && req.statusLabel !== "entregue" && (
                                  <a
                                    href={getWhatsAppReminderLink(req)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:hover:bg-emerald-900/30 transition-colors"
                                    title={`Lembrar ${profNome} no WhatsApp`}
                                  >
                                    <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24">
                                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L0 24l6.335-1.662c1.746.953 3.71 1.458 5.704 1.46h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                                    </svg>
                                  </a>
                                )}
                              </div>
                            </TableCell>
                            <TableCell>
                              {req.data_solicitacao
                                ? format(parseISO(req.data_solicitacao), "dd/MM/yyyy")
                                : "—"}
                            </TableCell>
                            <TableCell>
                              {req.data_limite
                                ? format(parseISO(req.data_limite), "dd/MM/yyyy")
                                : "—"}
                            </TableCell>
                            <TableCell>
                              {req.statusLabel === "entregue" ? (
                                <Badge className="bg-emerald-500 hover:bg-emerald-600 gap-1 text-white border-0">
                                  <Check className="h-3 w-3" /> Entregue
                                </Badge>
                              ) : req.statusLabel === "atrasado" ? (
                                <Badge variant="destructive" className="gap-1">
                                  <AlertTriangle className="h-3 w-3" /> Atrasado ({req.diasAtraso}d)
                                </Badge>
                              ) : (
                                <Badge variant="secondary" className="bg-amber-100 text-amber-800 hover:bg-amber-100/80 gap-1 dark:bg-amber-950/40 dark:text-amber-300 border-0">
                                  <Clock className="h-3 w-3" /> {req.diasRestantes === 0 ? "Hoje!" : `${req.diasRestantes}d restantes`}
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell>
                              {req.data_entrega
                                ? format(parseISO(req.data_entrega), "dd/MM/yyyy")
                                : "—"}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end items-center gap-1 opacity-90 group-hover:opacity-100">
                                {req.data_entrega ? (
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                    title="Desmarcar como Entregue"
                                    onClick={() => handleQuickUndoDeliver(req.id)}
                                    disabled={toggleDeliveryMutation.isPending}
                                  >
                                    <Undo2 className="h-4 w-4" />
                                  </Button>
                                ) : (
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-8 w-8 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
                                    title="Marcar como Entregue hoje"
                                    onClick={() => handleQuickDeliver(req.id)}
                                    disabled={toggleDeliveryMutation.isPending}
                                  >
                                    <Check className="h-4 w-4" />
                                  </Button>
                                )}
                                
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                  title="Editar registro"
                                  onClick={() => handleOpenEditDialog(req)}
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                  title="Excluir registro"
                                  onClick={() => handleDeleteRequest(req.id, pacienteNome)}
                                  disabled={deleteMutation.isPending}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="aba-evolucao" className="mt-4 space-y-6">
          <Card>
            <CardContent className="flex flex-wrap items-end gap-4 p-4">
              <div className="space-y-1.5 flex-1 min-w-[240px]">
                <Label>Paciente</Label>
                <Select
                  value={selectedAbaPacienteId}
                  onValueChange={setSelectedAbaPacienteId}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o paciente..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">✨ Todos os Pacientes (Visão Geral de Planos ABA)</SelectItem>
                    {abaPatients.map((p: any) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.nome} {p.hasSavedPlans ? "• (Possui Registros)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5 w-[140px]">
                <Label>Data Início</Label>
                <Input
                  type="date"
                  value={abaInicio}
                  onChange={(e) => setAbaInicio(e.target.value)}
                />
              </div>

              <div className="space-y-1.5 w-[140px]">
                <Label>Data Fim</Label>
                <Input
                  type="date"
                  value={abaFim}
                  onChange={(e) => setAbaFim(e.target.value)}
                />
              </div>

              <div className="flex gap-2">
                {selectedAbaPacienteId && selectedAbaPacienteId !== "todos" && (
                  <Button
                    onClick={handlePrintConsolidated}
                    disabled={chartData.length === 0}
                    className="gap-1.5 bg-purple-600 hover:bg-purple-700 text-white font-semibold"
                  >
                    <Printer className="h-4 w-4" /> Gerar PDF da Evolução
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {isLoadingAba ? (
            <div className="p-8 text-center text-muted-foreground">
              Carregando sessões e planos ABA...
            </div>
          ) : chartData.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-muted-foreground flex flex-col items-center justify-center">
                <Activity className="h-12 w-12 text-slate-400 mb-2" />
                <p className="font-semibold text-slate-600 dark:text-slate-300">Nenhum registro de Plano ABA encontrado</p>
                <p className="text-xs max-w-sm mt-1">Não foram encontrados agendamentos com Plano ABA preenchido no período selecionado.</p>
              </CardContent>
            </Card>
          ) : selectedAbaPacienteId === "todos" ? (
            <>
              {/* Summary Metrics for All Patients */}
              <div className="grid gap-3 sm:grid-cols-3">
                <RelatorioStat
                  icon={Activity}
                  label="Total de Planos ABA Registrados"
                  value={String(chartData.length)}
                />
                <RelatorioStat
                  icon={Users}
                  label="Pacientes Distintos com Planos ABA"
                  value={String(new Set(chartData.map((c: any) => c.pacienteId)).size)}
                  variant="info"
                />
                <RelatorioStat
                  icon={TrendingUp}
                  label="Média Geral de Respostas Independentes (RI)"
                  value={`${abaMetrics.avgRI}%`}
                  variant="success"
                />
              </div>

              {/* Master Table of All Recorded ABA Plans */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base font-bold flex items-center gap-2">
                      <Activity className="h-5 w-5 text-purple-600" />
                      Todos os Planos ABA Registrados
                    </CardTitle>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Lista consolidada de todos os registros de Plano ABA salvos em agendamentos.
                    </p>
                  </div>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Paciente</TableHead>
                          <TableHead>Data / Hora</TableHead>
                          <TableHead>Terapeuta</TableHead>
                          <TableHead>Supervisor ABA</TableHead>
                          <TableHead className="text-center">Programas</TableHead>
                          <TableHead className="text-center">Desempenho (% RI)</TableHead>
                          <TableHead className="text-right">Ações</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {tableSessions.map((session: any) => (
                          <TableRow key={session.id} className="group hover:bg-muted/30">
                            <TableCell className="font-bold text-foreground">
                              <button
                                type="button"
                                className="text-left hover:text-purple-600 hover:underline cursor-pointer flex items-center gap-1.5"
                                onClick={() => setSelectedAbaPacienteId(session.pacienteId)}
                                title="Filtrar evolução deste paciente"
                              >
                                {session.pacienteNome}
                              </button>
                            </TableCell>
                            <TableCell className="font-mono text-xs">{session.dataCompleta}</TableCell>
                            <TableCell>{session.profissional}</TableCell>
                            <TableCell>{session.supervisor}</TableCell>
                            <TableCell className="text-center font-mono font-semibold">
                              {session.plano?.programas?.length || 0}
                            </TableCell>
                            <TableCell className="text-center">
                              <Badge className={cn("border-0 text-white font-bold", 
                                session.pctRI >= 80 ? "bg-emerald-500 hover:bg-emerald-600" :
                                session.pctRI >= 50 ? "bg-amber-500 hover:bg-amber-600" :
                                "bg-rose-500 hover:bg-rose-600"
                              )}>
                                {session.pctRI}% RI
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end items-center gap-1.5 opacity-90 group-hover:opacity-100">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 px-2 text-xs font-semibold gap-1"
                                  title="Visualizar Ficha da Sessão"
                                  onClick={() => {
                                    setViewAbaSession(session);
                                    setViewAbaOpen(true);
                                  }}
                                >
                                  <Eye className="h-3.5 w-3.5 text-purple-600" /> Ver
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 px-2 text-xs font-semibold gap-1 border-purple-200 text-purple-700 hover:bg-purple-50"
                                  title="Editar Plano ABA"
                                  onClick={() => {
                                    setEditAbaSession(session);
                                    setEditAbaOpen(true);
                                  }}
                                >
                                  <Pencil className="h-3.5 w-3.5" /> Editar
                                </Button>
                                <Button
                                  size="sm"
                                  className="h-8 px-2 text-xs font-bold gap-1 bg-indigo-600 hover:bg-indigo-700 text-white"
                                  title="Salvar como PDF / Imprimir"
                                  onClick={() => handlePrintSession(session)}
                                >
                                  <Printer className="h-3.5 w-3.5" /> PDF
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                                  title="Baixar Planilha CSV"
                                  onClick={() => downloadSessionCSV(session)}
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </>
          ) : (
            <>
              {/* Individual Patient Evolution View */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <RelatorioStat
                  icon={Activity}
                  label="Sessões ABA no Período"
                  value={String(chartData.length)}
                />
                <RelatorioStat
                  icon={TrendingUp}
                  label="Desempenho Médio (Respostas Independentes - RI)"
                  value={`${abaMetrics.avgRI}%`}
                  variant="success"
                />
                <RelatorioStat
                  icon={Calendar}
                  label="Último Atendimento"
                  value={tableSessions[0]?.dataCompleta.split(' ')[0] || "—"}
                />
              </div>

              {/* Graphs Panel */}
              <div className="grid gap-6 grid-cols-1 lg:grid-cols-2">
                
                {/* Graph 1: Overall Evolution */}
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm font-bold flex items-center gap-1.5">
                      <TrendingUp className="h-4 w-4 text-primary" />
                      Evolução Geral (% de Respostas)
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="h-[280px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="dataLabel" tickMargin={8} />
                        <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                        <RechartsTooltip formatter={(v: any) => [`${v}%`]} />
                        <RechartsLegend verticalAlign="top" height={36} />
                        <Line
                          type="monotone"
                          dataKey="pctRI"
                          name="Independente (RI)"
                          stroke="#10b981"
                          strokeWidth={3}
                          dot={{ r: 4 }}
                          activeDot={{ r: 6 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="pctAP"
                          name="Ajuda Parcial (AP)"
                          stroke="#f59e0b"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="pctAT"
                          name="Ajuda Total (AT)"
                          stroke="#f43f5e"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                        <Line
                          type="monotone"
                          dataKey="pctE"
                          name="Erro (E)"
                          stroke="#6366f1"
                          strokeWidth={2}
                          dot={{ r: 3 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                {/* Graph 2: Program Specific Progression */}
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-sm font-bold flex items-center gap-1.5">
                      <Activity className="h-4 w-4 text-purple-600" />
                      Evolução por Programa (% RI)
                    </CardTitle>
                    {uniquePrograms.length > 0 && (
                      <Select value={selectedAbaProgram} onValueChange={setSelectedAbaProgram}>
                        <SelectTrigger className="h-7 text-xs w-[180px]">
                          <SelectValue placeholder="Selecione o programa..." />
                        </SelectTrigger>
                        <SelectContent>
                          {uniquePrograms.map((name) => (
                            <SelectItem key={name} value={name} className="text-xs">
                              {name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </CardHeader>
                  <CardContent className="h-[280px]">
                    {selectedAbaProgram ? (
                      programChartData.length > 0 ? (
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={programChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="dataLabel" tickMargin={8} />
                            <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
                            <RechartsTooltip formatter={(v: any) => [`${v}% RI`]} />
                            <Line
                              type="monotone"
                              dataKey="pctRI"
                              name={selectedAbaProgram}
                              stroke="#8b5cf6"
                              strokeWidth={3}
                              dot={{ r: 4 }}
                              activeDot={{ r: 6 }}
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      ) : (
                        <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                          Sem dados de tentativas registradas para este programa.
                        </div>
                      )
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                        Nenhum programa selecionado.
                      </div>
                    )}
                  </CardContent>
                </Card>

              </div>

              {/* Sessions List */}
              <Card>
                <CardHeader>
                  <CardTitle>Histórico de Registros de Sessões ABA</CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Data / Hora</TableHead>
                          <TableHead>Terapeuta</TableHead>
                          <TableHead>Supervisor ABA</TableHead>
                          <TableHead className="text-center">Respostas Realizadas</TableHead>
                          <TableHead className="text-center">Desempenho (% RI)</TableHead>
                          <TableHead className="text-right">Ações</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {tableSessions.map((session: any) => (
                          <TableRow key={session.id} className="group">
                            <TableCell className="font-semibold">{session.dataCompleta}</TableCell>
                            <TableCell>{session.profissional}</TableCell>
                            <TableCell>{session.supervisor}</TableCell>
                            <TableCell className="text-center font-mono">{session.totRespostas}</TableCell>
                            <TableCell className="text-center">
                              <Badge className={cn("border-0 text-white font-bold", 
                                session.pctRI >= 80 ? "bg-emerald-500 hover:bg-emerald-600" :
                                session.pctRI >= 50 ? "bg-amber-500 hover:bg-amber-600" :
                                "bg-rose-500 hover:bg-rose-600"
                              )}>
                                {session.pctRI}% RI
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end items-center gap-1.5 opacity-90 group-hover:opacity-100">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 px-2.5 text-xs font-semibold gap-1.5"
                                  title="Visualizar Sessão"
                                  onClick={() => {
                                    setViewAbaSession(session);
                                    setViewAbaOpen(true);
                                  }}
                                >
                                  <Eye className="h-3.5 w-3.5" /> Visualizar
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 px-2.5 text-xs font-semibold gap-1.5 border-purple-200 text-purple-700 hover:bg-purple-50"
                                  title="Editar Plano ABA"
                                  onClick={() => {
                                    setEditAbaSession(session);
                                    setEditAbaOpen(true);
                                  }}
                                >
                                  <Pencil className="h-3.5 w-3.5" /> Editar
                                </Button>
                                <Button
                                  size="sm"
                                  className="h-8 px-2.5 text-xs font-bold gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white"
                                  title="Salvar como PDF / Imprimir"
                                  onClick={() => handlePrintSession(session)}
                                >
                                  <Printer className="h-3.5 w-3.5" /> Gerar PDF
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                                  title="Baixar Planilha CSV"
                                  onClick={() => downloadSessionCSV(session)}
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>
      </Tabs>

      {/* Dialog for viewing read-only Plano ABA session details */}
      <Dialog open={viewAbaOpen} onOpenChange={setViewAbaOpen}>
        <DialogContent className="w-full max-w-full sm:max-w-[95vw] sm:w-[1400px] max-h-[92vh] flex flex-col p-6 border rounded-xl bg-background overflow-hidden">
          {viewAbaSession && (
            <>
              <DialogHeader className="border-b pb-3 flex flex-row items-center justify-between">
                <div>
                  <DialogTitle className="text-lg font-bold flex items-center gap-2">
                    <Activity className="h-5 w-5 text-purple-600" />
                    Plano ABA — Detalhamento da Sessão
                  </DialogTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Visualização em modo de leitura dos dados gravados na sessão.
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs font-semibold gap-1.5 text-indigo-600 hover:text-indigo-700 border-indigo-200"
                    onClick={() => handlePrintSession(viewAbaSession)}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Gerar PDF / Imprimir
                  </Button>
                </div>
              </DialogHeader>

              <div className="flex-1 grid grid-cols-1 xl:grid-cols-4 gap-6 py-3 overflow-y-auto min-h-0">
                {/* Spreadsheet Table (3 columns) */}
                <div className="xl:col-span-3 flex flex-col min-h-0 bg-slate-50/50 dark:bg-slate-900/10 rounded-xl border p-4 space-y-3">
                  <div className="border rounded-lg overflow-auto bg-white dark:bg-slate-950 shadow-sm relative flex-1 min-h-[300px]">
                    <table className="w-full text-left border-collapse table-fixed">
                      <thead>
                        <tr className="bg-slate-100/80 dark:bg-slate-900 border-b text-[10px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider sticky top-0 z-20">
                          <th className="w-10 p-1 text-center sticky left-0 bg-slate-100 dark:bg-slate-900 border-r z-30">Nº</th>
                          <th className="w-[180px] md:w-[240px] p-1 sticky left-10 bg-slate-100 dark:bg-slate-900 border-r z-30">Programas</th>
                          <th className="w-[120px] md:w-[160px] p-2 text-center border-r">Descrição</th>
                          <th className="w-[50px] md:w-[60px] p-2 text-center border-r">Tents</th>
                          
                          {Array.from({ length: viewAbaSession.plano?.tentativas_max || 19 }).map((_, i) => (
                            <th key={i} className="w-8 p-1 text-center font-mono border-r">
                              {i + 1}
                            </th>
                          ))}
                          
                          <th className="w-10 p-1 text-center bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-700 border-r">RI</th>
                          <th className="w-10 p-1 text-center bg-amber-50/50 dark:bg-amber-950/20 text-amber-700 border-r">AP</th>
                          <th className="w-10 p-1 text-center bg-rose-50/50 dark:bg-rose-950/20 text-rose-700 border-r">AT</th>
                          <th className="w-10 p-1 text-center bg-indigo-50/50 dark:bg-indigo-950/20 text-indigo-700">E</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y text-xs">
                        {(viewAbaSession.plano?.programas || []).map((prog: any, index: number) => {
                          let ri = 0, ap = 0, at = 0, e = 0;
                          
                          return (
                            <tr key={prog.id || index} className="hover:bg-slate-50/60 dark:hover:bg-slate-900/30">
                              <td className="p-1 text-center font-semibold font-mono border-r bg-white dark:bg-slate-950 sticky left-0 z-10 text-[10px]">
                                {index + 1}
                              </td>
                              <td className="p-2 border-r bg-white dark:bg-slate-950 sticky left-10 z-10 font-medium truncate max-w-[200px]" title={prog.nome}>
                                {prog.nome}
                              </td>
                              <td className="p-2 border-r text-slate-500 truncate max-w-[150px]" title={prog.descricao}>
                                {prog.descricao || "—"}
                              </td>
                              <td className="p-1.5 border-r text-center font-mono text-slate-600">
                                {prog.tentativas_prog || 12}
                              </td>
                              
                              {Array.from({ length: viewAbaSession.plano?.tentativas_max || 19 }).map((_, i) => {
                                const trialNum = i + 1;
                                const isDisabled = trialNum > (prog.tentativas_prog || 12);
                                const res = prog.respostas?.[trialNum] || "";
                                
                                if (!isDisabled) {
                                  if (res === "RI") ri++;
                                  else if (res === "AP") ap++;
                                  else if (res === "AT") at++;
                                  else if (res === "E") e++;
                                }

                                let cellClass = "text-slate-300";
                                let cellContent = "-";
                                
                                if (isDisabled) {
                                  cellContent = "";
                                  cellClass = "bg-slate-100/50 dark:bg-slate-900/40 cursor-not-allowed";
                                } else if (res === "RI") {
                                  cellContent = "RI";
                                  cellClass = "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-bold";
                                } else if (res === "AP") {
                                  cellContent = "AP";
                                  cellClass = "bg-amber-500/15 text-amber-700 dark:text-amber-400 font-bold";
                                } else if (res === "AT") {
                                  cellContent = "AT";
                                  cellClass = "bg-rose-500/15 text-rose-700 dark:text-rose-400 font-bold";
                                } else if (res === "E") {
                                  cellContent = "E";
                                  cellClass = "bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 font-bold";
                                }

                                return (
                                  <td key={i} className={cn("p-0.5 border-r text-center font-mono text-[10px]", cellClass)}>
                                    {cellContent}
                                  </td>
                                );
                              })}
                              
                              <td className="p-1 border-r text-center font-bold bg-emerald-50/10 text-emerald-600 font-mono">{ri}</td>
                              <td className="p-1 border-r text-center font-bold bg-amber-50/10 text-amber-600 font-mono">{ap}</td>
                              <td className="p-1 border-r text-center font-bold bg-rose-50/10 text-rose-600 font-mono">{at}</td>
                              <td className="p-1 text-center font-bold bg-indigo-50/10 text-indigo-600 font-mono">{e}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Sidebar details (1 column) */}
                <div className="flex flex-col gap-4 overflow-y-auto pr-1 min-h-0">
                  <div className="bg-slate-50 dark:bg-slate-900/50 border rounded-xl p-4 space-y-3">
                    <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider border-b pb-1.5">
                      Ficha da Sessão
                    </h4>
                    <div className="space-y-2 text-xs">
                      <div>
                        <span className="font-semibold block text-slate-500">Paciente:</span>
                        <span className="font-bold text-sm text-foreground">
                          {activePatients.find((p: any) => p.id === selectedAbaPacienteId)?.nome || ""}
                        </span>
                      </div>
                      <div>
                        <span className="font-semibold block text-slate-500">Terapeuta:</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200">{viewAbaSession.profissional}</span>
                      </div>
                      <div>
                        <span className="font-semibold block text-slate-500">Supervisor ABA:</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200">{viewAbaSession.supervisor}</span>
                      </div>
                      <div>
                        <span className="font-semibold block text-slate-500">Data e Hora:</span>
                        <span className="font-mono">{viewAbaSession.dataCompleta}</span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-900/50 border rounded-xl p-4 space-y-2">
                    <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider border-b pb-1.5">
                      Reforçadores Utilizados
                    </h4>
                    <ul className="text-xs list-disc list-inside space-y-1 text-slate-700 dark:text-slate-300">
                      {(viewAbaSession.plano?.avaliacoes_preferencia || []).length > 0 ? (
                        (viewAbaSession.plano?.avaliacoes_preferencia || []).map((item: string, i: number) => (
                          <li key={i}>{item}</li>
                        ))
                      ) : (
                        <span className="text-muted-foreground italic">Nenhum cadastrado</span>
                      )}
                    </ul>
                  </div>

                  <div className="bg-slate-50 dark:bg-slate-900/50 border rounded-xl p-4 space-y-2 flex-1 flex flex-col min-h-[150px]">
                    <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider border-b pb-1.5">
                      Medicação / Observações
                    </h4>
                    <p className="text-xs text-slate-700 dark:text-slate-300 italic whitespace-pre-wrap flex-1">
                      {viewAbaSession.plano?.observacoes_medica || "Nenhuma observação registrada."}
                    </p>
                  </div>
                </div>
              </div>

              <DialogFooter className="border-t pt-4">
                <Button type="button" onClick={() => setViewAbaOpen(false)}>
                  Fechar Visualização
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={dialogOpen} onOpenChange={(open) => !open && setDialogOpen(false)}>
        <DialogContent className="sm:max-w-[500px]">
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>
                {editingRequest ? "Editar Solicitação" : "Nova Solicitação"}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-4 max-h-[65vh] overflow-y-auto pr-2">
              {/* 1 - TIPO DE DOCUMENTO */}
              <div className="space-y-2">
                <Label htmlFor="tipo_documento_id">1. Tipo de Documento</Label>
                <div className="flex gap-2">
                  <div className="flex-1">
                    <Select
                      value={formData.tipo_documento_id}
                      onValueChange={handleTipoDocumentoChange}
                    >
                      <SelectTrigger id="tipo_documento_id">
                        <SelectValue placeholder="Selecione o tipo de documento" />
                      </SelectTrigger>
                      <SelectContent>
                        {tiposDocumento.map((t: any) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.nome}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    title="Gerenciar tipos de documento"
                    onClick={() => setManageTypesOpen(true)}
                  >
                    <Settings className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* 2 - MESES DE REFERÊNCIA (QUANDO NOTA FISCAL) */}
              {isTipoNotaFiscal && (
                <div className="space-y-2 rounded-lg border border-primary/20 bg-primary/[0.03] p-3 animate-in fade-in slide-in-from-top-2 duration-200">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold flex items-center gap-1.5 text-primary">
                      <Calendar className="h-3.5 w-3.5" />
                      2. Meses de Referência da Nota Fiscal
                    </Label>
                    <span className="text-[11px] text-muted-foreground font-medium">
                      {formData.meses_referencia.length === 0
                        ? "Nenhum mês selecionado"
                        : `${formData.meses_referencia.length} ${formData.meses_referencia.length === 1 ? "mês selecionado" : "meses selecionados"}`}
                    </span>
                  </div>

                  {/* Atalhos Rápidos */}
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-muted-foreground mr-0.5">Atalhos:</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 text-[10px] px-2 rounded-full"
                      onClick={() => selectMonthPreset("current")}
                    >
                      Mês Atual
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 text-[10px] px-2 rounded-full"
                      onClick={() => selectMonthPreset("previous")}
                    >
                      Mês Anterior
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 text-[10px] px-2 rounded-full"
                      onClick={() => selectMonthPreset("last2")}
                    >
                      Últimos 2 Meses
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 text-[10px] px-2 rounded-full"
                      onClick={() => selectMonthPreset("last3")}
                    >
                      Últimos 3 Meses
                    </Button>
                  </div>

                  {/* Grade de Pílulas de Meses */}
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 pt-1">
                    {availableMonths.map((m) => {
                      const isSelected = formData.meses_referencia.includes(m.value);
                      return (
                        <button
                          key={m.value}
                          type="button"
                          onClick={() => toggleMonth(m.value)}
                          className={cn(
                            "flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs font-medium border transition-all cursor-pointer",
                            isSelected
                              ? "bg-primary text-primary-foreground border-primary shadow-sm"
                              : "bg-background hover:bg-secondary border-border text-foreground"
                          )}
                        >
                          <span>{m.label}</span>
                          {isSelected && <Check className="h-3 w-3 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 3 - VALOR TOTAL (R$) COM SOMA AUTOMÁTICA */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="valor_total">3. Valor Total (R$)</Label>
                  <div className="flex items-center gap-2">
                    {isCalculatingTotal && (
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1 animate-pulse">
                        <Loader2 className="h-3 w-3 animate-spin text-primary" />
                        Calculando soma...
                      </span>
                    )}
                    {formData.paciente_id && (
                      <button
                        type="button"
                        onClick={() => {
                          const prevMonth = format(subMonths(new Date(), 1), "yyyy-MM");
                          const monthsToCalc = isTipoNotaFiscal && formData.meses_referencia.length > 0
                            ? formData.meses_referencia
                            : (formData.meses_referencia.length > 0 ? formData.meses_referencia : [prevMonth]);
                          calcTotalForMonths(monthsToCalc, formData.paciente_id);
                        }}
                        className="text-[11px] text-primary hover:underline font-medium cursor-pointer"
                        title="Recalcular a soma dos meses selecionados"
                      >
                        Recalcular
                      </button>
                    )}
                  </div>
                </div>
                <Input
                  id="valor_total"
                  type="number"
                  step="0.01"
                  value={formData.valor_total}
                  onChange={(e) => setFormData((prev) => ({ ...prev, valor_total: e.target.value }))}
                  placeholder="0.00"
                />
                {calculationSummary && (
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1 pt-0.5">
                    <InfoIcon className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span>{calculationSummary}</span>
                  </p>
                )}
              </div>

              {/* 4 - PACIENTE E RESPONSÁVEL SOLICITANTE */}
              <div className="space-y-3 rounded-lg border bg-muted/15 p-3.5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="paciente_id">4. Paciente</Label>
                    {selectedPatientData && (
                      <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <Users className="h-3 w-3 text-primary" />
                        Cadastro vinculado
                      </span>
                    )}
                  </div>
                  <Select
                    value={formData.paciente_id}
                    onValueChange={handleSelectPatient}
                    disabled={!!editingRequest}
                  >
                    <SelectTrigger id="paciente_id">
                      <SelectValue placeholder="Selecione o paciente" />
                    </SelectTrigger>
                    <SelectContent>
                      {activePatients.map((p: any) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {formData.paciente_id && (
                  <div className="space-y-3 pt-2 border-t border-border/60 animate-in fade-in slide-in-from-top-2 duration-200">
                    {/* ESCOLHA DO RESPONSÁVEL */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                          <span>Responsável Solicitante</span>
                          {suggestedResponsibles.length > 1 && (
                            <span className="text-[10px] text-muted-foreground font-normal">
                              (selecione um abaixo)
                            </span>
                          )}
                        </Label>
                        {isResponsavelFromCadastro ? (
                          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-0.5 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                            <Check className="h-3 w-3" /> Puxado do cadastro
                          </span>
                        ) : (
                          <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium flex items-center gap-0.5 bg-amber-50 dark:bg-amber-950/40 px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800">
                            {formData.responsavel_nome ? "Personalizado (será salvo)" : "Pendente de escolha"}
                          </span>
                        )}
                      </div>

                      {suggestedResponsibles.length > 1 && !formData.responsavel_nome && (
                        <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium bg-amber-500/10 p-1.5 rounded border border-amber-500/20">
                          Clique no responsável que constará na nota fiscal:
                        </p>
                      )}

                      {suggestedResponsibles.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {suggestedResponsibles.map((resp: any) => {
                            const isSelected =
                              (formData.responsavel_id && (formData.responsavel_id === resp.id || formData.responsavel_id === resp.rawId)) ||
                              (formData.responsavel_nome && formData.responsavel_nome.trim().toLowerCase() === resp.nome.trim().toLowerCase());
                            return (
                              <button
                                key={resp.id}
                                type="button"
                                onClick={() => handlePickResponsible(resp)}
                                className={cn(
                                  "text-xs px-3 py-1.5 rounded-lg border flex items-center gap-2 transition-all cursor-pointer font-medium",
                                  isSelected
                                    ? "bg-primary text-primary-foreground border-primary shadow-sm ring-2 ring-primary/30 font-semibold"
                                    : "bg-card hover:bg-secondary/80 border-border text-foreground hover:border-primary/50"
                                )}
                              >
                                <UserCheck className={cn("h-3.5 w-3.5 shrink-0", isSelected ? "text-primary-foreground" : "text-muted-foreground")} />
                                <span>{resp.nome}</span>
                                {resp.parentesco && (
                                  <span className="opacity-80 text-[10px]">({resp.parentesco})</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">
                          Nenhum responsável cadastrado na ficha do paciente. Preencha abaixo para cadastrar.
                        </p>
                      )}
                    </div>

                    {/* DADOS SALVOS DO RESPONSÁVEL: NOME, CPF, E-MAIL, ENDEREÇO */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="responsavel_nome" className="text-xs">
                          Nome do Responsável
                        </Label>
                        <Input
                          id="responsavel_nome"
                          value={formData.responsavel_nome}
                          onChange={(e) => setFormData((prev) => ({ ...prev, responsavel_nome: e.target.value }))}
                          placeholder="Nome do responsável"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="responsavel_cpf" className="text-xs">
                          CPF do Responsável
                        </Label>
                        <Input
                          id="responsavel_cpf"
                          value={formData.responsavel_cpf}
                          onChange={(e) => {
                            const formatted = formatCPF(e.target.value);
                            setFormData((prev) => ({ ...prev, responsavel_cpf: formatted }));
                          }}
                          placeholder="000.000.000-00"
                          maxLength={14}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="responsavel_email" className="text-xs">
                          E-mail do Responsável
                        </Label>
                        <Input
                          id="responsavel_email"
                          type="email"
                          value={formData.responsavel_email}
                          onChange={(e) => setFormData((prev) => ({ ...prev, responsavel_email: e.target.value }))}
                          placeholder="exemplo@email.com"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="responsavel_endereco" className="text-xs">
                          Endereço do Responsável
                        </Label>
                        <Input
                          id="responsavel_endereco"
                          value={formData.responsavel_endereco}
                          onChange={(e) => setFormData((prev) => ({ ...prev, responsavel_endereco: e.target.value }))}
                          placeholder="Rua, número, bairro, cidade..."
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 6 - ESPECIALIDADES ATENDIDAS */}
              <div className="space-y-2">
                <Label htmlFor="especialidades">6. Especialidades Atendidas</Label>
                <Input
                  id="especialidades"
                  value={formData.especialidades}
                  onChange={(e) => setFormData((prev) => ({ ...prev, especialidades: e.target.value }))}
                  placeholder="Ex: Fonoaudiologia, Terapia Ocupacional..."
                />

                {patientConsultationSpecialties.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1 items-center">
                    <span className="text-[10px] text-muted-foreground mr-1">Sugestões das consultas:</span>
                    {patientConsultationSpecialties.map((spec: string) => {
                      const isSelected = formData.especialidades
                        .toLowerCase()
                        .split(",")
                        .map((s) => s.trim())
                        .includes(spec.toLowerCase());
                      return (
                        <Button
                          key={spec}
                          type="button"
                          variant="outline"
                          size="sm"
                          className={cn(
                            "text-[10px] px-2 py-0.5 h-auto rounded-full border transition-colors",
                            isSelected
                              ? "bg-primary text-primary-foreground border-primary font-medium"
                              : "bg-secondary/50 hover:bg-secondary border-transparent text-foreground"
                          )}
                          onClick={() => handleToggleSpecialty(spec)}
                        >
                          {isSelected ? `✓ ${spec}` : `+ ${spec}`}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 7 - PROFISSIONAL RESPONSÁVEL */}
              <div className="space-y-2">
                <Label htmlFor="profissional_id">7. Profissional Responsável</Label>
                <Select
                  value={formData.profissional_id || "none"}
                  onValueChange={(val) => setFormData((prev) => ({ ...prev, profissional_id: val === "none" ? "" : val }))}
                >
                  <SelectTrigger id="profissional_id">
                    <SelectValue placeholder="Selecione o profissional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum profissional</SelectItem>
                    {activeProfsForPeriod.map((p: any) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {suggestedProfessionals.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1 items-center">
                    <span className="text-[10px] text-muted-foreground mr-1">Vinculados ao paciente:</span>
                    {suggestedProfessionals.map((p: any) => {
                      const isSelected = formData.profissional_id === p.id;
                      return (
                        <Button
                          key={p.id}
                          type="button"
                          variant="outline"
                          size="sm"
                          className={cn(
                            "text-[10px] px-2 py-0.5 h-auto rounded-full border transition-colors",
                            isSelected
                              ? "bg-primary text-primary-foreground border-primary font-medium"
                              : "bg-secondary/50 hover:bg-secondary border-transparent text-foreground"
                          )}
                          onClick={() => setFormData((prev) => ({ ...prev, profissional_id: p.id }))}
                        >
                          {p.nome}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 8 - DEMAIS CAMPOS (DATA DE SOLICITAÇÃO, PRAZO LIMITE, OBSERVAÇÕES) */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="data_solicitacao">Data de Solicitação</Label>
                  <Input
                    id="data_solicitacao"
                    type="date"
                    value={formData.data_solicitacao}
                    onChange={(e) => handleDataSolicitacaoChange(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="data_limite">Prazo de Entrega (10 dias)</Label>
                  <Input
                    id="data_limite"
                    type="date"
                    value={formData.data_limite}
                    disabled
                    className="bg-muted text-muted-foreground cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="observacoes">Observações (Opcional)</Label>
                <Textarea
                  id="observacoes"
                  value={formData.observacoes}
                  onChange={(e) => setFormData((prev) => ({ ...prev, observacoes: e.target.value }))}
                  placeholder="Ex: Responsável solicitou nota para reembolso/declaração..."
                  rows={3}
                />
              </div>

              {/* Opção para manter no grupo fixo de notas fiscais */}
              {isTipoNotaFiscal && (
                <div className="flex items-center gap-2 rounded-lg border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/20 p-3">
                  <Checkbox
                    id="manter_grupo_nf"
                    checked={manterNoGrupoNf}
                    onCheckedChange={(c) => setManterNoGrupoNf(!!c)}
                  />
                  <Label htmlFor="manter_grupo_nf" className="text-xs cursor-pointer text-indigo-950 dark:text-indigo-200 font-medium">
                    Manter este paciente no <strong>Grupo Recorrente de Notas Fiscais</strong> (solicitações mensais)
                  </Label>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Salvando..." : "Salvar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog for managing custom document types */}
      <Dialog open={manageTypesOpen} onOpenChange={setManageTypesOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Gerenciar Tipos de Documento</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="flex gap-2">
              <Input
                value={newTypeName}
                onChange={(e) => setNewTypeName(e.target.value)}
                placeholder="Novo tipo de documento..."
              />
              <Button
                type="button"
                onClick={() => {
                  if (newTypeName.trim()) {
                    addTipoMutation.mutate(newTypeName.trim());
                  }
                }}
                disabled={addTipoMutation.isPending}
              >
                Adicionar
              </Button>
            </div>

            <div className="border rounded-md divide-y max-h-[220px] overflow-y-auto">
              {tiposDocumento.length === 0 ? (
                <div className="p-4 text-center text-sm text-muted-foreground">
                  Nenhum tipo cadastrado.
                </div>
              ) : (
                tiposDocumento.map((tipo: any) => (
                  <div key={tipo.id} className="flex items-center justify-between p-2.5">
                    {editingTypeId === tipo.id ? (
                      <div className="flex items-center gap-2 flex-1 mr-2">
                        <Input
                          value={editingTypeName}
                          onChange={(e) => setEditingTypeName(e.target.value)}
                          className="h-8 py-1"
                        />
                        <Button
                          size="sm"
                          className="h-8 px-2"
                          onClick={() => {
                            if (editingTypeName.trim()) {
                              updateTipoMutation.mutate({ id: tipo.id, nome: editingTypeName.trim() });
                            }
                          }}
                          disabled={updateTipoMutation.isPending}
                        >
                          Salvar
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2"
                          onClick={() => {
                            setEditingTypeId("");
                            setEditingTypeName("");
                          }}
                        >
                          Cancelar
                        </Button>
                      </div>
                    ) : (
                      <>
                        <span className="text-sm font-medium">{tipo.nome}</span>
                        <div className="flex items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            onClick={() => {
                              setEditingTypeId(tipo.id);
                              setEditingTypeName(tipo.nome);
                            }}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            onClick={() => {
                              if (confirm(`Tem certeza que deseja excluir o tipo "${tipo.nome}"? registros que o utilizam ficarão "Não definido".`)) {
                                deleteTipoMutation.mutate(tipo.id);
                              }
                            }}
                            disabled={deleteTipoMutation.isPending}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setManageTypesOpen(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog for sending invoices to Accountant */}
      <Dialog open={accountantDialogOpen} onOpenChange={setAccountantDialogOpen}>
        <DialogContent className="sm:max-w-[620px] max-h-[90vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-6 pb-3 border-b">
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-emerald-600" />
              Enviar Notas ao Contador
            </DialogTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Revise as notas fiscais do período, selecione os itens desejados e dispare para a contabilidade com um clique.
            </p>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {/* Filtro do Período/Mês */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-muted/20 p-3.5 rounded-xl border">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-primary" />
                  Filtrar por Mês de Referência
                </Label>
                <Select
                  value={accountantFilterMonth || "periodo"}
                  onValueChange={(val) => setAccountantFilterMonth(val === "periodo" ? "" : val)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Selecione o período" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="periodo">
                      Período da Tela ({format(parseISO(inicio), "dd/MM")} a {format(parseISO(fim), "dd/MM/yyyy")})
                    </SelectItem>
                    {availableMonths.map((m) => (
                      <SelectItem key={m.value} value={m.value}>
                        {m.yearMonth}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="accountant_phone" className="text-xs font-semibold">
                  WhatsApp do Contador
                </Label>
                <Input
                  id="accountant_phone"
                  value={accountantPhone}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAccountantPhone(val);
                    if (typeof window !== "undefined") {
                      window.localStorage.setItem("telefone_contador", val);
                    }
                  }}
                  placeholder="Ex: (11) 99999-9999"
                  className="h-8 text-xs font-mono"
                />
              </div>
            </div>

            {/* Resumo do Lote */}
            <div className="flex items-center justify-between p-3 rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/50 dark:border-emerald-800/40 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-emerald-900 dark:text-emerald-300">
                  Total Selecionado: {activeInvoicesForAccountant.length} de {invoiceRequestsForSelectedMonth.length}
                </span>
              </div>
              <div className="font-bold text-emerald-700 dark:text-emerald-400 font-mono text-sm">
                Soma: {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(accountantTotalAmount)}
              </div>
            </div>

            {/* Lista com Seleção Individual */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">
                  Notas Inclusas no Envio ({activeInvoicesForAccountant.length})
                </Label>
                {invoiceRequestsForSelectedMonth.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const allChecked = invoiceRequestsForSelectedMonth.every(
                        (r) => accountantSelectedIds[r.id] !== false
                      );
                      const nextVal = !allChecked;
                      const nextState: Record<string, boolean> = {};
                      invoiceRequestsForSelectedMonth.forEach((r) => {
                        nextState[r.id] = nextVal;
                      });
                      setAccountantSelectedIds(nextState);
                    }}
                    className="text-[11px] text-primary hover:underline font-medium cursor-pointer"
                  >
                    {invoiceRequestsForSelectedMonth.every((r) => accountantSelectedIds[r.id] !== false)
                      ? "Desmarcar Todos"
                      : "Marcar Todos"}
                  </button>
                )}
              </div>

              <div className="border rounded-lg divide-y max-h-[180px] overflow-y-auto bg-card">
                {invoiceRequestsForSelectedMonth.length === 0 ? (
                  <div className="p-4 text-center text-xs text-muted-foreground">
                    Nenhuma nota fiscal encontrada para o filtro selecionado.
                  </div>
                ) : (
                  invoiceRequestsForSelectedMonth.map((req) => {
                    const isChecked = accountantSelectedIds[req.id] !== false;
                    const valorFmt = req.valor_total
                      ? new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
                          Number(req.valor_total)
                        )
                      : "R$ 0,00";

                    return (
                      <div
                        key={req.id}
                        className={cn(
                          "flex items-center justify-between p-2.5 text-xs transition-colors hover:bg-muted/10 gap-2",
                          !isChecked && "opacity-50 bg-muted/20"
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Checkbox
                            id={`acc-chk-${req.id}`}
                            checked={isChecked}
                            onCheckedChange={(c) => {
                              setAccountantSelectedIds((prev) => ({
                                ...prev,
                                [req.id]: !!c,
                              }));
                            }}
                          />
                          <div className="truncate">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <label
                                htmlFor={`acc-chk-${req.id}`}
                                className="font-semibold cursor-pointer truncate text-foreground"
                              >
                                {req.paciente?.nome || "—"}
                              </label>
                              {(() => {
                                const refMonths = extractInvoiceRefMonths(req);
                                if (refMonths.length === 0) return null;
                                return (
                                  <span className="inline-flex items-center rounded bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800 px-1.5 py-0 text-[10px] font-semibold shrink-0">
                                    {refMonths.map(formatRefMonthShort).join(", ")}
                                  </span>
                                );
                              })()}
                            </div>
                            <span className="text-[11px] text-muted-foreground truncate block">
                              Resp: {req.responsavel_nome} {req.responsavel_cpf ? `(CPF: ${formatCPF(req.responsavel_cpf)})` : ""}
                            </span>
                          </div>
                        </div>

                        <div className="font-mono font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                          {valorFmt}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Pré-visualização do Texto */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Pré-visualização da Mensagem</Label>
              <div className="border rounded-md p-3 text-xs max-h-[140px] overflow-y-auto bg-muted/15 font-mono whitespace-pre-wrap">
                {getInvoicesTextSummary()}
              </div>
            </div>
          </div>

          <DialogFooter className="p-4 border-t bg-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={exportInvoicesToCSV}
                disabled={activeInvoicesForAccountant.length === 0}
              >
                Exportar CSV
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyInvoicesSummary}
                disabled={activeInvoicesForAccountant.length === 0}
              >
                Copiar Texto
              </Button>
            </div>

            <div>
              {accountantPhone ? (
                <a
                  href={getAccountantWhatsAppLink()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 transition-colors shadow-sm"
                  onClick={() => setAccountantDialogOpen(false)}
                >
                  Enviar por WhatsApp
                </a>
              ) : (
                <Button
                  type="button"
                  disabled
                  title="Insira o número do contador para enviar"
                >
                  Enviar por WhatsApp
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog for recurring group of monthly invoices */}
      <GrupoNotasFiscaisDialog
        open={grupoNfDialogOpen}
        onOpenChange={setGrupoNfDialogOpen}
        activePatients={activePatients}
        responsaveis={responsaveis}
        activeProfessionals={activeProfessionals}
        pacienteProfissionais={pacienteProfissionais}
        tiposDocumento={tiposDocumento}
        reportRequests={reportRequests}
        onOpenAccountantDialog={(targetMonth) => {
          if (targetMonth) setAccountantFilterMonth(targetMonth);
          setAccountantDialogOpen(true);
        }}
      />

      {/* Dialog for batch editing selected requests */}
      <BatchEditRelatoriosDialog
        open={batchEditDialogOpen}
        onOpenChange={setBatchEditDialogOpen}
        selectedIds={selectedRequestIds}
        activeProfessionals={activeProfessionals}
        tiposDocumento={tiposDocumento}
        onSuccess={() => {
          qc.invalidateQueries({ queryKey: ["controle-relatorios"] });
          setSelectedRequestIds([]);
        }}
      />
      {editAbaSession && (
        <PlanoAbaDialog
          open={editAbaOpen}
          onOpenChange={(open) => {
            setEditAbaOpen(open);
            if (!open) setEditAbaSession(null);
          }}
          pacienteId={editAbaSession.pacienteId || editAbaSession.paciente_id || ""}
          pacienteNome={editAbaSession.pacienteNome || editAbaSession.paciente?.nome || ""}
          profissionalNome={editAbaSession.profissional || editAbaSession.profissional?.nome || ""}
          value={editAbaSession.plano || editAbaSession.plano_aba}
          onChange={(val) => {
            if (editAbaSession) {
              setEditAbaSession((prev: any) => ({ ...prev, plano: val, plano_aba: val }));
            }
          }}
          onConfirm={editAbaSession?.id ? async (val) => {
            const { error } = await supabase
              .from("agendamentos")
              .update({ plano_aba: val })
              .eq("id", editAbaSession.id);
            if (error) throw error;
            qc.invalidateQueries({ queryKey: ["aba-sessions"] });
            qc.invalidateQueries({ queryKey: ["ags"] });
          } : undefined}
        />
      )}
    </div>
  );
}

function RelatorioStat({
  icon: Icon,
  label,
  value,
  variant = "default",
}: {
  icon: any;
  label: string;
  value: string;
  variant?: "default" | "destructive" | "success" | "info";
}) {
  const iconColors = {
    default: "bg-primary/10 text-primary",
    destructive: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
    success: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    info: "bg-purple-500/10 text-purple-600 dark:text-purple-400",
  };

  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className={`grid h-10 w-10 place-items-center rounded-md ${iconColors[variant]}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="text-lg font-semibold">{value}</div>
        </div>
      </CardContent>
    </Card>
  );
}
