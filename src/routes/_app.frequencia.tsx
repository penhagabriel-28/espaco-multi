import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase as supabaseClient } from "@/integrations/supabase/client";
const supabase = supabaseClient as any;
import { useState, useMemo, useRef, useEffect } from "react";
import { format, startOfMonth, endOfMonth } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
  FileText,
  Lock,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  Printer,
  Calendar,
  User,
  Trash2,
  Plus,
  Search,
  Filter,
  Users,
  Loader2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn, isProfissionalAdmin, isProfActiveInPeriod } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { DetalhesSessaoDialog } from "@/components/ProntuarioRelatoriosDialog";

const normalizeString = (str: string) =>
  str ? str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : "";

// Helper to extract or split responsible names
function splitResponsibleNames(name: string): string[] {
  if (!name) return [];
  const parts = name.split(/\s+(?:e|\/|&|\+|e\/ou)\s+/i);
  return parts
    .map((p) => p.replace(/^(?:mãe|pai|responsável|resp\.?|avó|avô|tio|tia)\s*:\s*/i, "").trim())
    .filter((p) => p.length > 1);
}

export const Route = createFileRoute("/_app/frequencia")({
  component: FrequenciaPage,
});

// Signature pad component using W3C Pointer Events
function SignaturePad({
  onSave,
  onCancel,
}: {
  onSave: (base64: string) => void;
  onCancel: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * 2;
    canvas.height = rect.height * 2;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(2, 2);
    ctx.lineCap = "round";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#1e293b"; // slate-800
  }, []);

  const getCoordinates = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const startDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { x, y } = getCoordinates(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const draw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const { x, y } = getCoordinates(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.releasePointerCapture(e.pointerId);
    }
    setIsDrawing(false);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const handleSave = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL("image/png");
    onSave(dataUrl);
  };

  return (
    <div className="space-y-4">
      <div className="border border-border rounded-lg bg-slate-50 overflow-hidden relative shadow-inner">
        <canvas
          ref={canvasRef}
          onPointerDown={startDrawing}
          onPointerMove={draw}
          onPointerUp={stopDrawing}
          className="w-full h-44 cursor-crosshair touch-none"
        />
        <div className="absolute bottom-2 right-3 text-[10px] text-muted-foreground select-none pointer-events-none font-medium">
          Assine com o dedo ou caneta touch
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={clearCanvas}>
          Limpar
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="button" size="sm" onClick={handleSave} className="gap-1.5">
          Confirmar Assinatura
        </Button>
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = {
  pendente: "Pendente",
  confirmado: "Confirmado",
  cancelado: "Cancelado",
  realizado: "Realizado",
  falta: "Falta",
  pago: "Pago",
  ferias: "Férias",
};

const STATUS_OPTIONS = [
  {
    value: "realizado",
    label: "Realizado",
    dotClass: "bg-blue-500",
    triggerClass: "border-blue-500/40 text-blue-700 bg-blue-50 hover:bg-blue-100/70",
    itemClass: "text-blue-700 dark:text-blue-400",
  },
  {
    value: "confirmado",
    label: "Confirmado",
    dotClass: "bg-green-500",
    triggerClass: "border-green-500/40 text-green-700 bg-green-50 hover:bg-green-100/70",
    itemClass: "text-green-700 dark:text-green-400",
  },
  {
    value: "pago",
    label: "Pago",
    dotClass: "bg-emerald-500",
    triggerClass: "border-emerald-500/40 text-emerald-700 bg-emerald-50 hover:bg-emerald-100/70",
    itemClass: "text-emerald-700 dark:text-emerald-400",
  },
  {
    value: "pendente",
    label: "Pendente",
    dotClass: "bg-yellow-500",
    triggerClass: "border-yellow-500/40 text-yellow-700 bg-yellow-50 hover:bg-yellow-100/70",
    itemClass: "text-yellow-700 dark:text-yellow-400",
  },
  {
    value: "falta",
    label: "Falta",
    dotClass: "bg-orange-500",
    triggerClass: "border-orange-500/40 text-orange-700 bg-orange-50 hover:bg-orange-100/70",
    itemClass: "text-orange-700 dark:text-orange-400",
  },
  {
    value: "cancelado",
    label: "Cancelado",
    dotClass: "bg-red-500",
    triggerClass: "border-red-500/40 text-red-700 bg-red-50 hover:bg-red-100/70",
    itemClass: "text-red-700 dark:text-red-400",
  },
  {
    value: "ferias",
    label: "Férias",
    dotClass: "bg-sky-500",
    triggerClass: "border-sky-500/40 text-sky-700 bg-sky-50 hover:bg-sky-100/70",
    itemClass: "text-sky-700 dark:text-sky-400",
  },
] as const;

const STATUS_OPTION_MAP: Record<string, (typeof STATUS_OPTIONS)[number]> = Object.fromEntries(
  STATUS_OPTIONS.map((opt) => [opt.value, opt])
);

const BULK_CHUNK_SIZE = 50;

function FrequenciaPage() {
  const qc = useQueryClient();
  const today = new Date();
  const [inicio, setInicio] = useState(format(today, "yyyy-MM-dd"));
  const [fim, setFim] = useState(format(today, "yyyy-MM-dd"));

  // Dialog States
  const [signDialog, setSignDialog] = useState<{ open: boolean; ag: any }>({
    open: false,
    ag: null,
  });
  const [viewSignDialog, setViewSignDialog] = useState<{ open: boolean; ag: any }>({
    open: false,
    ag: null,
  });
  const [sessionReportDialog, setSessionReportDialog] = useState<{
    open: boolean;
    ag: any;
  }>({
    open: false,
    ag: null,
  });
  const [reportDialog, setReportDialog] = useState({
    open: false,
    pacienteId: "",
    profissionalId: "",
    mesComp: format(today, "yyyy-MM"),
  });

  const [nomeResponsavel, setNomeResponsavel] = useState("");

  // Multi-select filters (like in agenda)
  const [selectedProfs, setSelectedProfs] = useState<string[]>([]);
  const [profSearch, setProfSearch] = useState("");
  const [profsPopoverOpen, setProfsPopoverOpen] = useState(false);
  const [selectedPacs, setSelectedPacs] = useState<string[]>([]);
  const [pacSearch, setPacSearch] = useState("");
  const [pacsPopoverOpen, setPacsPopoverOpen] = useState(false);

  useEffect(() => {
    if (!profsPopoverOpen) {
      setProfSearch("");
    }
  }, [profsPopoverOpen]);

  useEffect(() => {
    if (!pacsPopoverOpen) {
      setPacSearch("");
    }
  }, [pacsPopoverOpen]);

  const [deleteConfirmAgId, setDeleteConfirmAgId] = useState<string | null>(null);
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<string>("");
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);

  // Fetch Professionals
  const { data: profissionais = [] } = useQuery({
    queryKey: ["freq-profissionais"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profissionais")
        .select("id, nome, especialidade, cor, valores_config, ativo")
        .order("nome");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 5 * 60 * 1000,
  });

  // Fetch Patients
  const { data: pacientes = [] } = useQuery({
    queryKey: ["freq-pacientes-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pacientes")
        .select("id, nome")
        .order("nome");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 5 * 60 * 1000,
  });

  const activeProfissionais = useMemo(() => {
    return (profissionais || []).filter((p: any) => {
      if (selectedProfs.includes(p.id)) return true;
      return isProfActiveInPeriod(p, inicio, fim);
    });
  }, [profissionais, inicio, fim, selectedProfs]);

  const sortedProfissionais = useMemo(() => {
    return [...activeProfissionais].sort((a, b) => {
      const aSelected = selectedProfs.includes(a.id);
      const bSelected = selectedProfs.includes(b.id);
      if (aSelected && !bSelected) return -1;
      if (!aSelected && bSelected) return 1;
      return (a.nome || "").localeCompare(b.nome || "");
    });
  }, [activeProfissionais, selectedProfs]);

  const filteredProfissionaisList = useMemo(() => {
    const searchLower = normalizeString(profSearch);
    if (!searchLower) return sortedProfissionais;
    return sortedProfissionais.filter(p => 
      normalizeString(p.nome || "").includes(searchLower)
    );
  }, [sortedProfissionais, profSearch]);

  const sortedPacientesList = useMemo(() => {
    if (!Array.isArray(pacientes)) return [];
    return [...pacientes].sort((a, b) => {
      const aSelected = selectedPacs.includes(a.id);
      const bSelected = selectedPacs.includes(b.id);
      if (aSelected && !bSelected) return -1;
      if (!aSelected && bSelected) return 1;
      return (a.nome || "").localeCompare(b.nome || "");
    });
  }, [pacientes, selectedPacs]);

  const filteredPacientesList = useMemo(() => {
    const searchLower = normalizeString(pacSearch);
    if (!searchLower) return sortedPacientesList;
    return sortedPacientesList.filter(p => 
      normalizeString(p.nome || "").includes(searchLower)
    );
  }, [sortedPacientesList, pacSearch]);

  const isDateInputComplete = (d: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(d) && Number(d.slice(0, 4)) >= 2000;
  const hasCompleteDates = isDateInputComplete(inicio) && isDateInputComplete(fim);

  // Fetch Appointments (Lightweight payload without heavy Base64 signature strings)
  // Filtering by selectedPacs / selectedProfs happens instantaneously in memory via filteredAgendamentos
  const { data: agendamentos = [], isLoading: loadingAgs, isFetching: fetchingAgs } = useQuery({
    queryKey: ["freq-agendamentos", inicio, fim],
    enabled: hasCompleteDates,
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    placeholderData: (prev: any) => prev,
    queryFn: async () => {
      if (inicio > fim) return [];

      const fetchPage = async (from: number, to: number) => {
        const { data, error } = await supabase
          .from("agendamentos")
          .select(`
            id,
            paciente_id,
            profissional_id,
            servico_id,
            sala_id,
            data_inicio,
            data_fim,
            status,
            nome_assinante,
            data_assinatura,
            observacoes,
            pacientes (
              id,
              nome
            ),
            profissionais (
              id,
              nome,
              cor,
              especialidade
            ),
            servicos (
              id,
              nome
            )
          `)
          .gte("data_inicio", `${inicio}T00:00:00`)
          .lte("data_inicio", `${fim}T23:59:59`)
          .order("data_inicio", { ascending: true })
          .range(from, to);
        if (error) throw error;
        return data ?? [];
      };

      const allRows: any[] = [];
      let offset = 0;
      const pageSize = 1000;
      while (true) {
        const batch = await fetchPage(offset, offset + pageSize - 1);
        allRows.push(...batch);
        if (batch.length < pageSize || offset >= 4000) break;
        offset += pageSize;
      }
      return allRows;
    },
  });

  // Filter appointments by patient and professional selections, search term and signability
  const filteredAgendamentos = useMemo(() => {
    // Only display sessions that are signed OR are unsigned but have the "Assinar digitalmente" button
    // (i.e. status is not cancelado)
    let list = agendamentos.filter(
      (a: any) =>
        !!a.data_assinatura ||
        !!a.nome_assinante ||
        a.status !== "cancelado"
    );

    if (selectedProfs.length > 0) {
      list = list.filter((a: any) => selectedProfs.includes(a.profissional_id));
    }

    if (selectedPacs.length > 0) {
      list = list.filter((a: any) => selectedPacs.includes(a.paciente_id));
    }
    return list;
  }, [agendamentos, selectedProfs, selectedPacs]);

  // Keep selected session IDs aligned with currently visible sessions
  useEffect(() => {
    const visibleIds = new Set(filteredAgendamentos.map((a: any) => a.id));
    setSelectedSessionIds((prev) => {
      const next = prev.filter((id) => visibleIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [filteredAgendamentos]);

  const selectedSessionSet = useMemo(() => new Set(selectedSessionIds), [selectedSessionIds]);
  const allVisibleSelected =
    filteredAgendamentos.length > 0 &&
    filteredAgendamentos.every((a: any) => selectedSessionSet.has(a.id));

  const toggleSelectSession = (agId: string) => {
    setSelectedSessionIds((prev) =>
      prev.includes(agId) ? prev.filter((id) => id !== agId) : [...prev, agId]
    );
  };

  const toggleSelectAllSessions = () => {
    if (allVisibleSelected) {
      setSelectedSessionIds([]);
    } else {
      setSelectedSessionIds(filteredAgendamentos.map((a: any) => a.id));
    }
  };

  // Fetch all Patients who have sessions for reporting dropdown
  const reportPatients = useMemo(() => {
    const map = new Map<string, string>();
    agendamentos.forEach((a: any) => {
      if (a.paciente_id && a.pacientes?.nome) {
        map.set(a.paciente_id, a.pacientes.nome);
      }
    });
    return Array.from(map.entries())
      .map(([id, nome]) => ({ id, nome }))
      .sort((a, b) => a.nome.localeCompare(b.nome));
  }, [agendamentos]);

  // Lazy-load single signature on demand for view modal
  const { data: viewSignImage, isLoading: loadingSignImage } = useQuery({
    queryKey: ["freq-signature-view", viewSignDialog.ag?.id],
    queryFn: async () => {
      if (!viewSignDialog.ag?.id) return null;
      const { data, error } = await supabase
        .from("agendamentos")
        .select("assinatura_responsavel")
        .eq("id", viewSignDialog.ag.id)
        .single();
      if (error) throw error;
      return data?.assinatura_responsavel || null;
    },
    enabled: viewSignDialog.open && !!viewSignDialog.ag?.id,
    staleTime: 10 * 60 * 1000,
  });

  // Lazy-load patient signatures only when generating printable report
  const { data: reportSignaturesMap = {} } = useQuery({
    queryKey: ["freq-report-signatures", reportDialog.pacienteId, reportDialog.mesComp],
    queryFn: async () => {
      if (!reportDialog.pacienteId || !reportDialog.mesComp) return {};
      const [year, month] = reportDialog.mesComp.split("-");
      const mStart = format(startOfMonth(new Date(Number(year), Number(month) - 1)), "yyyy-MM-dd");
      const mEnd = format(endOfMonth(new Date(Number(year), Number(month) - 1)), "yyyy-MM-dd");
      const { data, error } = await supabase
        .from("agendamentos")
        .select("id, assinatura_responsavel")
        .eq("paciente_id", reportDialog.pacienteId)
        .gte("data_inicio", `${mStart}T00:00:00`)
        .lte("data_inicio", `${mEnd}T23:59:59`)
        .not("assinatura_responsavel", "is", null);
      if (error) throw error;
      const map: Record<string, string> = {};
      (data || []).forEach((row: any) => {
        if (row.id && row.assinatura_responsavel) {
          map[row.id] = row.assinatura_responsavel;
        }
      });
      return map;
    },
    enabled: reportDialog.open && !!reportDialog.pacienteId,
    staleTime: 5 * 60 * 1000,
  });

  // Fetch patient's responsibles for auto-filling and suggestions in the signature modal
  const { data: responsaveisSign = [], isLoading: loadingResponsaveis } = useQuery({
    queryKey: ["freq-responsaveis", signDialog.ag?.paciente_id],
    queryFn: async () => {
      if (!signDialog.ag?.paciente_id) return [];
      const { data, error } = await supabase
        .from("responsaveis")
        .select("id, nome, parentesco")
        .eq("paciente_id", signDialog.ag.paciente_id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []).filter((r: any) => !!r.nome && r.nome.trim().length > 0);
    },
    enabled: signDialog.open && !!signDialog.ag?.paciente_id,
    staleTime: 5 * 60 * 1000,
  });

  const suggestedResponsibles = useMemo(() => {
    if (!responsaveisSign.length) return [];
    const list: { id: string; name: string; parentesco?: string }[] = [];
    responsaveisSign.forEach((r: any) => {
      const parts = splitResponsibleNames(r.nome || "");
      if (parts.length > 1) {
        parts.forEach((p, idx) => {
          list.push({
            id: `${r.id}_${idx}`,
            name: p,
            parentesco: r.parentesco || undefined,
          });
        });
      } else if (r.nome && r.nome.trim()) {
        list.push({
          id: r.id,
          name: r.nome.trim(),
          parentesco: r.parentesco || undefined,
        });
      }
    });
    return list;
  }, [responsaveisSign]);

  // Pre-fill Nome do Responsável with the first responsible name when modal opens
  useEffect(() => {
    if (signDialog.open && suggestedResponsibles.length > 0) {
      setNomeResponsavel((current) => {
        if (!current || current.trim() === "") {
          return suggestedResponsibles[0].name;
        }
        return current;
      });
    }
  }, [signDialog.open, signDialog.ag?.id, suggestedResponsibles]);

  useEffect(() => {
    if (!signDialog.open) {
      setNomeResponsavel("");
    }
  }, [signDialog.open]);

  // Sign Attendance Mutation
  const signMutation = useMutation({
    mutationFn: async ({
      agId,
      signatureBase64,
      name,
    }: {
      agId: string;
      signatureBase64: string;
      name: string;
    }) => {
      const { data: currentAg } = await supabase
        .from("agendamentos")
        .select("status")
        .eq("id", agId)
        .maybeSingle();

      const isAlreadyPaid =
        String(currentAg?.status || "").trim().toLowerCase() === "pago";

      const updatePayload: Record<string, any> = {
        assinatura_responsavel: signatureBase64,
        nome_assinante: name,
        data_assinatura: new Date().toISOString(),
      };

      // Nunca rebaixar uma sessão já paga para "realizado" ao assinar frequência,
      // pois isso reabriria a fatura no trigger financeiro e reativaria o alerta "Cobrar" na Agenda.
      if (!isAlreadyPaid) {
        updatePayload.status = "realizado";
      }

      const { data, error } = await supabase
        .from("agendamentos")
        .update(updatePayload as any)
        .eq("id", agId);
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["freq-agendamentos"] });
      qc.invalidateQueries({ queryKey: ["faturas"] });
      qc.invalidateQueries({ queryKey: ["dir-faturas"] });
      qc.invalidateQueries({ queryKey: ["agendamentos"] });
      qc.invalidateQueries({ queryKey: ["ags"] });
      qc.invalidateQueries({ queryKey: ["agenda-faturas-pagas-semana"] });
      qc.invalidateQueries({ queryKey: ["freq-signature-view"] });
      toast.success("Frequência assinada com sucesso!");
      setSignDialog({ open: false, ag: null });
      setNomeResponsavel("");
    },
    onError: (err: any) => {
      console.error(err);
      toast.error("Erro ao registrar assinatura: " + err.message);
    },
  });

  // Clear Signature Mutation
  const clearSignatureMutation = useMutation({
    mutationFn: async (agId: string) => {
      const { data, error } = await supabase
        .from("agendamentos")
        .update({
          assinatura_responsavel: null,
          nome_assinante: null,
          data_assinatura: null,
        } as any)
        .eq("id", agId);
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["freq-agendamentos"] });
      qc.invalidateQueries({ queryKey: ["freq-signature-view"] });
      toast.success("Assinatura removida.");
      setViewSignDialog({ open: false, ag: null });
    },
    onError: (err: any) => {
      console.error(err);
      toast.error("Erro ao remover assinatura: " + err.message);
    },
  });

  const invalidateSessionQueries = () => {
    qc.invalidateQueries({ queryKey: ["freq-agendamentos"] });
    qc.invalidateQueries({ queryKey: ["ags"] });
    qc.invalidateQueries({ queryKey: ["agenda-faturas-pagas-semana"] });
    qc.invalidateQueries({ queryKey: ["agendamentos"] });
    qc.invalidateQueries({ queryKey: ["paciente-ags"] });
    qc.invalidateQueries({ queryKey: ["paciente"] });
    qc.invalidateQueries({ queryKey: ["faturas"] });
    qc.invalidateQueries({ queryKey: ["dir-faturas"] });
  };

  const optimisticPatchStatus = (idSet: Set<string>, newStatus: string) => {
    const patchList = (old: any) => {
      if (!Array.isArray(old)) return old;
      return old.map((a: any) => (idSet.has(a.id) ? { ...a, status: newStatus } : a));
    };
    qc.setQueriesData({ queryKey: ["freq-agendamentos"] }, patchList);
    qc.setQueriesData({ queryKey: ["ags"] }, patchList);
  };

  const optimisticRemoveSessions = (idSet: Set<string>) => {
    const filterList = (old: any) => {
      if (!Array.isArray(old)) return old;
      return old.filter((a: any) => !idSet.has(a.id));
    };
    qc.setQueriesData({ queryKey: ["freq-agendamentos"] }, filterList);
    qc.setQueriesData({ queryKey: ["ags"] }, filterList);
  };

  // Delete Agenda Session (Appointment) Mutation
  const deleteAgendamentoMutation = useMutation({
    mutationFn: async (agId: string) => {
      const { error } = await supabase
        .from("agendamentos")
        .delete()
        .eq("id", agId);
      if (error) throw error;
      return agId;
    },
    onMutate: async (agId: string) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: ["freq-agendamentos"] }),
        qc.cancelQueries({ queryKey: ["ags"] }),
      ]);
      const previousFreq = qc.getQueriesData<any[]>({ queryKey: ["freq-agendamentos"] });
      const previousAgs = qc.getQueriesData<any[]>({ queryKey: ["ags"] });
      optimisticRemoveSessions(new Set([agId]));
      setSelectedSessionIds((prev) => prev.filter((id) => id !== agId));
      return { previousFreq, previousAgs };
    },
    onSuccess: () => {
      toast.success("Sessão excluída com sucesso!");
    },
    onError: (err: any, _vars, context) => {
      if (context?.previousFreq) {
        context.previousFreq.forEach(([key, data]) => qc.setQueryData(key, data));
      }
      if (context?.previousAgs) {
        context.previousAgs.forEach(([key, data]) => qc.setQueryData(key, data));
      }
      console.error(err);
      toast.error("Erro ao excluir sessão: " + err.message);
    },
    onSettled: () => {
      invalidateSessionQueries();
    },
  });

  // Bulk Delete Sessions Mutation
  const bulkDeleteAgendamentosMutation = useMutation({
    mutationFn: async (agIds: string[]) => {
      if (agIds.length === 0) return 0;
      const chunks: string[][] = [];
      for (let i = 0; i < agIds.length; i += BULK_CHUNK_SIZE) {
        chunks.push(agIds.slice(i, i + BULK_CHUNK_SIZE));
      }
      await Promise.all(
        chunks.map(async (chunk) => {
          const { error } = await supabase
            .from("agendamentos")
            .delete()
            .in("id", chunk);
          if (error) throw error;
        })
      );
      return agIds.length;
    },
    onMutate: async (agIds: string[]) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: ["freq-agendamentos"] }),
        qc.cancelQueries({ queryKey: ["ags"] }),
      ]);
      const previousFreq = qc.getQueriesData<any[]>({ queryKey: ["freq-agendamentos"] });
      const previousAgs = qc.getQueriesData<any[]>({ queryKey: ["ags"] });
      optimisticRemoveSessions(new Set(agIds));
      setSelectedSessionIds([]);
      setBulkDeleteConfirmOpen(false);
      return { previousFreq, previousAgs };
    },
    onSuccess: (count) => {
      toast.success(
        count === 1
          ? "1 sessão excluída com sucesso!"
          : `${count} sessões excluídas com sucesso!`
      );
    },
    onError: (err: any, _vars, context) => {
      if (context?.previousFreq) {
        context.previousFreq.forEach(([key, data]) => qc.setQueryData(key, data));
      }
      if (context?.previousAgs) {
        context.previousAgs.forEach(([key, data]) => qc.setQueryData(key, data));
      }
      console.error(err);
      toast.error("Erro ao excluir sessões selecionadas: " + err.message);
    },
    onSettled: () => {
      invalidateSessionQueries();
    },
  });

  // Update Appointment Status Mutation
  const updateStatusMutation = useMutation({
    mutationFn: async ({ agId, status }: { agId: string; status: string }) => {
      const { error } = await supabase
        .from("agendamentos")
        .update({ status } as any)
        .eq("id", agId);
      if (error) throw error;
      return { agId, status };
    },
    onMutate: async ({ agId, status }: { agId: string; status: string }) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: ["freq-agendamentos"] }),
        qc.cancelQueries({ queryKey: ["ags"] }),
      ]);
      const previousFreq = qc.getQueriesData<any[]>({ queryKey: ["freq-agendamentos"] });
      const previousAgs = qc.getQueriesData<any[]>({ queryKey: ["ags"] });
      optimisticPatchStatus(new Set([agId]), status);
      return { previousFreq, previousAgs };
    },
    onSuccess: ({ status }) => {
      toast.success(`Status da sessão atualizado para "${STATUS_LABEL[status] || status}"`);
    },
    onError: (err: any, _vars, context) => {
      if (context?.previousFreq) {
        context.previousFreq.forEach(([key, data]) => qc.setQueryData(key, data));
      }
      if (context?.previousAgs) {
        context.previousAgs.forEach(([key, data]) => qc.setQueryData(key, data));
      }
      console.error(err);
      toast.error("Erro ao atualizar status: " + err.message);
    },
    onSettled: () => {
      invalidateSessionQueries();
    },
  });

  // Bulk Update Status Mutation
  const bulkUpdateStatusMutation = useMutation({
    mutationFn: async ({ agIds, status }: { agIds: string[]; status: string }) => {
      if (agIds.length === 0) return { count: 0, status };
      const chunks: string[][] = [];
      for (let i = 0; i < agIds.length; i += BULK_CHUNK_SIZE) {
        chunks.push(agIds.slice(i, i + BULK_CHUNK_SIZE));
      }
      await Promise.all(
        chunks.map(async (chunk) => {
          const { error } = await supabase
            .from("agendamentos")
            .update({ status } as any)
            .in("id", chunk);
          if (error) throw error;
        })
      );
      return { count: agIds.length, status };
    },
    onMutate: async ({ agIds, status }: { agIds: string[]; status: string }) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: ["freq-agendamentos"] }),
        qc.cancelQueries({ queryKey: ["ags"] }),
      ]);
      const previousFreq = qc.getQueriesData<any[]>({ queryKey: ["freq-agendamentos"] });
      const previousAgs = qc.getQueriesData<any[]>({ queryKey: ["ags"] });
      optimisticPatchStatus(new Set(agIds), status);
      setSelectedSessionIds([]);
      setBulkStatus("");
      return { previousFreq, previousAgs };
    },
    onSuccess: ({ count, status }) => {
      toast.success(
        count === 1
          ? `Status de 1 sessão atualizado para "${STATUS_LABEL[status] || status}"!`
          : `Status de ${count} sessões atualizado para "${STATUS_LABEL[status] || status}"!`
      );
    },
    onError: (err: any, _vars, context) => {
      if (context?.previousFreq) {
        context.previousFreq.forEach(([key, data]) => qc.setQueryData(key, data));
      }
      if (context?.previousAgs) {
        context.previousAgs.forEach(([key, data]) => qc.setQueryData(key, data));
      }
      console.error(err);
      toast.error("Erro ao atualizar status das sessões: " + err.message);
    },
    onSettled: () => {
      invalidateSessionQueries();
    },
  });

  const isBulkMutating =
    bulkDeleteAgendamentosMutation.isPending || bulkUpdateStatusMutation.isPending;

  const handleOpenSign = (ag: any) => {
    let initialName = "";
    if (ag?.paciente_id) {
      const cached = qc.getQueryData<any[]>(["freq-responsaveis", ag.paciente_id]);
      if (cached && cached.length > 0 && cached[0]?.nome) {
        const parts = splitResponsibleNames(cached[0].nome);
        initialName = parts[0] || cached[0].nome.trim();
      }
    }
    setNomeResponsavel(initialName);
    setSignDialog({ open: true, ag });
  };

  const handleSaveSignature = (base64: string) => {
    if (!nomeResponsavel.trim()) {
      toast.error("Por favor, digite o nome do responsável.");
      return;
    }
    if (!signDialog.ag) return;
    signMutation.mutate({
      agId: signDialog.ag.id,
      signatureBase64: base64,
      name: nomeResponsavel.trim(),
    });
  };

  // Report view calculations
  const reportData = useMemo(() => {
    if (!reportDialog.pacienteId || !reportDialog.mesComp) return [];
    const [year, month] = reportDialog.mesComp.split("-");
    const mStart = startOfMonth(new Date(Number(year), Number(month) - 1));
    const mEnd = endOfMonth(new Date(Number(year), Number(month) - 1));

    return agendamentos
      .filter((a: any) => {
        const d = new Date(a.data_inicio);
        return (
          a.paciente_id === reportDialog.pacienteId &&
          (!reportDialog.profissionalId || a.profissional_id === reportDialog.profissionalId) &&
          d >= mStart &&
          d <= mEnd &&
          a.status !== "cancelado"
        );
      })
      .sort((a: any, b: any) => new Date(a.data_inicio).getTime() - new Date(b.data_inicio).getTime());
  }, [agendamentos, reportDialog.pacienteId, reportDialog.profissionalId, reportDialog.mesComp]);

  const selectedReportProfessional = profissionais.find((p: any) => p.id === reportDialog.profissionalId);

  const selectedReportPatientName =
    reportPatients.find((p) => p.id === reportDialog.pacienteId)?.nome || "";

  const handleOpenReport = () => {
    setReportDialog({
      open: true,
      pacienteId: selectedPacs.length === 1 ? selectedPacs[0] : "",
      profissionalId: selectedProfs.length === 1 ? selectedProfs[0] : "",
      mesComp: reportDialog.mesComp || format(new Date(), "yyyy-MM"),
    });
  };

  const renderFilterTriggerLabel = (defaultLabel: string, selectedIds: string[], items: any[]) => {
    if (selectedIds.length === 1) {
      const found = items.find((item: any) => item.id === selectedIds[0]);
      return <span className="truncate font-medium">{found?.nome || "1 selecionado"}</span>;
    }
    return (
      <>
        <span>{defaultLabel}</span>
        {selectedIds.length > 1 && (
          <>
            <div className="h-3.5 w-[1px] bg-border mx-1 shrink-0" />
            <Badge variant="secondary" className="rounded-sm px-1 font-normal h-4 text-[9px] min-w-[16px] justify-center shrink-0">
              {selectedIds.length}
            </Badge>
          </>
        )}
      </>
    );
  };

  return (
    <div className="space-y-6">
      {/* Selection Header */}
      {(profsPopoverOpen || pacsPopoverOpen) && (
        <div
          className="fixed inset-0 z-40 bg-transparent cursor-default"
          onClick={() => {
            setProfsPopoverOpen(false);
            setPacsPopoverOpen(false);
          }}
        />
      )}
      <Card className="border-border shadow-sm">
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="space-y-1.5 w-full sm:w-auto flex-1 sm:flex-initial min-w-[140px]">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" /> Início
            </Label>
            <Input
              type="date"
              value={inicio}
              onChange={(e) => setInicio(e.target.value)}
              className="h-10"
            />
          </div>
          <div className="space-y-1.5 w-full sm:w-auto flex-1 sm:flex-initial min-w-[140px]">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" /> Fim
            </Label>
            <Input
              type="date"
              value={fim}
              onChange={(e) => setFim(e.target.value)}
              className="h-10"
            />
          </div>

          {/* Professionals Filter */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5" /> Profissionais
            </Label>
            <Popover open={profsPopoverOpen} onOpenChange={setProfsPopoverOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    "h-10 gap-1.5 text-xs transition-all hover:bg-accent border-dashed min-w-[160px] max-w-[240px] justify-between",
                    selectedProfs.length > 0 && "border-solid border-primary bg-primary/5 text-primary",
                  )}
                >
                  <div className="flex items-center gap-1.5 truncate min-w-0">
                    {renderFilterTriggerLabel("Profissionais", selectedProfs, profissionais)}
                  </div>
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[200px] p-2 z-50" align="start">
                <div className="space-y-2">
                  <div className="flex items-center border-b pb-2 px-1 gap-2 border-border/80">
                    <Search className="h-4 w-4 shrink-0 opacity-50" />
                    <input
                      placeholder="Buscar profissional..."
                      className="flex h-7 w-full rounded-md bg-transparent text-xs outline-none placeholder:text-muted-foreground"
                      value={profSearch}
                      onChange={(e) => setProfSearch(e.target.value)}
                    />
                  </div>
                  <div className="max-h-[250px] overflow-y-auto space-y-0.5 pr-1 scrollbar-thin">
                    {filteredProfissionaisList.length === 0 ? (
                      <div className="py-6 text-center text-xs text-muted-foreground">Nenhum profissional encontrado.</div>
                    ) : (
                      filteredProfissionaisList.map((p: any, index: number) => {
                        const isSelected = selectedProfs.includes(p.id);
                        const showDivider = !isSelected && index > 0 && selectedProfs.includes(filteredProfissionaisList[index - 1].id);
                        return (
                          <div key={p.id}>
                            {showDivider && <div className="h-[1px] bg-border/60 my-1 mx-1" />}
                            <div
                              onClick={() => {
                                if (isSelected) {
                                  setSelectedProfs(selectedProfs.filter((id) => id !== p.id));
                                } else {
                                  setSelectedProfs([...selectedProfs, p.id]);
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
                          </div>
                        );
                      })
                    )}
                  </div>
                  
                  {selectedProfs.length > 0 && (
                    <div className="border-t border-border pt-1.5 mt-1">
                      <button
                        onClick={() => setSelectedProfs([])}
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

          {/* Patients Filter */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" /> Pacientes
            </Label>
            <Popover open={pacsPopoverOpen} onOpenChange={setPacsPopoverOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    "h-10 gap-1.5 text-xs transition-all hover:bg-accent border-dashed min-w-[160px] max-w-[260px] justify-between",
                    selectedPacs.length > 0 && "border-solid border-primary bg-primary/5 text-primary",
                  )}
                >
                  <div className="flex items-center gap-1.5 truncate min-w-0">
                    {renderFilterTriggerLabel("Pacientes", selectedPacs, pacientes)}
                  </div>
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[220px] p-2 z-50" align="start">
                <div className="space-y-2">
                  <div className="flex items-center border-b pb-2 px-1 gap-2 border-border/80">
                    <Search className="h-4 w-4 shrink-0 opacity-50" />
                    <input
                      placeholder="Buscar paciente..."
                      className="flex h-7 w-full rounded-md bg-transparent text-xs outline-none placeholder:text-muted-foreground"
                      value={pacSearch}
                      onChange={(e) => setPacSearch(e.target.value)}
                    />
                  </div>
                  
                  <div className="max-h-[250px] overflow-y-auto space-y-0.5 pr-1 scrollbar-thin">
                    {filteredPacientesList.length === 0 ? (
                      <div className="py-6 text-center text-xs text-muted-foreground">Nenhum paciente encontrado.</div>
                    ) : (
                      filteredPacientesList.map((p: any, index: number) => {
                        const isSelected = selectedPacs.includes(p.id);
                        const showDivider = !isSelected && index > 0 && selectedPacs.includes(filteredPacientesList[index - 1].id);
                        return (
                          <div key={p.id}>
                            {showDivider && <div className="h-[1px] bg-border/60 my-1 mx-1" />}
                            <div
                              onClick={() => {
                                if (isSelected) {
                                  setSelectedPacs(selectedPacs.filter((id) => id !== p.id));
                                } else {
                                  setSelectedPacs([...selectedPacs, p.id]);
                                }
                              }}
                              className={cn(
                                "flex items-center gap-2 rounded-sm px-2 py-1.5 cursor-pointer text-xs transition-colors hover:bg-accent hover:text-accent-foreground select-none",
                                isSelected && "bg-primary/5 font-semibold text-primary"
                              )}
                            >
                              <Checkbox checked={isSelected} className="h-3.5 w-3.5 pointer-events-none" />
                              <span className="truncate">{p.nome}</span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  
                  {selectedPacs.length > 0 && (
                    <div className="border-t border-border pt-1.5 mt-1">
                      <button
                        onClick={() => setSelectedPacs([])}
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



          {agendamentos.length > 0 && (
            <Button
              onClick={handleOpenReport}
              variant="outline"
              className="gap-2 h-10 sm:ml-auto"
            >
              <FileText className="h-4 w-4" /> Relatório de Frequência
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Main Content Area */}
      <Card className="border-border shadow-sm relative overflow-hidden">
        {fetchingAgs && (
          <div className="absolute top-0 left-0 right-0 h-0.5 bg-primary/20 overflow-hidden z-20 pointer-events-none">
            <div className="h-full bg-primary animate-pulse w-full" />
          </div>
        )}
        <CardHeader className="pb-3 border-b border-border/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <span>Controle de Frequência</span>
                {fetchingAgs && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
              </CardTitle>
              <CardDescription className="flex flex-wrap items-center gap-x-2">
                <span>
                  Profissional:{" "}
                  <span className="font-semibold text-foreground">
                    {selectedProfs.length === 0
                      ? "Todos"
                      : selectedProfs.length === 1
                      ? profissionais.find((p: any) => p.id === selectedProfs[0])?.nome
                      : `${selectedProfs.length} selecionados`}
                  </span>
                </span>
                {selectedPacs.length > 0 && (
                  <span>
                    • Paciente:{" "}
                    <span className="font-semibold text-foreground">
                      {selectedPacs.length === 1
                        ? pacientes.find((p: any) => p.id === selectedPacs[0])?.nome
                        : `${selectedPacs.length} selecionados`}
                    </span>
                  </span>
                )}
              </CardDescription>
            </div>
              <div className="flex gap-2">
                <Badge variant="secondary" className="px-2.5 py-1 text-xs">
                  {filteredAgendamentos.length} Sessões
                </Badge>
                <Badge
                  variant="outline"
                  className="px-2.5 py-1 text-xs text-green-600 border-green-200 bg-green-50/20"
                >
                  {filteredAgendamentos.filter((a: any) => a.data_assinatura || a.nome_assinante).length} Assinadas
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {loadingAgs ? (
              <div className="p-12 text-center text-sm text-muted-foreground">
                Carregando sessões...
              </div>
            ) : agendamentos.length === 0 ? (
              <div className="p-12 text-center text-sm text-muted-foreground">
                Nenhum agendamento encontrado no período.
              </div>
            ) : filteredAgendamentos.length === 0 ? (
              <div className="p-12 text-center text-sm text-muted-foreground">
                Nenhum agendamento correspondente à busca.
              </div>
            ) : (
              <>
                {/* Barra de ações em massa quando há sessões selecionadas */}
                {selectedSessionIds.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-primary/5 border-b border-primary/20">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className="bg-primary text-primary-foreground px-2.5 py-0.5 text-xs font-semibold">
                        {selectedSessionIds.length}{" "}
                        {selectedSessionIds.length === 1
                          ? "sessão selecionada"
                          : "sessões selecionadas"}
                      </Badge>
                      {selectedSessionIds.length < filteredAgendamentos.length && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setSelectedSessionIds(filteredAgendamentos.map((a: any) => a.id))
                          }
                          className="h-7 px-2 text-xs text-primary hover:text-primary hover:bg-primary/10 cursor-pointer"
                        >
                          Selecionar todas ({filteredAgendamentos.length})
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSelectedSessionIds([]);
                          setBulkStatus("");
                        }}
                        className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        Limpar seleção
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <div className="flex items-center gap-1.5 flex-1 sm:flex-initial">
                        <Select
                          value={bulkStatus}
                          onValueChange={setBulkStatus}
                          disabled={isBulkMutating}
                        >
                          <SelectTrigger className="h-8 w-full sm:w-[180px] text-xs bg-background">
                            <SelectValue placeholder="Alterar status para..." />
                          </SelectTrigger>
                          <SelectContent align="end">
                            {STATUS_OPTIONS.map((opt) => (
                              <SelectItem
                                key={opt.value}
                                value={opt.value}
                                className={cn("text-xs font-semibold", opt.itemClass)}
                              >
                                <span className="flex items-center gap-2">
                                  <span className={cn("w-2 h-2 rounded-full", opt.dotClass)} />
                                  {opt.label}
                                </span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <Button
                          type="button"
                          size="sm"
                          disabled={!bulkStatus || isBulkMutating}
                          onClick={() =>
                            bulkUpdateStatusMutation.mutate({
                              agIds: selectedSessionIds,
                              status: bulkStatus,
                            })
                          }
                          className="h-8 text-xs px-3 shrink-0 gap-1.5 cursor-pointer"
                        >
                          {bulkUpdateStatusMutation.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Aplicar Status
                        </Button>
                      </div>

                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={isBulkMutating}
                        onClick={() => setBulkDeleteConfirmOpen(true)}
                        className="h-8 text-xs px-3 gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Excluir ({selectedSessionIds.length})
                      </Button>
                    </div>
                  </div>
                )}

                {/* Visualização Mobile (celular) */}
                <div className="md:hidden divide-y divide-border/60">
                  <div className="px-4 py-2.5 bg-muted/20 flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground cursor-pointer select-none">
                      <Checkbox
                        checked={allVisibleSelected}
                        onCheckedChange={toggleSelectAllSessions}
                        aria-label="Selecionar todas as sessões"
                      />
                      <span>
                        {allVisibleSelected
                          ? `Todas selecionadas (${filteredAgendamentos.length})`
                          : `Selecionar todas (${filteredAgendamentos.length})`}
                      </span>
                    </label>
                  </div>
                  {filteredAgendamentos.map((a: any) => {
                    const signed = !!a.data_assinatura || !!a.nome_assinante;
                    const isApoio = a.servicos?.nome?.toLowerCase() === "apoio";
                    const isSelected = selectedSessionSet.has(a.id);
                    const statusOpt = STATUS_OPTION_MAP[a.status || "pendente"];
                    return (
                      <div
                        key={a.id}
                        className={cn(
                          "p-4 space-y-3 transition-colors",
                          isSelected && "bg-primary/5"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <Checkbox
                              checked={isSelected}
                              onCheckedChange={() => toggleSelectSession(a.id)}
                              aria-label={`Selecionar sessão de ${a.pacientes?.nome || "paciente"}`}
                              className="mt-1 shrink-0"
                            />
                            <div className="space-y-0.5 min-w-0">
                              <span className="text-sm font-semibold text-foreground">
                                {format(new Date(a.data_inicio), "dd/MM/yyyy")}
                              </span>
                              <span className="text-[11px] text-muted-foreground block capitalize">
                                {format(new Date(a.data_inicio), "EEEE 'às' HH:mm", { locale: ptBR })}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Select
                              value={a.status || "pendente"}
                              onValueChange={(newStatus) => {
                                updateStatusMutation.mutate({ agId: a.id, status: newStatus });
                              }}
                            >
                              <SelectTrigger
                                className={cn(
                                  "h-6 w-[105px] text-[9px] font-bold uppercase cursor-pointer rounded-full px-2 shadow-2xs border",
                                  statusOpt?.triggerClass
                                )}
                              >
                                <SelectValue>
                                  <span className="flex items-center gap-1 truncate">
                                    <span
                                      className={cn(
                                        "w-1.5 h-1.5 rounded-full shrink-0",
                                        statusOpt?.dotClass
                                      )}
                                    />
                                    {STATUS_LABEL[a.status] || a.status}
                                  </span>
                                </SelectValue>
                              </SelectTrigger>
                              <SelectContent align="end" className="min-w-[125px]">
                                {STATUS_OPTIONS.map((opt) => (
                                  <SelectItem
                                    key={opt.value}
                                    value={opt.value}
                                    className={cn("text-xs font-semibold", opt.itemClass)}
                                  >
                                    <span className="flex items-center gap-2">
                                      <span className={cn("w-2 h-2 rounded-full", opt.dotClass)} />
                                      {opt.label}
                                    </span>
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>

                            <Button
                              variant="ghost"
                              size="icon"
                              title="Excluir Sessão"
                              onClick={() => setDeleteConfirmAgId(a.id)}
                              className="h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div>
                            <span className="text-muted-foreground block text-[10px] uppercase font-semibold tracking-wider">
                              Paciente
                            </span>
                            <span className="font-medium text-foreground">{a.pacientes?.nome}</span>
                          </div>
                          <div>
                            <span className="text-muted-foreground block text-[10px] uppercase font-semibold tracking-wider">
                              Especialidade
                            </span>
                            <span className="font-medium text-foreground">
                              {a.servicos?.nome || "Sessão"}
                            </span>
                          </div>
                        </div>

                        <div className="pt-1 flex flex-col gap-1.5">
                          {signed ? (
                            <Button
                              variant="outline"
                              type="button"
                              size="sm"
                              onClick={() => setViewSignDialog({ open: true, ag: a })}
                              className="w-full h-9 gap-1.5 border-green-200 hover:border-green-300 hover:bg-green-50 text-green-700 bg-green-50/20 text-xs px-2.5 cursor-pointer justify-center"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Assinado por{" "}
                              {a.nome_assinante?.split(" ")[0]}
                            </Button>
                          ) : isApoio ? (
                            <div className="text-center text-xs text-muted-foreground py-1.5 bg-muted/35 rounded border border-dashed font-medium">
                              Não necessita assinatura
                            </div>
                          ) : a.status === "cancelado" ? (
                            <div className="text-center text-xs text-muted-foreground py-1.5 bg-muted/30 rounded">
                              Sessão cancelada
                            </div>
                          ) : (
                            <Button
                              onClick={() => handleOpenSign(a)}
                              type="button"
                              size="sm"
                              className="w-full h-9 gap-1.5 text-xs px-2.5 cursor-pointer justify-center"
                            >
                              <Plus className="h-3.5 w-3.5" /> Assinar Digitalmente
                            </Button>
                          )}

                          <Button
                            variant="outline"
                            type="button"
                            size="sm"
                            onClick={() => setSessionReportDialog({ open: true, ag: a })}
                            className="w-full h-8 gap-1.5 text-xs px-2.5 text-purple-700 border-purple-200 hover:bg-purple-50 hover:text-purple-800 font-medium justify-center cursor-pointer"
                          >
                            <FileText className="h-3.5 w-3.5 text-purple-600" /> Ficha da Sessão
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Visualização Desktop */}
                <div className="hidden md:block overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10 pl-4 pr-2">
                          <Checkbox
                            checked={allVisibleSelected}
                            onCheckedChange={toggleSelectAllSessions}
                            aria-label="Selecionar todas as sessões"
                          />
                        </TableHead>
                        <TableHead>Data & Hora</TableHead>
                        <TableHead>Paciente</TableHead>
                        <TableHead>Especialidade</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Frequência / Assinatura</TableHead>
                        <TableHead className="w-[120px] text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredAgendamentos.map((a: any) => {
                        const signed = !!a.data_assinatura || !!a.nome_assinante;
                        const isApoio = a.servicos?.nome?.toLowerCase() === "apoio";
                        const isSelected = selectedSessionSet.has(a.id);
                        const statusOpt = STATUS_OPTION_MAP[a.status || "pendente"];
                        return (
                          <TableRow
                            key={a.id}
                            className={cn(isSelected && "bg-primary/5 hover:bg-primary/10")}
                          >
                            <TableCell className="pl-4 pr-2">
                              <Checkbox
                                checked={isSelected}
                                onCheckedChange={() => toggleSelectSession(a.id)}
                                aria-label={`Selecionar sessão de ${a.pacientes?.nome || "paciente"}`}
                              />
                            </TableCell>
                            <TableCell className="font-medium whitespace-nowrap">
                              <div className="font-semibold text-foreground">
                                {format(new Date(a.data_inicio), "dd/MM/yyyy")}
                              </div>
                              <div className="text-[11px] text-muted-foreground capitalize">
                                {format(new Date(a.data_inicio), "EEEE 'às' HH:mm", { locale: ptBR })}
                              </div>
                            </TableCell>
                            <TableCell className="font-medium">{a.pacientes?.nome}</TableCell>
                            <TableCell className="text-muted-foreground text-xs font-semibold">
                              {a.servicos?.nome || "Sessão"}
                            </TableCell>
                            <TableCell>
                              <Select
                                value={a.status || "pendente"}
                                onValueChange={(newStatus) => {
                                  updateStatusMutation.mutate({ agId: a.id, status: newStatus });
                                }}
                              >
                                <SelectTrigger
                                  className={cn(
                                    "h-7 w-[125px] text-[10px] font-bold uppercase cursor-pointer rounded-full px-2.5 transition-all shadow-2xs border",
                                    statusOpt?.triggerClass
                                  )}
                                >
                                  <SelectValue>
                                    <span className="flex items-center gap-1.5 truncate">
                                      <span
                                        className={cn(
                                          "w-1.5 h-1.5 rounded-full shrink-0",
                                          statusOpt?.dotClass
                                        )}
                                      />
                                      {STATUS_LABEL[a.status] || a.status}
                                    </span>
                                  </SelectValue>
                                </SelectTrigger>
                                <SelectContent align="start" className="min-w-[130px]">
                                  {STATUS_OPTIONS.map((opt) => (
                                    <SelectItem
                                      key={opt.value}
                                      value={opt.value}
                                      className={cn("text-xs font-semibold", opt.itemClass)}
                                    >
                                      <span className="flex items-center gap-2">
                                        <span className={cn("w-2 h-2 rounded-full", opt.dotClass)} />
                                        {opt.label}
                                      </span>
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell>
                              {signed ? (
                                <div className="flex items-center gap-2">
                                  <Button
                                    variant="outline"
                                    type="button"
                                    size="sm"
                                    onClick={() => setViewSignDialog({ open: true, ag: a })}
                                    className="h-8 gap-1 border-green-200 hover:border-green-300 hover:bg-green-50 text-green-700 bg-green-50/20 text-xs px-2.5 cursor-pointer"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" /> Assinado por{" "}
                                    {a.nome_assinante?.split(" ")[0]}
                                  </Button>
                                </div>
                              ) : isApoio ? (
                                <span className="text-muted-foreground text-xs italic">Não necessita assinatura</span>
                              ) : a.status === "cancelado" ? (
                                <span className="text-muted-foreground text-xs">—</span>
                              ) : (
                                <Button
                                  onClick={() => handleOpenSign(a)}
                                  type="button"
                                  size="sm"
                                  className="h-8 gap-1 text-xs px-2.5 cursor-pointer"
                                >
                                  <Plus className="h-3.5 w-3.5" /> Assinar Digitalmente
                                </Button>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  title="Ficha / Relatório da Sessão"
                                  onClick={() => setSessionReportDialog({ open: true, ag: a })}
                                  className="h-8 px-2 text-xs text-purple-700 hover:text-purple-800 hover:bg-purple-50 flex items-center gap-1 font-medium cursor-pointer"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                  <span className="hidden lg:inline">Ficha</span>
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="Excluir Sessão"
                                  onClick={() => setDeleteConfirmAgId(a.id)}
                                  className="h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </CardContent>
        </Card>

      {/* Signature Modal */}
      <Dialog
        open={signDialog.open}
        onOpenChange={(open) => setSignDialog({ open, ag: open ? signDialog.ag : null })}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Assinatura Digital de Frequência</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-2">
              <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                <div>
                  <span className="text-muted-foreground">Paciente:</span>{" "}
                  <span className="font-semibold text-foreground">
                    {signDialog.ag?.pacientes?.nome}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">Profissional:</span>{" "}
                  <span className="font-semibold text-foreground">
                    {signDialog.ag?.profissionais?.nome}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="text-muted-foreground">Sessão:</span>{" "}
                  <span className="font-semibold text-foreground">
                    {signDialog.ag?.data_inicio &&
                      format(new Date(signDialog.ag.data_inicio), "dd/MM/yyyy 'às' HH:mm")}
                  </span>
                </div>
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="resp-name">Nome do Responsável *</Label>
                {loadingResponsaveis && (
                  <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                    <Loader2 className="h-3 w-3 animate-spin" /> Buscando responsáveis...
                  </span>
                )}
              </div>
              <Input
                id="resp-name"
                placeholder="Ex: Maria Souza (Mãe)"
                value={nomeResponsavel}
                onChange={(e) => setNomeResponsavel(e.target.value)}
                required
              />
              {suggestedResponsibles.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-muted-foreground font-medium">Sugerido:</span>
                  {suggestedResponsibles.map((sug) => {
                    const isSelected =
                      nomeResponsavel.trim().toLowerCase() === sug.name.trim().toLowerCase();
                    return (
                      <button
                        key={sug.id}
                        type="button"
                        onClick={() => setNomeResponsavel(sug.name)}
                        className={cn(
                          "text-[11px] px-2.5 py-0.5 rounded-full border transition-all cursor-pointer select-none",
                          isSelected
                            ? "bg-primary text-primary-foreground border-primary font-medium shadow-xs"
                            : "bg-muted/60 text-foreground border-border hover:bg-muted hover:border-muted-foreground/30"
                        )}
                      >
                        {sug.name}
                        {sug.parentesco ? ` (${sug.parentesco})` : ""}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="space-y-1">
              <Label>Assinatura Digital *</Label>
              <SignaturePad
                onSave={handleSaveSignature}
                onCancel={() => setSignDialog({ open: false, ag: null })}
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* View Signature Modal */}
      <Dialog
        open={viewSignDialog.open}
        onOpenChange={(open) => setViewSignDialog({ open, ag: open ? viewSignDialog.ag : null })}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Assinatura Digital Registrada</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-2">
              <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                <div>
                  <span className="text-muted-foreground">Paciente:</span>{" "}
                  <span className="font-semibold text-foreground">
                    {viewSignDialog.ag?.pacientes?.nome}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground">Assinante:</span>{" "}
                  <span className="font-semibold text-foreground">
                    {viewSignDialog.ag?.nome_assinante}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="text-muted-foreground">Data/Hora da Assinatura:</span>{" "}
                  <span className="font-semibold text-foreground">
                    {viewSignDialog.ag?.data_assinatura &&
                      format(new Date(viewSignDialog.ag.data_assinatura), "dd/MM/yyyy 'às' HH:mm")}
                  </span>
                </div>
              </div>
            </div>
            <div className="border border-border rounded-lg bg-white p-4 flex items-center justify-center min-h-[144px]">
              {loadingSignImage ? (
                <div className="text-xs text-muted-foreground">Carregando assinatura...</div>
              ) : viewSignImage ? (
                <img
                  src={viewSignImage}
                  alt="Assinatura Digital"
                  className="max-h-36 object-contain"
                />
              ) : (
                <div className="text-xs text-muted-foreground flex items-center gap-1">
                  <AlertCircle className="h-4 w-4" /> Nenhuma imagem de assinatura salva.
                </div>
              )}
            </div>
            <DialogFooter className="justify-between sm:justify-between flex gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  if (confirm("Tem certeza que deseja excluir esta assinatura?")) {
                    clearSignatureMutation.mutate(viewSignDialog.ag.id);
                  }
                }}
                className="text-destructive hover:bg-destructive/10 hover:text-destructive gap-1.5"
              >
                <Trash2 className="h-4 w-4" /> Excluir Assinatura
              </Button>
              <Button type="button" onClick={() => setViewSignDialog({ open: false, ag: null })}>
                Fechar
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Attendance Report View Dialog */}
      <Dialog
        open={reportDialog.open}
        onOpenChange={(open) => setReportDialog({ ...reportDialog, open })}
      >
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="print:hidden">
            <DialogTitle>Gerar Relatório de Frequência</DialogTitle>
          </DialogHeader>

          <div className="flex flex-wrap items-end gap-3 pb-4 border-b border-border/60 print:hidden">
            <div className="space-y-1.5 flex-1 min-w-[200px]">
              <Label>Paciente</Label>
              <Select
                value={reportDialog.pacienteId}
                onValueChange={(val) => setReportDialog({ ...reportDialog, pacienteId: val })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o paciente..." />
                </SelectTrigger>
                <SelectContent>
                  {reportPatients.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 flex-1 min-w-[200px]">
              <Label>Profissional</Label>
              <Select
                value={reportDialog.profissionalId}
                onValueChange={(val) => setReportDialog({ ...reportDialog, profissionalId: val })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o profissional..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os profissionais</SelectItem>
                  {profissionais.map((p: any) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 min-w-[150px]">
              <Label>Mês de Referência</Label>
              <Input
                type="month"
                value={reportDialog.mesComp}
                onChange={(e) => setReportDialog({ ...reportDialog, mesComp: e.target.value })}
              />
            </div>
            <Button
              disabled={!reportDialog.pacienteId || reportData.length === 0}
              onClick={() => window.print()}
              type="button"
              className="gap-1.5 cursor-pointer"
            >
              <Printer className="h-4 w-4" /> Imprimir Relatório
            </Button>
          </div>

          {/* Printable Report Section */}
          <div
            id="freq-report-printable"
            className="p-4 bg-white text-black font-sans min-h-[400px]"
          >
            {!reportDialog.pacienteId ? (
              <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground print:hidden">
                <FileText className="h-10 w-10 text-muted-foreground/60 mb-2" />
                <p className="text-sm font-medium">
                  Selecione um paciente para carregar o relatório.
                </p>
              </div>
            ) : reportData.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground print:hidden">
                <AlertCircle className="h-10 w-10 text-muted-foreground/60 mb-2" />
                <p className="text-sm font-medium">
                  Nenhuma sessão encontrada para este paciente no mês selecionado.
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Header */}
                <div className="flex items-center justify-between border-b-2 border-black pb-4">
                  <div>
                    <h2 className="text-xl font-bold uppercase tracking-wider text-slate-900">
                      Espaço MULTI
                    </h2>
                    <p className="text-[10px] text-muted-foreground font-semibold">
                      Clínica Multidisciplinar de Desenvolvimento Infantil
                    </p>
                  </div>
                  <div className="text-right">
                    <h3 className="text-md font-bold uppercase">Relatório de Frequência</h3>
                    <p className="text-xs font-semibold text-slate-800">
                      Mês:{" "}
                      <span className="capitalize font-bold">
                        {format(new Date(reportData[0].data_inicio), "MMMM yyyy", { locale: ptBR })}
                      </span>
                    </p>
                  </div>
                </div>

                {/* Details */}
                <div className="grid grid-cols-2 gap-4 text-xs pb-4 border-b border-dashed border-gray-300">
                  <div>
                    <p>
                      <span className="font-bold">Paciente:</span> {selectedReportPatientName}
                    </p>
                    <p className="mt-1">
                      <span className="font-bold">Profissional:</span> {selectedReportProfessional?.nome || "Vários / Todos"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p>
                      <span className="font-bold">Especialidade:</span>{" "}
                      {selectedReportProfessional?.especialidade || "Terapia"}
                    </p>
                    <p className="mt-1">
                      <span className="font-bold">Total de Sessões:</span> {reportData.length}
                    </p>
                  </div>
                </div>

                {/* Table */}
                <table className="w-full text-left border-collapse text-xs border border-gray-300">
                  <thead>
                    <tr className="bg-gray-100 border-b border-gray-300">
                      <th className="p-2.5 font-bold border-r border-gray-300">Data</th>
                      <th className="p-2.5 font-bold border-r border-gray-300">Horário</th>
                      <th className="p-2.5 font-bold border-r border-gray-300">Serviço</th>
                      <th className="p-2.5 font-bold border-r border-gray-300">Status</th>
                      <th className="p-2.5 font-bold">Assinatura do Responsável</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportData.map((a: any) => (
                      <tr key={a.id} className="border-b border-gray-300">
                        <td className="p-2.5 border-r border-gray-300 font-semibold">
                          {format(new Date(a.data_inicio), "dd/MM/yyyy")}
                        </td>
                        <td className="p-2.5 border-r border-gray-300 capitalize">
                          {format(new Date(a.data_inicio), "EEEE 'às' HH:mm", { locale: ptBR })}
                        </td>
                        <td className="p-2.5 border-r border-gray-300">
                          {a.servicos?.nome || "Sessão"}
                        </td>
                        <td className="p-2.5 border-r border-gray-300">
                          {STATUS_LABEL[a.status] || a.status}
                        </td>
                        <td className="p-1.5 flex items-center justify-center">
                          {reportSignaturesMap[a.id] ? (
                            <div className="flex flex-col items-center">
                              <img
                                src={reportSignaturesMap[a.id]}
                                alt="Assinatura"
                                className="h-8 max-w-[120px] object-contain"
                              />
                              <span className="text-[9px] text-gray-500 font-medium mt-0.5">
                                Assinado por: {a.nome_assinante}
                              </span>
                            </div>
                          ) : a.data_assinatura || a.nome_assinante ? (
                            <div className="flex flex-col items-center">
                              <span className="text-emerald-700 font-semibold text-[10px]">
                                Assinado Digitalmente
                              </span>
                              <span className="text-[9px] text-gray-500 font-medium mt-0.5">
                                {a.nome_assinante || "Responsável"}
                              </span>
                            </div>
                          ) : (
                            <span className="text-gray-400 italic text-[10px]">
                              Pendente de assinatura
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Footer signatures */}
                <div className="grid grid-cols-2 gap-12 pt-16 text-center text-[10px]">
                  <div>
                    <div className="border-t border-black w-48 mx-auto mt-4"></div>
                    <p className="font-bold mt-1.5">{selectedReportProfessional?.nome || "Assinatura do Profissional"}</p>
                    <p className="text-gray-500 font-medium">
                      {selectedReportProfessional?.especialidade || "Terapeuta"}
                    </p>
                  </div>
                  <div>
                    <div className="border-t border-black w-48 mx-auto mt-4"></div>
                    <p className="font-bold mt-1.5">Assinatura da Direção</p>
                    <p className="text-gray-500 font-medium">Clínica Espaço MULTI</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Detalhes / Ficha da Sessão Dialog */}
      {sessionReportDialog.open && sessionReportDialog.ag && (
        <DetalhesSessaoDialog
          open={sessionReportDialog.open}
          onOpenChange={(open) => !open && setSessionReportDialog({ open: false, ag: null })}
          session={sessionReportDialog.ag}
          pacienteNome={sessionReportDialog.ag.pacientes?.nome}
          onSessionUpdated={() => {
            qc.invalidateQueries({ queryKey: ["freq-agendamentos"] });
            qc.invalidateQueries({ queryKey: ["agendamentos"] });
            qc.invalidateQueries({ queryKey: ["paciente-ags"] });
            qc.invalidateQueries({ queryKey: ["paciente"] });
          }}
        />
      )}

      {/* Global Shared Delete Session Confirmation */}
      <AlertDialog
        open={!!deleteConfirmAgId}
        onOpenChange={(open) => !open && setDeleteConfirmAgId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir Sessão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir esta sessão? Esta ação é irreversível e excluirá qualquer registro de faturamento associado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
              onClick={() => {
                if (deleteConfirmAgId) {
                  deleteAgendamentoMutation.mutate(deleteConfirmAgId);
                  setDeleteConfirmAgId(null);
                }
              }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk Delete Sessions Confirmation */}
      <AlertDialog
        open={bulkDeleteConfirmOpen}
        onOpenChange={(open) => !isBulkMutating && setBulkDeleteConfirmOpen(open)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Excluir {selectedSessionIds.length}{" "}
              {selectedSessionIds.length === 1 ? "Sessão" : "Sessões"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir{" "}
              {selectedSessionIds.length === 1
                ? "a sessão selecionada"
                : `as ${selectedSessionIds.length} sessões selecionadas`}
              ? Esta ação é irreversível e excluirá qualquer registro de faturamento associado.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDeleteAgendamentosMutation.isPending}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={bulkDeleteAgendamentosMutation.isPending}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground gap-1.5"
              onClick={(e) => {
                e.preventDefault();
                bulkDeleteAgendamentosMutation.mutate(selectedSessionIds);
              }}
            >
              {bulkDeleteAgendamentosMutation.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Excluir{" "}
              {selectedSessionIds.length === 1
                ? "Sessão"
                : `${selectedSessionIds.length} Sessões`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Global CSS for Print */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #freq-report-printable, #freq-report-printable * {
            visibility: visible;
          }
          #freq-report-printable {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
          .print\\:hidden {
            display: none !important;
          }
        }
      `}</style>
    </div>
  );
}
