import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, useEffect, useCallback, memo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  Check,
  ChevronsUpDown,
  Trash2,
  MessageCircle,
  Filter,
  Users,
  Pencil,
  FileText,
  Activity,
  Search,
  Calendar,
  AlertCircle,
  DollarSign,
  CheckCircle2,
  GripVertical,
} from "lucide-react";
import { toast } from "sonner";
import { PlanoAbaDialog } from "@/components/PlanoAbaDialog";
import { addDays, addWeeks, endOfWeek, format, isSameDay, startOfWeek } from "date-fns";
import { ptBR } from "date-fns/locale";
import { cn, isProfissionalAdmin } from "@/lib/utils";
import {
  parsePagamentoSimples,
  encodePagamentoSimples,
  parseRelatorioSessao,
  mergeRelatorioSessao,
  type ItemPagamentoParcial,
} from "@/lib/pagamentoSessao";
import { brl } from "@/lib/despesasRecorrentes";
import {
  getDefaultRoomIdForProfessional,
  getDefaultRoomNameForProfessional,
  isDefaultRoomForProfessional,
} from "@/lib/defaultRooms";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
} from "@/components/ui/command";
import { Checkbox } from "@/components/ui/checkbox";
import { PacienteFormDialog } from "@/components/PacienteFormDialog";
import { AnamneseFormDialog } from "@/components/AnamneseFormDialog";
import { DetalhesSessaoDialog, mergeSessionMeta } from "@/components/ProntuarioRelatoriosDialog";

const normalizeString = (str: string) =>
  str ? str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : "";

export const Route = createFileRoute("/_app/agenda")({
  component: Agenda,
});

const TIME_SLOTS = Array.from({ length: 24 }, (_, i) => {
  const hour = Math.floor(i / 2) + 8; // 8h..19h (sem 7h)
  const minute = (i % 2) * 30; // 30 em 30 minutos
  const label = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  return { hour, minute, label };
});
const STATUS_LABEL: Record<string, string> = {
  pendente: "Pendente",
  confirmado: "Confirmado",
  pago_parcial: "Pago Parcial",
  pago: "Pago",
  cancelado: "Cancelado",
  realizado: "Realizado",
  falta: "Falta",
  ferias: "FÉRIAS",
};

function Agenda() {
  const qc = useQueryClient();

  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleInvalidate = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        qc.invalidateQueries({ queryKey: ["ags"] });
        qc.invalidateQueries({ queryKey: ["agenda-faturas-pagas-semana"] });
      }, 350);
    };

    const channelId = `agendamentos-realtime-${Math.random().toString(36).substring(2, 9)}`;
    const channel = supabase
      .channel(channelId)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "agendamentos",
        },
        scheduleInvalidate
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "faturas",
        },
        scheduleInvalidate
      )
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      void supabase.removeChannel(channel);
    };
  }, [qc]);

  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const weekEnd = endOfWeek(weekStart, { weekStartsOn: 1 });
  const showSundayException = format(weekStart, "yyyy-MM-dd") === "2026-12-07";
  const days = useMemo(
    () => Array.from({ length: showSundayException ? 7 : 6 }, (_, i) => addDays(weekStart, i)),
    [weekStart, showSundayException],
  );

  const [dialog, setDialog] = useState<{
    open: boolean;
    editing?: any;
    defaults?: {
      date: Date;
      hour: number;
      minute?: number;
      professionalId?: string;
      patientId?: string;
    };
  }>({ open: false });
  const [cancelTarget, setCancelTarget] = useState<any>(null);

  const [sidebarPacSearch, setSidebarPacSearch] = useState("");
  const [draggingPatient, setDraggingPatient] = useState<{
    pacienteId: string;
    pacienteNome: string;
    profissionalId: string;
  } | null>(null);
  const [dragOverCellKey, setDragOverCellKey] = useState<string | null>(null);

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

  const [patientDialogState, setPatientDialogState] = useState<{
    open: boolean;
    paciente?: any;
    defaultSpecialty?: string;
    defaultProfessionalId?: string;
    onSaved?: (newPac?: any) => void;
    restoreDialog?: any;
  }>({ open: false });

  const [anamneseDialogState, setAnamneseDialogState] = useState<{
    open: boolean;
    pacienteId: string;
    agendamentoId?: string;
    profissionalId?: string;
    restoreDialog?: any;
  }>({ open: false, pacienteId: "" });

  const { data: profissionais = [] } = useQuery({
    queryKey: ["prof-min"],
    queryFn: async () =>
      (
        await supabase
          .from("profissionais")
          .select("id, nome, cor, especialidade, valor_sessao, valores_config, ativo")
          .order("nome")
      ).data ?? [],
    staleTime: 5 * 60 * 1000,
  });

  const { data: pacientes = [] } = useQuery({
    queryKey: ["pacientes-filter-list"],
    queryFn: async () =>
      (
        await supabase
          .from("pacientes")
          .select("id, nome")
          .order("nome")
      ).data ?? [],
    staleTime: 5 * 60 * 1000,
  });
  const sortedProfissionais = useMemo(() => {
    if (!Array.isArray(profissionais)) return [];
    
    const EXCLUDED_FILTER_PROF_NAMES = ["dailson", "daniele", "danielle", "cristina"];
    
    // Filter active professionals in the selected week, excluding specified names from filters and excluding administrative staff
    const activeInWeek = profissionais.filter((p: any) => {
      if (isProfissionalAdmin(p)) return false;
      const normalized = normalizeString(p.nome || "");
      if (EXCLUDED_FILTER_PROF_NAMES.some((ex) => normalized.includes(ex))) return false;
      if (selectedProfs.includes(p.id)) return true;
      if (p.ativo) return true;
      const config = p.valores_config as any;
      if (config?.ativo_ate) {
        const targetMonth = format(weekStart, "yyyy-MM");
        return targetMonth <= config.ativo_ate;
      }
      return false;
    });

    return [...activeInWeek].sort((a, b) => {
      const aSelected = selectedProfs.includes(a.id);
      const bSelected = selectedProfs.includes(b.id);
      if (aSelected && !bSelected) return -1;
      if (!aSelected && bSelected) return 1;
      return (a.nome || "").localeCompare(b.nome || "");
    });
  }, [profissionais, selectedProfs, weekStart]);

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
  const fetchAgendaWeek = useCallback(async (startDate: Date) => {
    const endDate = endOfWeek(startDate, { weekStartsOn: 1 });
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
        observacoes,
        created_at,
        updated_at,
        recorrencia,
        recorrencia_grupo,
        motivo_cancelamento,
        plano_aba,
        pacientes (
          id,
          nome,
          cids_secundarios,
          valor_mensal,
          tipo_atendimento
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
        ),
        salas (
          id,
          nome
        )
      `)
      .gte("data_inicio", startDate.toISOString())
      .lt("data_inicio", addDays(endDate, 1).toISOString())
      .order("data_inicio");
    if (error) throw error;
    return data ?? [];
  }, []);

  const {
    data: ags = [],
    isLoading: loadingAgs,
    isFetching: fetchingAgs,
  } = useQuery({
    queryKey: ["ags", weekStart.toISOString()],
    queryFn: () => fetchAgendaWeek(weekStart),
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    placeholderData: (prev: any) => prev,
  });

  // Prefetch silencioso das semanas anterior e seguinte para navegação instantânea
  useEffect(() => {
    const prevWeek = addWeeks(weekStart, -1);
    const nextWeek = addWeeks(weekStart, 1);
    void qc.prefetchQuery({
      queryKey: ["ags", prevWeek.toISOString()],
      queryFn: () => fetchAgendaWeek(prevWeek),
      staleTime: 2 * 60 * 1000,
    });
    void qc.prefetchQuery({
      queryKey: ["ags", nextWeek.toISOString()],
      queryFn: () => fetchAgendaWeek(nextWeek),
      staleTime: 2 * 60 * 1000,
    });
  }, [weekStart, qc, fetchAgendaWeek]);

  const filteredAgs = useMemo(() => {
    let result = Array.isArray(ags) ? ags : [];
    if (selectedProfs.length > 0) {
      result = result.filter((a) => selectedProfs.includes(a.profissional_id));
    }
    if (selectedPacs.length > 0) {
      result = result.filter((a) => selectedPacs.includes(a.paciente_id));
    }
    return result;
  }, [ags, selectedProfs, selectedPacs]);

  const agIds = useMemo(() => {
    return Array.isArray(ags) ? ags.map((a: any) => a.id).filter(Boolean) : [];
  }, [ags]);

  const agIdsKey = useMemo(() => {
    return [...agIds].sort().join(",");
  }, [agIds]);

  // Conexão com Diretoria: agendamentos vinculados a faturas pagas
  const { data: paidFromDiretoriaIds = new Set<string>() } = useQuery({
    queryKey: ["agenda-faturas-pagas-semana", agIdsKey],
    queryFn: async () => {
      if (agIds.length === 0) return new Set<string>();
      const { data, error } = await supabase
        .from("fatura_itens")
        .select("agendamento_id, faturas!inner(id, status)")
        .in("agendamento_id", agIds)
        .eq("faturas.status", "paga");
      if (error || !data) return new Set<string>();
      return new Set<string>(data.map((item: any) => item.agendamento_id));
    },
    enabled: agIds.length > 0,
    staleTime: 30 * 1000,
  });

  // Painel lateral de pacientes vinculados ao(s) profissional(is) filtrado(s)
  const selectedProfsKey = useMemo(() => [...selectedProfs].sort().join(","), [selectedProfs]);
  const { data: profSidebarLinks = [], isLoading: loadingProfPatients } = useQuery({
    queryKey: ["agenda-prof-patients-sidebar", selectedProfsKey],
    queryFn: async () => {
      if (selectedProfs.length === 0) return [];
      const { data, error } = await supabase
        .from("paciente_profissional")
        .select(
          "profissional_id, paciente_id, pacientes!inner(id, nome, status, valor_mensal, cids_secundarios)",
        )
        .in("profissional_id", selectedProfs);
      if (error) throw error;
      return data ?? [];
    },
    enabled: selectedProfs.length > 0,
    staleTime: 60 * 1000,
  });

  const selectedProfObjects = useMemo(() => {
    if (!Array.isArray(profissionais) || selectedProfs.length === 0) return [];
    return profissionais.filter((p: any) => selectedProfs.includes(p.id));
  }, [profissionais, selectedProfs]);

  const sidebarPatients = useMemo(() => {
    const profMap = new Map<string, any>(
      (Array.isArray(profissionais) ? profissionais : []).map((p: any) => [p.id, p]),
    );
    const byPacId = new Map<
      string,
      {
        id: string;
        nome: string;
        valor_mensal: number | null;
        cids_secundarios: string[];
        profissional_id: string;
        profNomes: string[];
        especialidades: string[];
      }
    >();

    for (const link of profSidebarLinks as any[]) {
      const pac = link?.pacientes;
      if (!pac || pac.status !== "ativo") continue;
      const prof = profMap.get(link.profissional_id);
      const profSpecs = prof?.especialidade
        ? prof.especialidade
            .split(",")
            .map((s: string) => s.trim())
            .filter(Boolean)
        : [];
      const pacSpecs = Array.isArray(pac.cids_secundarios)
        ? pac.cids_secundarios.filter((s: any): s is string => typeof s === "string")
        : [];
      const matchedSpecs = pacSpecs.filter((s: string) =>
        profSpecs.some((ps: string) => ps.toLowerCase() === s.toLowerCase()),
      );

      const existing = byPacId.get(pac.id);
      if (existing) {
        if (prof?.nome && !existing.profNomes.includes(prof.nome)) {
          existing.profNomes.push(prof.nome);
        }
        for (const sp of matchedSpecs) {
          if (!existing.especialidades.some((e) => e.toLowerCase() === sp.toLowerCase())) {
            existing.especialidades.push(sp);
          }
        }
      } else {
        byPacId.set(pac.id, {
          id: pac.id,
          nome: pac.nome || "",
          valor_mensal: pac.valor_mensal ?? null,
          cids_secundarios: pacSpecs,
          profissional_id: link.profissional_id,
          profNomes: prof?.nome ? [prof.nome] : [],
          especialidades: matchedSpecs.length > 0 ? matchedSpecs : pacSpecs,
        });
      }
    }

    const searchLower = normalizeString(sidebarPacSearch.trim());
    let list = Array.from(byPacId.values());
    if (searchLower) {
      list = list.filter((p) => normalizeString(p.nome).includes(searchLower));
    }
    return list.sort((a, b) => a.nome.localeCompare(b.nome));
  }, [profSidebarLinks, profissionais, sidebarPacSearch]);

  const handleCellDragOver = useCallback((cellKey: string) => {
    setDragOverCellKey(cellKey);
  }, []);

  const handleCellDragLeave = useCallback((cellKey: string) => {
    setDragOverCellKey((prev) => (prev === cellKey ? null : prev));
  }, []);

  const handleCellDrop = useCallback(
    (date: Date, slot: { hour: number; minute: number; label: string }, e: React.DragEvent) => {
      let payload: { pacienteId: string; pacienteNome: string; profissionalId: string } | null =
        null;
      try {
        const raw = e.dataTransfer.getData("application/x-agenda-patient");
        if (raw) {
          payload = JSON.parse(raw);
        }
      } catch {
        payload = null;
      }
      if (!payload) {
        payload = draggingPatient;
      }

      setDraggingPatient(null);
      setDragOverCellKey(null);

      if (!payload?.pacienteId || !payload?.profissionalId) return;

      setDialog({
        open: true,
        defaults: {
          date: new Date(date.getTime()),
          hour: slot.hour,
          minute: slot.minute,
          professionalId: payload.profissionalId,
          patientId: payload.pacienteId,
        },
      });
    },
    [draggingPatient],
  );

  return (
    <div className="space-y-4">
      {(profsPopoverOpen || pacsPopoverOpen) && (
        <div
          className="fixed inset-0 z-40 bg-transparent cursor-default"
          onClick={() => {
            setProfsPopoverOpen(false);
            setPacsPopoverOpen(false);
          }}
        />
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-3 rounded-lg border border-border/80 shadow-sm">
        {/* Date Navigation & Range */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => setWeekStart(addWeeks(weekStart, -1))}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-xs font-medium px-2.5"
              onClick={() => setWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 }))}
            >
              Hoje
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={() => setWeekStart(addWeeks(weekStart, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <div className="text-xs sm:text-sm font-semibold ml-1 text-foreground/95">
            {format(weekStart, "d 'de' MMM", { locale: ptBR })} –{" "}
            {format(weekEnd, "d 'de' MMM yyyy", { locale: ptBR })}
          </div>
        </div>

        {/* Filters & Actions Group */}
        <div className="flex flex-wrap items-center gap-2 sm:ml-auto w-full sm:w-auto">
          {/* Professionals Filter */}
          <Popover open={profsPopoverOpen} onOpenChange={setProfsPopoverOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className={cn(
                  "h-8 gap-1.5 text-xs transition-all hover:bg-accent border-dashed",
                  selectedProfs.length > 0 && "border-solid border-primary bg-primary/5 text-primary",
                )}
              >
                <Filter className="h-3.5 w-3.5" />
                <span>Profissionais</span>
                {selectedProfs.length > 0 && (
                  <>
                    <div className="h-3.5 w-[1px] bg-border mx-1" />
                    <Badge variant="secondary" className="rounded-sm px-1 font-normal h-4 text-[9px] min-w-[16px] justify-center lg:hidden">
                      {selectedProfs.length}
                    </Badge>
                    <div className="hidden space-x-1 lg:flex items-center">
                      {selectedProfs.length > 2 ? (
                        <Badge variant="secondary" className="rounded-sm px-1 font-normal h-4 text-[9px]">
                          {selectedProfs.length} selecionados
                        </Badge>
                      ) : (
                        profissionais
                          .filter((p: any) => selectedProfs.includes(p.id))
                          .map((p: any) => (
                            <Badge
                              variant="secondary"
                              key={p.id}
                              className="rounded-sm px-1 font-normal h-4 text-[9px]"
                            >
                              {p.nome.split(" ")[0]}
                            </Badge>
                          ))
                      )}
                    </div>
                  </>
                )}
              </Button>
            </PopoverTrigger>            <PopoverContent className="w-[200px] p-2" align="start">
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
                    filteredProfissionaisList.map((p: any) => {
                      const isSelected = selectedProfs.includes(p.id);
                      return (
                        <div
                          key={p.id}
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

          {/* Patients Filter */}
          <Popover open={pacsPopoverOpen} onOpenChange={setPacsPopoverOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className={cn(
                  "h-8 gap-1.5 text-xs transition-all hover:bg-accent border-dashed",
                  selectedPacs.length > 0 && "border-solid border-primary bg-primary/5 text-primary",
                )}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Pacientes</span>
                {selectedPacs.length > 0 && (
                  <>
                    <div className="h-3.5 w-[1px] bg-border mx-1" />
                    <Badge variant="secondary" className="rounded-sm px-1 font-normal h-4 text-[9px] min-w-[16px] justify-center lg:hidden">
                      {selectedPacs.length}
                    </Badge>
                    <div className="hidden space-x-1 lg:flex items-center">
                      {selectedPacs.length > 2 ? (
                        <Badge variant="secondary" className="rounded-sm px-1 font-normal h-4 text-[9px]">
                          {selectedPacs.length} selecionados
                        </Badge>
                      ) : (
                        pacientes
                          .filter((p: any) => selectedPacs.includes(p.id))
                          .map((p: any) => (
                            <Badge
                              variant="secondary"
                              key={p.id}
                              className="rounded-sm px-1 font-normal h-4 text-[9px]"
                            >
                              {p.nome.split(" ")[0]}
                            </Badge>
                          ))
                      )}
                    </div>
                  </>
                )}
              </Button>
            </PopoverTrigger>             <PopoverContent className="w-[220px] p-2" align="start">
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
                    filteredPacientesList.map((p: any) => {
                      const isSelected = selectedPacs.includes(p.id);
                      return (
                        <div
                          key={p.id}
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
      </div>

      <div className="flex flex-col lg:flex-row gap-3 items-start">
        <Card className="relative overflow-hidden flex-1 min-w-0 w-full">
          {fetchingAgs && (
            <div className="absolute top-0 left-0 right-0 h-0.5 bg-primary/20 overflow-hidden z-30 pointer-events-none">
              <div className="h-full bg-primary animate-pulse w-full" />
            </div>
          )}
          <CardContent className="overflow-auto max-h-[calc(100dvh-180px)] md:max-h-[calc(100vh-220px)] p-0">
            <div
              className={cn(
                "grid min-w-[650px] md:min-w-[800px] lg:min-w-0",
                showSundayException
                  ? "grid-cols-[60px_repeat(7,minmax(0,1fr))]"
                  : "grid-cols-[60px_repeat(6,minmax(0,1fr))]",
              )}
            >
              <div className="sticky top-0 z-20 border-b border-r bg-card p-2 text-xs font-medium text-muted-foreground"></div>
              {days.map((d) => {
                const isToday = isSameDay(d, new Date());
                return (
                  <div
                    key={d.toString()}
                    className={cn(
                      "sticky top-0 z-20 border-b border-r p-2 text-center text-xs font-medium bg-card",
                      isToday && "text-primary font-semibold",
                    )}
                  >
                    {isToday && (
                      <div className="absolute inset-0 bg-primary/10 pointer-events-none" />
                    )}
                    <div className="relative z-10">{format(d, "EEE", { locale: ptBR })}</div>
                    <div className="relative z-10 text-base text-foreground">{format(d, "d")}</div>
                  </div>
                );
              })}
              {TIME_SLOTS.map((slot) => (
                <FragmentRow
                  key={slot.label}
                  slot={slot}
                  days={days}
                  ags={filteredAgs}
                  paidFromDiretoriaIds={paidFromDiretoriaIds}
                  activeDropCellKey={
                    dragOverCellKey && dragOverCellKey.startsWith(slot.label + "|")
                      ? dragOverCellKey
                      : null
                  }
                  isDraggingPatient={Boolean(draggingPatient)}
                  onCellDragOver={handleCellDragOver}
                  onCellDragLeave={handleCellDragLeave}
                  onCellDrop={handleCellDrop}
                  onCellClick={(date: Date) =>
                    setDialog({
                      open: true,
                      defaults: {
                        date: new Date(date.getTime()),
                        hour: slot.hour,
                        minute: slot.minute,
                        professionalId: selectedProfs.length === 1 ? selectedProfs[0] : undefined,
                      },
                    })
                  }
                  onEdit={(a: any) => setDialog({ open: true, editing: a })}
                />
              ))}
            </div>
          </CardContent>
        </Card>

        {selectedProfs.length > 0 && (
          <Card className="w-full lg:w-[270px] xl:w-[290px] shrink-0 overflow-hidden flex flex-col max-h-[calc(100dvh-180px)] md:max-h-[calc(100vh-220px)] shadow-sm">
            <div className="p-3 border-b bg-muted/30 space-y-2 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {selectedProfObjects.length === 1 && (
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: selectedProfObjects[0]?.cor || "var(--primary)",
                      }}
                    />
                  )}
                  <h3 className="text-xs font-semibold text-foreground truncate">
                    {selectedProfObjects.length === 1
                      ? selectedProfObjects[0]?.nome
                      : `Pacientes (${selectedProfs.length} profs)`}
                  </h3>
                </div>
                <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-semibold shrink-0">
                  {sidebarPatients.length}
                </Badge>
              </div>
              <p className="text-[10px] text-muted-foreground leading-snug">
                Arraste um paciente até um horário na agenda para agendar.
              </p>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={sidebarPacSearch}
                  onChange={(e) => setSidebarPacSearch(e.target.value)}
                  placeholder="Filtrar paciente..."
                  className="h-7 pl-7 text-xs bg-background"
                />
              </div>
            </div>

            <div className="overflow-y-auto flex-1 p-2 space-y-1.5 scrollbar-thin">
              {loadingProfPatients ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  Carregando pacientes...
                </div>
              ) : sidebarPatients.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted-foreground px-2">
                  Nenhum paciente ativo vinculado{sidebarPacSearch ? " para esta busca." : " a este profissional."}
                </div>
              ) : (
                sidebarPatients.map((p) => {
                  const isMensal = Boolean(p.valor_mensal && Number(p.valor_mensal) > 0);
                  const isDraggingThis = draggingPatient?.pacienteId === p.id;
                  return (
                    <div
                      key={p.id}
                      draggable
                      onDragStart={(e) => {
                        const payload = {
                          pacienteId: p.id,
                          pacienteNome: p.nome,
                          profissionalId: p.profissional_id,
                        };
                        e.dataTransfer.setData(
                          "application/x-agenda-patient",
                          JSON.stringify(payload),
                        );
                        e.dataTransfer.setData("text/plain", p.nome);
                        e.dataTransfer.effectAllowed = "copy";
                        setDraggingPatient(payload);
                      }}
                      onDragEnd={() => {
                        setDraggingPatient(null);
                        setDragOverCellKey(null);
                      }}
                      className={cn(
                        "flex items-start gap-2 rounded-md border bg-card p-2 cursor-grab active:cursor-grabbing transition-all hover:border-primary/60 hover:bg-primary/5 select-none shadow-2xs",
                        isDraggingThis && "opacity-50 ring-2 ring-primary",
                      )}
                      title="Arraste para um horário na agenda"
                    >
                      <GripVertical className="h-4 w-4 text-muted-foreground/70 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-xs font-medium text-foreground leading-tight truncate">
                          {p.nome}
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge
                            variant="outline"
                            className={cn(
                              "h-4 px-1 text-[8px] font-semibold shrink-0",
                              isMensal
                                ? "border-purple-200 text-purple-700 bg-purple-50/70 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800"
                                : "border-sky-200 text-sky-700 bg-sky-50/70 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800",
                            )}
                          >
                            {isMensal ? "Mensal" : "Por Sessão"}
                          </Badge>
                          {p.especialidades.slice(0, 2).map((spec) => (
                            <span
                              key={spec}
                              className="text-[9px] font-medium text-primary truncate max-w-[110px]"
                            >
                              {spec}
                            </span>
                          ))}
                        </div>
                        {selectedProfs.length > 1 && p.profNomes.length > 0 && (
                          <div className="text-[9px] text-muted-foreground truncate">
                            {p.profNomes.join(", ")}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        )}
      </div>

      <Dialog open={dialog.open} onOpenChange={(o) => setDialog({ open: o })}>
        {dialog.open && (
          <AgendamentoDialog
            editing={dialog.editing}
            defaults={dialog.defaults}
            isFaturaPagaNaDiretoria={Boolean(
              dialog.editing?.id && paidFromDiretoriaIds?.has(dialog.editing.id),
            )}
            onSaved={() => {
              setDialog({ open: false });
              qc.invalidateQueries({ queryKey: ["ags"] });
              qc.invalidateQueries({ queryKey: ["agenda-faturas-pagas-semana"] });
              qc.invalidateQueries({ queryKey: ["patient-ags-dialog"] });
              qc.invalidateQueries({ queryKey: ["faturas"] });
            }}
            onCancel={(a: any) => {
              const currentDialog = { ...dialog };
              setDialog({ open: false });
              setCancelTarget({ ag: a, restoreDialog: currentDialog });
            }}
            triggerNewPatient={(defaultSpecialty, defaultProfessionalId, onSaved) => {
              const currentDialog = { ...dialog };
              setDialog({ open: false });
              setPatientDialogState({
                open: true,
                defaultSpecialty,
                defaultProfessionalId,
                onSaved,
                restoreDialog: currentDialog,
              });
            }}
            triggerEditPatient={(paciente, onSaved) => {
              const currentDialog = { ...dialog };
              setDialog({ open: false });
              setPatientDialogState({
                open: true,
                paciente,
                onSaved,
                restoreDialog: currentDialog,
              });
            }}
            triggerAnamnese={(pacienteId, agendamentoId, profissionalId) => {
              const currentDialog = { ...dialog };
              setDialog({ open: false });
              setAnamneseDialogState({
                open: true,
                pacienteId,
                agendamentoId,
                profissionalId,
                restoreDialog: currentDialog,
              });
            }}
          />
        )}
      </Dialog>

      <Dialog
        open={!!cancelTarget}
        onOpenChange={(o) => {
          if (!o) {
            const restore = cancelTarget?.restoreDialog;
            setCancelTarget(null);
            if (restore && restore.open) {
              setDialog(restore);
            }
          }
        }}
      >
        {cancelTarget && (
          <CancelDialog
            ag={cancelTarget?.ag || cancelTarget}
            onDone={() => {
              setCancelTarget(null);
              qc.invalidateQueries({ queryKey: ["ags"] });
              qc.invalidateQueries({ queryKey: ["patient-ags-dialog"] });
              qc.invalidateQueries({ queryKey: ["faturas"] });
            }}
            onDismiss={() => {
              const restore = cancelTarget?.restoreDialog;
              setCancelTarget(null);
              if (restore && restore.open) {
                setDialog(restore);
              }
            }}
          />
        )}
      </Dialog>

      <Dialog
        open={patientDialogState.open}
        onOpenChange={(o) => {
          if (!o) {
            const restore = patientDialogState.restoreDialog;
            setPatientDialogState((prev) => ({ ...prev, open: false }));
            if (restore) {
              setDialog(restore);
            }
          } else {
            setPatientDialogState((prev) => ({ ...prev, open: true }));
          }
        }}
      >
        {patientDialogState.open && (
          <PacienteFormDialog
            paciente={patientDialogState.paciente}
            defaultSpecialty={patientDialogState.defaultSpecialty}
            defaultProfessionalId={patientDialogState.defaultProfessionalId}
            onSaved={async (newPac: any) => {
              const restore = patientDialogState.restoreDialog;
              setPatientDialogState((prev) => ({ ...prev, open: false }));
              if (patientDialogState.onSaved) {
                await patientDialogState.onSaved(newPac);
              }
              if (restore) {
                setDialog(restore);
              }
            }}
          />
        )}
      </Dialog>

      <Dialog
        open={anamneseDialogState.open}
        onOpenChange={(o) => {
          if (!o) {
            const restore = anamneseDialogState.restoreDialog;
            setAnamneseDialogState((prev) => ({ ...prev, open: false }));
            if (restore) {
              setDialog(restore);
            }
          } else {
            setAnamneseDialogState((prev) => ({ ...prev, open: true }));
          }
        }}
      >
        {anamneseDialogState.open && (
          <AnamneseFormDialog
            pacienteId={anamneseDialogState.pacienteId}
            agendamentoId={anamneseDialogState.agendamentoId}
            profissionalId={anamneseDialogState.profissionalId}
            onClose={() => {
              const restore = anamneseDialogState.restoreDialog;
              setAnamneseDialogState((prev) => ({ ...prev, open: false }));
              if (restore) {
                setDialog(restore);
              }
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

const safeFormatDate = (dateVal: any, formatStr: string, options?: any) => {
  if (!dateVal) return "—";
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return "—";
  try {
    return format(d, formatStr, options);
  } catch (e) {
    return "—";
  }
};

const isApoio = (spec: string) => spec && (spec.toLowerCase() === "apoio" || spec.toUpperCase() === "AP");

const getEspecialidade = (a: any) => {
  if (!a) return null;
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
  return null;
};

const syncAgendamentoFinanceiro = async (
  _agendamentoId: string,
  _pacienteId: string,
  _profissionalId: string,
  _dataInicio: string,
  _status: string,
  _tipoAgendamento: "sessao" | "anamnese",
  _especialidade: string,
  _valor: number,
  _meioPagamento?: string,
) => {
  // O banco de dados (através do trigger tg_sync_agendamento_financeiro) gerencia
  // todo o sincronismo e cálculo de faturas/itens de forma atômica e consistente.
  // Retornamos imediatamente para evitar race conditions ou sobrescrever valores customizados.
  return;
};

const FragmentRow = memo(
  function FragmentRow({
    slot,
    days,
    ags,
    paidFromDiretoriaIds,
    activeDropCellKey,
    isDraggingPatient,
    onCellDragOver,
    onCellDragLeave,
    onCellDrop,
    onCellClick,
    onEdit,
  }: any) {
    return (
      <>
        <div className="border-b border-r p-1 text-right text-xs text-muted-foreground">
          {slot.label}
        </div>
        {days.map((d: Date) => {
          const cellAgs = Array.isArray(ags)
            ? ags.filter((a: any) => {
                const dt = new Date(a.data_inicio);
                if (!isSameDay(dt, d)) return false;
                const hour = dt.getHours();
                const minute = dt.getMinutes();
                return hour === slot.hour && (slot.minute === 0 ? minute < 30 : minute >= 30);
              })
            : [];
          const cellKey = `${slot.label}|${format(d, "yyyy-MM-dd")}`;
          const isDropTarget = activeDropCellKey === cellKey;
          return (
            <div
              key={d.toString() + slot.label}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "copy";
                if (!isDropTarget) onCellDragOver?.(cellKey);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  onCellDragLeave?.(cellKey);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onCellDrop?.(d, slot, e);
              }}
              className={cn(
                "group relative min-h-[48px] border-b border-r p-1 hover:bg-muted/10 transition-colors",
                isDraggingPatient && !isDropTarget && "hover:bg-primary/5",
                isDropTarget && "bg-primary/15 ring-2 ring-inset ring-primary/70",
              )}
            >
              {isDropTarget && (
                <div className="pointer-events-none mb-1 flex items-center justify-center rounded border border-dashed border-primary bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                  Soltar aqui
                </div>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCellClick(d);
                }}
                className="absolute top-1 right-1 z-10 flex h-8 w-8 md:h-5 md:w-5 items-center justify-center rounded-full bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-all duration-200 shadow-sm border border-primary/20 cursor-pointer before:content-[''] before:absolute before:-inset-2 md:before:hidden"
                title="Adicionar sessão"
              >
                <Plus className="h-4 w-4 md:h-3.5 md:w-3.5" />
              </button>
              {cellAgs.map((a: any) => {
                const isMensal = Boolean(
                  (a.pacientes?.valor_mensal && Number(a.pacientes.valor_mensal) > 0) ||
                  (a.servicos?.nome?.toLowerCase() === "apoio" && a.pacientes?.apoio_frequencia !== "avulso")
                );

                const agora = new Date();
                const fimSessao = a.data_fim ? new Date(a.data_fim) : new Date(a.data_inicio);
                const passouHorario = agora > fimSessao;

                const normalizedStatus = String(a.status || "").trim().toLowerCase();
                const isFaturaPagaNaDiretoria = Boolean(paidFromDiretoriaIds?.has(a.id));
                const isStatusPago = normalizedStatus === "pago" || isFaturaPagaNaDiretoria;

                const pagParsed = parsePagamentoSimples(a.observacoes);
                const isParcial =
                  !isStatusPago &&
                  (normalizedStatus === "pago_parcial" ||
                    (pagParsed.isParcial &&
                      normalizedStatus !== "cancelado" &&
                      normalizedStatus !== "ferias"));
                const isQuitado = isStatusPago;

                const naoPago =
                  !isQuitado &&
                  !isParcial &&
                  normalizedStatus !== "cancelado" &&
                  normalizedStatus !== "ferias";
                const isAtrasadoNaoPago =
                  !isMensal && !isStatusPago && passouHorario && (naoPago || isParcial);

                const meio = pagParsed.meio;

                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit(a);
                    }}
                    className={cn(
                      "mb-1 block w-full rounded-md border-l-4 bg-card pl-2 pr-6 py-1 text-left text-xs shadow-sm transition hover:shadow relative",
                      isAtrasadoNaoPago && "ring-2 ring-rose-500 bg-rose-50/50 dark:bg-rose-950/30 border-l-rose-600 shadow-rose-100 dark:shadow-none"
                    )}
                    style={{ borderLeftColor: isAtrasadoNaoPago ? "#e11d48" : (a.profissionais?.cor ?? "var(--primary)") }}
                  >
                    <div className="truncate font-medium text-foreground">{a.pacientes?.nome}</div>
                    <div className="truncate text-[10px] text-muted-foreground">
                      {safeFormatDate(a.data_inicio, "HH:mm")} {a.salas?.nome ? `• ${a.salas.nome}` : ""}
                    </div>
                    <div className="truncate text-[9px] text-muted-foreground">
                      {a.profissionais?.nome}
                    </div>
                    {getEspecialidade(a) && (
                      <div className="truncate text-[9px] font-medium text-primary">
                        {getEspecialidade(a)}
                      </div>
                    )}
                    {(() => {
                      const obsDisplay =
                        pagParsed.cleanObservacoes ||
                        (a.status === "cancelado" ? (a.motivo_cancelamento || "").trim() : "");
                      return obsDisplay ? (
                        <div className="truncate text-[9px] text-muted-foreground italic font-normal" title={obsDisplay}>
                          {obsDisplay}
                        </div>
                      ) : null;
                    })()}
                    <div className="flex items-center gap-1 mt-1 flex-wrap">
                      {/* Modalidade de Pagamento */}
                      {isMensal ? (
                        <Badge
                          variant="outline"
                          className="h-4 px-1 text-[8px] font-semibold shrink-0 border-purple-200 text-purple-700 bg-purple-50/70 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800"
                        >
                          Mensal
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className={cn(
                            "h-4 px-1 text-[8px] font-semibold shrink-0 border",
                            isAtrasadoNaoPago
                              ? "border-rose-400 text-rose-700 bg-rose-100/90 font-bold dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700"
                              : "border-sky-200 text-sky-700 bg-sky-50/70 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800"
                          )}
                        >
                          Por Sessão
                        </Badge>
                      )}

                      {/* Alerta em Vermelho: Sessão encerrada sem pagamento ou com saldo restante pendente */}
                      {isAtrasadoNaoPago && (
                        <Badge
                          variant="destructive"
                          className="h-4 px-1 text-[8px] font-extrabold uppercase shrink-0 bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-0.5 animate-pulse shadow-2xs"
                          title={isParcial && pagParsed.pagamentoParcial ? `Sessão com pagamento parcial pendente: ${pagParsed.pagamentoParcial}` : "Sessão finalizada sem confirmação de pagamento!"}
                        >
                          <AlertCircle className="h-2.5 w-2.5" />
                          Cobrar
                        </Badge>
                      )}

                      {/* Status da Sessão */}
                      {isParcial ? (
                        <Badge
                          variant="outline"
                          className="h-4 px-1 text-[8px] uppercase font-bold shrink-0 border border-amber-500/40 text-amber-700 bg-amber-50/80 dark:bg-amber-950/40 dark:text-amber-300"
                          title={pagParsed.pagamentoParcial || "Pagamento parcial registrado"}
                        >
                          Parcial
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className={cn(
                            "h-4 px-1 text-[8px] uppercase font-bold shrink-0 border",
                            a.status === "confirmado" &&
                              "border-green-500/30 text-green-600 bg-green-50/50",
                            isStatusPago &&
                              "border-emerald-500/30 text-emerald-600 bg-emerald-50/50",
                            a.status === "cancelado" &&
                              "border-red-500/30 text-red-600 bg-red-50/50",
                            a.status === "realizado" &&
                              (isAtrasadoNaoPago
                                ? "border-rose-400 text-rose-700 bg-rose-50 dark:bg-rose-950/40 dark:text-rose-300"
                                : "border-blue-500/30 text-blue-600 bg-blue-50/50"),
                            a.status === "falta" &&
                              "border-orange-500/30 text-orange-600 bg-orange-50/50",
                            a.status === "pendente" &&
                              (isAtrasadoNaoPago
                                ? "border-rose-400 text-rose-700 bg-rose-50 dark:bg-rose-950/40 dark:text-rose-300"
                                : "border-yellow-500/30 text-yellow-600 bg-yellow-50/50"),
                            a.status === "ferias" &&
                              "border-sky-500/30 text-sky-600 bg-sky-50/50",
                          )}
                        >
                          {isStatusPago ? "Pago" : (STATUS_LABEL[a.status] || a.status)}
                        </Badge>
                      )}

                      {(isQuitado || isParcial) && meio && (
                        <Badge
                          variant="secondary"
                          className={cn(
                            "h-4 px-1 text-[8px] font-semibold shrink-0 border-none",
                            isParcial
                              ? "bg-amber-100/90 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
                              : "bg-emerald-100/80 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                          )}
                        >
                          {meio}
                        </Badge>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })}
      </>
    );
  },
  (prevProps, nextProps) => {
    return (
      prevProps.slot === nextProps.slot &&
      prevProps.ags === nextProps.ags &&
      prevProps.days === nextProps.days &&
      prevProps.paidFromDiretoriaIds === nextProps.paidFromDiretoriaIds &&
      prevProps.activeDropCellKey === nextProps.activeDropCellKey &&
      prevProps.isDraggingPatient === nextProps.isDraggingPatient
    );
  }
);

function AgendamentoDialog({
  editing,
  defaults,
  isFaturaPagaNaDiretoria = false,
  onSaved,
  onCancel,
  triggerNewPatient,
  triggerEditPatient,
  triggerAnamnese,
}: {
  editing?: any;
  defaults?: any;
  isFaturaPagaNaDiretoria?: boolean;
  onSaved: () => void;
  onCancel: (a: any) => void;
  triggerNewPatient: (
    defaultSpecialty: string,
    defaultProfessionalId: string,
    onSaved: (newPac: any) => void,
  ) => void;
  triggerEditPatient: (paciente: any, onSaved: () => void) => void;
  triggerAnamnese?: (pacienteId: string, agendamentoId?: string, profissionalId?: string) => void;
}) {
  const qc = useQueryClient();
  const initialStart =
    editing && editing.data_inicio
      ? safeFormatDate(editing.data_inicio, "yyyy-MM-dd'T'HH:mm")
      : defaults?.date
        ? format(
            new Date(
              new Date(defaults.date).setHours(defaults.hour ?? 8, defaults.minute ?? 0, 0, 0),
            ),
            "yyyy-MM-dd'T'HH:mm",
          )
        : format(new Date(), "yyyy-MM-dd'T'HH:mm");
  const initialEnd =
    editing && editing.data_fim
      ? safeFormatDate(editing.data_fim, "yyyy-MM-dd'T'HH:mm")
      : format(new Date(new Date(initialStart).getTime() + 60 * 60000), "yyyy-MM-dd'T'HH:mm");

  const initialTipo: "sessao" | "anamnese" = editing?.observacoes?.startsWith("[Tipo: Anamnese]")
    ? "anamnese"
    : "sessao";
  const [tipoAgendamento, setTipoAgendamento] = useState<"sessao" | "anamnese">(initialTipo);

  const {
    meio: initialMeio,
    pagamentoParcial: initialPagParcial,
    pagamentos: initialPagamentosList,
    isParcial: initialIsParcial,
    cleanObservacoes: initialParsedCleanObs,
  } = parsePagamentoSimples(editing?.observacoes);

  const initialPaymentMethod = initialMeio || "Pix";
  const initialPacientePagouFalta =
    editing?.status === "falta" && (initialPagParcial || editing?.observacoes?.includes("[Meio:")) ? "sim" : "nao";
  const [pacientePagouFalta, setPacientePagouFalta] = useState<"sim" | "nao">(initialPacientePagouFalta);

  const isAlreadyPago =
    String(editing?.status || "").trim().toLowerCase() === "pago" ||
    Boolean(isFaturaPagaNaDiretoria);

  const initialStatus =
    isAlreadyPago
      ? "pago"
      : (editing?.status === "pago_parcial" || (initialIsParcial && editing?.status !== "realizado" && editing?.status !== "falta"))
        ? "pago_parcial"
        : editing?.status ?? "pendente";

  const defaultDateStr = initialStart ? initialStart.slice(0, 10) : new Date().toISOString().slice(0, 10);
  const initialPagamentosParciais: ItemPagamentoParcial[] =
    initialPagamentosList.length > 0
      ? initialPagamentosList
      : [{ data: defaultDateStr, forma: "Pix", valor: "" }];

  const [pagamentosParciais, setPagamentosParciais] = useState<ItemPagamentoParcial[]>(initialPagamentosParciais);
  const [showSplitInPago, setShowSplitInPago] = useState<boolean>(
    initialStatus === "pago" && initialPagamentosList.length > 1,
  );

  const initialObservacoes =
    initialParsedCleanObs ||
    (editing?.status === "cancelado" ? (editing?.motivo_cancelamento || "").trim() : "");

  const initialProfId = editing?.profissional_id ?? defaults?.professionalId ?? "";

  const [form, setForm] = useState({
    paciente_id: editing?.paciente_id ?? defaults?.patientId ?? "",
    profissional_id: initialProfId,
    servico_id: editing?.servico_id ?? "",
    data_inicio: initialStart,
    data_fim: initialEnd,
    status: initialStatus,
    recorrencia: editing?.recorrencia ?? "unica",
    observacoes: initialObservacoes,
    meio_pagamento: initialPaymentMethod,
    sala_id: editing?.sala_id ?? "",
    plano_aba: editing?.plano_aba ?? null,
  });

  const [pacienteOpen, setPacienteOpen] = useState(false);
  const [recorrenciaConfirmOpen, setRecorrenciaConfirmOpen] = useState(false);
  const [planoAbaOpen, setPlanoAbaOpen] = useState(false);
  const [sessionReportOpen, setSessionReportOpen] = useState(false);
  const [relatorioSessao, setRelatorioSessao] = useState(() =>
    parseRelatorioSessao(editing?.observacoes),
  );
  const hasRelatorioSessao = relatorioSessao.trim().length > 0;
  const [apoioFrequencia, setApoioFrequencia] = useState<string>('2x');
  const [apoioValorPersonalizado, setApoioValorPersonalizado] = useState<string>('');

  const [feriasFieldsOpen, setFeriasFieldsOpen] = useState(initialStatus === "ferias");
  const [feriasStart, setFeriasStart] = useState(defaultDateStr);
  const [feriasEnd, setFeriasEnd] = useState(defaultDateStr);

  const applyPatientFeriasMutation = useMutation({
    mutationFn: async () => {
      if (!form.paciente_id || !feriasStart || !feriasEnd) {
        throw new Error("Selecione o período de férias");
      }
      const startIso = new Date(feriasStart + "T00:00:00").toISOString();
      const endIso = new Date(feriasEnd + "T23:59:59").toISOString();

      const { error } = await supabase
        .from("agendamentos")
        .update({ status: "ferias" })
        .eq("paciente_id", form.paciente_id)
        .gte("data_inicio", startIso)
        .lte("data_inicio", endIso);

      if (error) throw error;
    },
    onMutate: async () => {
      if (!form.paciente_id || !feriasStart || !feriasEnd) return;
      const startMs = new Date(feriasStart + "T00:00:00").getTime();
      const endMs = new Date(feriasEnd + "T23:59:59").getTime();

      await Promise.all([
        qc.cancelQueries({ queryKey: ["ags"] }),
        qc.cancelQueries({ queryKey: ["freq-agendamentos"] }),
      ]);

      const previousAgs = qc.getQueriesData<any[]>({ queryKey: ["ags"] });
      const previousFreq = qc.getQueriesData<any[]>({ queryKey: ["freq-agendamentos"] });

      const patchList = (old: any) => {
        if (!Array.isArray(old)) return old;
        return old.map((a: any) => {
          if (a.paciente_id !== form.paciente_id) return a;
          const t = new Date(a.data_inicio).getTime();
          if (t >= startMs && t <= endMs) {
            return { ...a, status: "ferias" };
          }
          return a;
        });
      };

      qc.setQueriesData({ queryKey: ["ags"] }, patchList);
      qc.setQueriesData({ queryKey: ["freq-agendamentos"] }, patchList);
      setFeriasFieldsOpen(false);

      return { previousAgs, previousFreq };
    },
    onSuccess: () => {
      toast.success("Férias do paciente aplicadas com sucesso!");
      setFeriasFieldsOpen(false);
      onSaved();
    },
    onError: (err: any, _vars, context) => {
      if (context?.previousAgs) {
        context.previousAgs.forEach(([key, data]) => qc.setQueryData(key, data));
      }
      if (context?.previousFreq) {
        context.previousFreq.forEach(([key, data]) => qc.setQueryData(key, data));
      }
      toast.error("Erro ao aplicar férias: " + err.message);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["ags"] });
      qc.invalidateQueries({ queryKey: ["freq-agendamentos"] });
      qc.invalidateQueries({ queryKey: ["patient-ags-dialog"] });
    },
  });

  const handleApplyPatientFerias = () => {
    if (!feriasStart || !feriasEnd) {
      toast.error("Por favor, informe a data de início e fim.");
      return;
    }
    applyPatientFeriasMutation.mutate();
  };

  const [selectedSpecialty, setSelectedSpecialty] = useState(() => {
    if (editing) {
      return editing.servicos?.nome || getEspecialidade(editing) || "";
    }
    return "";
  });

  const specialtyUpper = (selectedSpecialty || "").toUpperCase();

  const { data: pacientes = [] } = useQuery({
    queryKey: ["pac-min"],
    queryFn: async () => (await supabase.from("pacientes").select("id, nome, valor_mensal, apoio_frequencia, apoio_valor_personalizado, cids_secundarios").order("nome")).data ?? [],
    staleTime: 5 * 60 * 1000,
  });

  const { data: profPacientes = [] } = useQuery({
    queryKey: ["prof-pacientes-agenda", form.profissional_id],
    queryFn: async () => {
      if (!form.profissional_id) return [];
      const { data, error } = await supabase
        .from("paciente_profissional")
        .select("paciente_id")
        .eq("profissional_id", form.profissional_id);
      if (error) throw error;
      return (data ?? []).map((item: any) => item.paciente_id);
    },
    enabled: !!form.profissional_id,
  });
  const { data: profissionais = [] } = useQuery({
    queryKey: ["prof-min"],
    queryFn: async () =>
      (
        await supabase
          .from("profissionais")
          .select("id, nome, cor, especialidade, valor_sessao, valores_config, ativo")
          .order("nome")
      ).data ?? [],
    staleTime: 5 * 60 * 1000,
  });
  const { data: servicos = [] } = useQuery({
    queryKey: ["serv-min"],
    queryFn: async () =>
      (
        await supabase
          .from("servicos")
          .select("id, nome, duracao_minutos")
          .eq("ativo", true)
          .order("nome")
      ).data ?? [],
    staleTime: 5 * 60 * 1000,
  });
  const { data: salas = [] } = useQuery({
    queryKey: ["salas-dialog"],
    queryFn: async () =>
      (
        await supabase
          .from("salas")
          .select("id, nome")
          .eq("ativo", true)
          .order("nome")
      ).data ?? [],
    staleTime: 5 * 60 * 1000,
  });

  // Auto-seleciona a sala padrão do profissional quando ele estiver selecionado e o agendamento não tiver sala definida
  useEffect(() => {
    if (!editing && form.profissional_id && (!form.sala_id || form.sala_id === "sem_sala")) {
      const defaultRoomId = getDefaultRoomIdForProfessional(form.profissional_id, profissionais, salas);
      if (defaultRoomId) {
        setForm((prev) => ({
          ...prev,
          sala_id: defaultRoomId,
        }));
      }
    }
  }, [form.profissional_id, profissionais, salas, editing]);

  const { data: patientAgs = [] } = useQuery({
    queryKey: ["patient-ags-dialog", form.paciente_id],
    queryFn: async () => {
      if (!form.paciente_id) return [];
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
          observacoes,
          plano_aba,
          profissionais (
            id,
            nome,
            cor
          ),
          servicos (
            id,
            nome
          ),
          salas (
            id,
            nome
          )
        `)
        .eq("paciente_id", form.paciente_id)
        .order("data_inicio", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!form.paciente_id,
  });

  const sortedPatientAgs = useMemo(() => {
    if (!Array.isArray(patientAgs)) return [];
    return [...patientAgs]
      .filter((a: any) => a?.data_inicio && !isNaN(new Date(a.data_inicio).getTime()))
      .sort((a, b) => new Date(a.data_inicio).getTime() - new Date(b.data_inicio).getTime());
  }, [patientAgs]);

  const { data: responsaveisPaciente = [] } = useQuery({
    queryKey: ["responsaveis-paciente-dialog", form.paciente_id],
    queryFn: async () => {
      if (!form.paciente_id) return [];
      const { data, error } = await supabase
        .from("responsaveis")
        .select("telefone, whatsapp, nome")
        .eq("paciente_id", form.paciente_id);
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!form.paciente_id,
  });

  // Localiza o paciente selecionado para recuperar os detalhes de faturamento/cobrança
  const selectedPaciente = Array.isArray(pacientes) ? pacientes.find((p: any) => p.id === form.paciente_id) : undefined;
  const isMensal = !!(selectedPaciente?.valor_mensal && selectedPaciente.valor_mensal > 0);
  const showMeioPagamento =
    form.status === "pago" || (form.status === "falta" && pacientePagouFalta === "sim");

  const whatsappUrl = useMemo(() => {
    if (!Array.isArray(responsaveisPaciente) || !responsaveisPaciente.length) return null;
    const respWithWhats = responsaveisPaciente.find((r: any) => r?.whatsapp);
    const respWithTel = responsaveisPaciente.find((r: any) => r?.telefone);
    const num =
      respWithWhats?.whatsapp ||
      respWithWhats?.telefone ||
      respWithTel?.whatsapp ||
      respWithTel?.telefone;
    if (!num) return null;

    const cleanNum = String(num).replace(/\D/g, "");
    if (!cleanNum) return null;

    let phoneWithCountry = cleanNum;
    if (cleanNum.length === 10 || cleanNum.length === 11) {
      phoneWithCountry = "55" + cleanNum;
    }

    const dateObj = form.data_inicio ? new Date(form.data_inicio) : null;
    let formattedDate = "";
    if (dateObj && !isNaN(dateObj.getTime())) {
      const rawDateStr = format(dateObj, "EEEE, dd/MM 'às' HH:mm", { locale: ptBR });
      formattedDate = rawDateStr.charAt(0).toUpperCase() + rawDateStr.slice(1);
    }

    let textMsg = "";
    if (tipoAgendamento === "anamnese") {
      textMsg = `Olá!
Estou com uma vaga para Avaliação de ${selectedSpecialty || "terapia"} para *${formattedDate}*.

Você tem interesse em agendar a avaliação?`;
    } else {
      textMsg = `Olá!
Sua sessão de ${selectedSpecialty || "terapia"} está agendada para *${formattedDate}*.

Você pode confirmar, por favor?

*Importante: em caso de ausência ou cancelamento sem aviso prévio, a sessão será cobrada normalmente.*

Fico à disposição para qualquer dúvida!`;
    }

    const msg = encodeURIComponent(textMsg);
    return `https://wa.me/${phoneWithCountry}?text=${msg}`;
  }, [
    responsaveisPaciente,
    selectedPaciente,
    editing,
    form.data_inicio,
    selectedSpecialty,
    tipoAgendamento,
  ]);

  const displayedPacientes = useMemo(() => {
    let basePacientes = Array.isArray(pacientes) ? pacientes : [];
    if (form.profissional_id) {
      basePacientes = basePacientes.filter((p: any) =>
        profPacientes.includes(p.id) || p.id === form.paciente_id
      );
    }

    if (!selectedSpecialty) {
      if (!form.profissional_id) return basePacientes;
      const selectedProf = Array.isArray(profissionais)
        ? profissionais.find((p: any) => p.id === form.profissional_id)
        : undefined;
      if (!selectedProf) return basePacientes;
      const targetSpecs = selectedProf.especialidade
        ? selectedProf.especialidade.split(",").map((s: string) => s.trim().toLowerCase())
        : [];
      if (targetSpecs.length === 0) return basePacientes;
      return basePacientes.filter((p: any) => {
        const pacSpecs = Array.isArray(p.cids_secundarios) 
          ? p.cids_secundarios.map((s: any) => String(s).trim().toLowerCase()) 
          : [];
        return pacSpecs.some((s: string) => targetSpecs.includes(s));
      });
    }

    const targetSpec = selectedSpecialty.trim().toLowerCase();
    return basePacientes.filter((p: any) => {
      const pacSpecs = Array.isArray(p.cids_secundarios) 
        ? p.cids_secundarios.map((s: any) => String(s).trim().toLowerCase()) 
        : [];
      return pacSpecs.includes(targetSpec);
    });
  }, [pacientes, form.profissional_id, selectedSpecialty, profissionais, profPacientes]);

  const formDate = form.data_inicio ? form.data_inicio.split("T")[0] : "";
  const formTime = form.data_inicio ? form.data_inicio.split("T")[1] : "";

  // 1. Filter professionals registered on patient's file (having custom discounts)
  const patientProfessionals = useMemo(() => {
    if (!form.paciente_id || !Array.isArray(profissionais)) return [];
    return profissionais.filter((prof: any) => {
      if (isProfissionalAdmin(prof)) return false;
      const config = prof.valores_config as any;
      return (
        Array.isArray(config?.descontos) &&
        config.descontos.some((d: any) => d.paciente_id === form.paciente_id)
      );
    });
  }, [profissionais, form.paciente_id]);

  // Fallback to all active professionals if none are configured on the patient's card
  const displayedProfessionals = useMemo(() => {
    if (patientProfessionals.length > 0) {
      return patientProfessionals.filter((p: any) => !isProfissionalAdmin(p));
    }
    return Array.isArray(profissionais) ? profissionais.filter((p: any) => !isProfissionalAdmin(p)) : [];
  }, [patientProfessionals, profissionais]);

  // 2. Parse specialties registered on selected professional's file
  const professionalSpecialties = useMemo(() => {
    if (!form.profissional_id) return [];
    const prof = Array.isArray(profissionais) ? profissionais.find((p: any) => p.id === form.profissional_id) : undefined;
    if (!prof) return [];
    const specs = prof.especialidade
      ? prof.especialidade
          .split(",")
          .map((s: string) => s.trim())
          .filter(Boolean)
      : [];
    if (selectedSpecialty && !specs.includes(selectedSpecialty)) {
      specs.push(selectedSpecialty);
    }
    return specs;
  }, [profissionais, form.profissional_id, selectedSpecialty]);

  // Auto-select specialty if only one is available
  const professionalSpecialtiesKey = professionalSpecialties.join(",");
  useEffect(() => {
    if (professionalSpecialties.length === 1) {
      if (selectedSpecialty !== professionalSpecialties[0]) {
        setSelectedSpecialty(professionalSpecialties[0]);
      }
    } else if (professionalSpecialties.length > 0) {
      if (selectedSpecialty && !professionalSpecialties.includes(selectedSpecialty)) {
        setSelectedSpecialty("");
      }
    } else {
      if (selectedSpecialty !== "") {
        setSelectedSpecialty("");
      }
    }
  }, [professionalSpecialtiesKey, selectedSpecialty]);

  // Ao arrastar um paciente para a agenda, pré-selecionar a especialidade compatível automaticamente
  useEffect(() => {
    if (
      !editing &&
      !selectedSpecialty &&
      form.paciente_id &&
      form.profissional_id &&
      Array.isArray(pacientes) &&
      pacientes.length > 0 &&
      Array.isArray(profissionais) &&
      profissionais.length > 0
    ) {
      const pac = pacientes.find((p: any) => p.id === form.paciente_id);
      const prof = profissionais.find((p: any) => p.id === form.profissional_id);
      if (!pac || !prof) return;
      const profSpecs = prof.especialidade
        ? prof.especialidade
            .split(",")
            .map((s: string) => s.trim())
            .filter(Boolean)
        : [];
      const pacSpecs = Array.isArray(pac.cids_secundarios)
        ? pac.cids_secundarios.filter((s: any): s is string => typeof s === "string")
        : [];
      const matched = profSpecs.filter((ps: string) =>
        pacSpecs.some((s: string) => s.toLowerCase() === ps.toLowerCase()),
      );
      if (matched.length === 1) {
        setSelectedSpecialty(matched[0]);
      } else if (matched.length === 0 && profSpecs.length === 1) {
        setSelectedSpecialty(profSpecs[0]);
      }
    }
  }, [editing, selectedSpecialty, form.paciente_id, form.profissional_id, pacientes, profissionais]);

  useEffect(() => {
    if (selectedPaciente) {
      setApoioFrequencia((selectedPaciente.apoio_frequencia as any) || '2x');
      setApoioValorPersonalizado(selectedPaciente.apoio_valor_personalizado ? String(selectedPaciente.apoio_valor_personalizado) : '');
    }
  }, [form.paciente_id, selectedPaciente]);

  // 3. Find configured rates/plans
  const currentPricing = useMemo(() => {
    if (!form.profissional_id || !selectedSpecialty) return null;
    const prof = Array.isArray(profissionais) ? profissionais.find((p: any) => p.id === form.profissional_id) : undefined;
    if (!prof) return null;

    const config = (prof.valores_config as any) || { especialidades: [], descontos: [] };

    // Check custom patient discount
    const discount = Array.isArray(config.descontos)
      ? config.descontos.find(
          (d: any) =>
            d.paciente_id === form.paciente_id &&
            typeof d.especialidade === "string" &&
            d.especialidade.toLowerCase() === selectedSpecialty.toLowerCase(),
        )
      : null;

    if (discount) {
      return {
        type: "Paciente (Desconto)",
        valor_sessao: discount.valor_sessao,
        valor_avaliacao: discount.valor_avaliacao,
      };
    }

    // Check standard specialty rates
    const specConfig = Array.isArray(config.especialidades)
      ? config.especialidades.find(
          (e: any) =>
            typeof e?.nome === "string" && e.nome.toLowerCase() === selectedSpecialty.toLowerCase(),
        )
      : null;
    if (specConfig) {
      return {
        type: "Padrão Especialidade",
        valor_sessao:
          specialtyUpper === "AP" ? null : (specConfig.valor_sessao ?? prof.valor_sessao),
        valor_avaliacao: specConfig.valor_avaliacao,
        plano_mensal: specConfig.plano_mensal,
      };
    }

    // Default professional rate
    return {
      type: "Padrão Profissional",
      valor_sessao: prof.valor_sessao,
      valor_avaliacao: null,
    };
  }, [form.profissional_id, form.paciente_id, selectedSpecialty, profissionais, specialtyUpper]);

  const getSelectedSpecialtyDuration = () => {
    const specUpper = (selectedSpecialty || "").toUpperCase();
    if (specUpper === "AT ABA") return 90;
    const s: any = Array.isArray(servicos) ? servicos.find(
      (x: any) => x.nome?.toLowerCase() === selectedSpecialty?.toLowerCase(),
    ) : undefined;
    return s ? s.duracao_minutos : 60;
  };

  const valorEsperado = useMemo(() => {
    if (specialtyUpper !== "AP" && currentPricing) {
      return tipoAgendamento === "sessao"
        ? Number(currentPricing.valor_sessao ?? 0)
        : Number(currentPricing.valor_avaliacao ?? currentPricing.valor_sessao ?? 0);
    }
    return 0;
  }, [specialtyUpper, currentPricing, tipoAgendamento]);

  const parseValorBR = (val?: number | string | null): number => {
    if (val == null) return 0;
    const raw = String(val).trim();
    if (!raw) return 0;
    const normalized = raw.includes(",")
      ? raw.replace(/\./g, "").replace(",", ".")
      : raw;
    const num = Number(normalized);
    return Number.isFinite(num) ? num : 0;
  };

  const totalPagoParcial = useMemo(
    () => pagamentosParciais.reduce((acc, p) => acc + parseValorBR(p.valor), 0),
    [pagamentosParciais],
  );
  const saldoRestanteParcial = Math.max(0, valorEsperado - totalPagoParcial);
  const isParcialQuitado = valorEsperado > 0 && totalPagoParcial + 0.009 >= valorEsperado;



  const handleDateChange = (dateVal: string) => {
    if (!dateVal) return;
    const timeVal = form.data_inicio ? form.data_inicio.split("T")[1] || "09:00" : "09:00";
    const newStart = `${dateVal}T${timeVal}`;
    const duration = getSelectedSpecialtyDuration();
    const newEnd = safeFormatDate(
      new Date(newStart).getTime() + duration * 60000,
      "yyyy-MM-dd'T'HH:mm",
    );
    setForm({
      ...form,
      data_inicio: newStart,
      data_fim: newEnd,
    });
  };

  const handleTimeChange = (timeVal: string) => {
    if (!timeVal) return;
    const dateVal = form.data_inicio
      ? form.data_inicio.split("T")[0] || safeFormatDate(new Date(), "yyyy-MM-dd")
      : safeFormatDate(new Date(), "yyyy-MM-dd");
    const newStart = `${dateVal}T${timeVal}`;
    const duration = getSelectedSpecialtyDuration();
    const newEnd = safeFormatDate(
      new Date(newStart).getTime() + duration * 60000,
      "yyyy-MM-dd'T'HH:mm",
    );
    setForm({
      ...form,
      data_inicio: newStart,
      data_fim: newEnd,
    });
  };

  const handlePacienteChange = (pacId: string) => {
    setForm((prev) => ({
      ...prev,
      paciente_id: pacId,
    }));
  };

  const handleProfissionalChange = (profId: string) => {
    const defaultRoomId = getDefaultRoomIdForProfessional(profId, profissionais, salas);
    setForm((prev) => ({
      ...prev,
      profissional_id: profId,
      sala_id: defaultRoomId || prev.sala_id,
    }));
    setSelectedSpecialty("");
  };

  const handleSpecialtyChange = (spec: string) => {
    setSelectedSpecialty(spec);
    const specUpper = (spec || "").toUpperCase();
    const s: any = Array.isArray(servicos) ? servicos.find((x: any) => x.nome?.toLowerCase() === spec?.toLowerCase()) : undefined;
    const duration = specUpper === "AT ABA" ? 90 : (s ? s.duracao_minutos : 60);
    const newEnd = safeFormatDate(
      new Date(form.data_inicio).getTime() + duration * 60000,
      "yyyy-MM-dd'T'HH:mm",
    );
    setForm((prev) => ({
      ...prev,
      data_fim: newEnd,
    }));
  };

  const save = useMutation({
    mutationFn: async (updateAllFuture: boolean = false) => {
      if (!form.paciente_id || !form.profissional_id)
        throw new Error("Selecione paciente e profissional");

      const isApoioVal = selectedSpecialty && (selectedSpecialty.toLowerCase() === "apoio" || selectedSpecialty.toUpperCase() === "AP");
      if (isApoioVal && form.paciente_id) {
        const { error: pacUpdateErr } = await supabase
          .from("pacientes")
          .update({
            apoio_frequencia: apoioFrequencia,
            apoio_valor_personalizado: apoioValorPersonalizado ? Number(apoioValorPersonalizado) : null,
          })
          .eq("id", form.paciente_id);
        if (pacUpdateErr) throw pacUpdateErr;
      }

      const start = new Date(form.data_inicio).toISOString();
      const end = new Date(form.data_fim).toISOString();
      
      if (form.status !== "cancelado" && form.status !== "falta") {
        const { data: conflicts } = await supabase
          .from("agendamentos")
          .select("id")
          .eq("profissional_id", form.profissional_id)
          .neq("status", "cancelado")
          .neq("status", "falta")
          .lt("data_inicio", end)
          .gt("data_fim", start);
        const others = (conflicts ?? []).filter((c) => c.id !== editing?.id);
        if (others.length > 0) {
          const ok = confirm(
            "⚠ Conflito de horário detectado para este profissional. Deseja salvar mesmo assim?",
          );
          if (!ok) throw new Error("Cancelado pelo usuário");
        }
      }

      let matchingServico = Array.isArray(servicos) ? servicos.find(
        (s: any) => s.nome?.toLowerCase() === selectedSpecialty?.toLowerCase(),
      ) : undefined;

      if (!matchingServico && selectedSpecialty) {
        const specUpper = (selectedSpecialty || "").toUpperCase();
        const duration = specUpper === "AT ABA" ? 90 : 60;
        const { data: newServ, error: servError } = await supabase
          .from("servicos")
          .insert({ nome: selectedSpecialty, duracao_minutos: duration })
          .select()
          .single();
        if (servError) throw servError;
        matchingServico = newServ;
        qc.invalidateQueries({ queryKey: ["serv-min"] });
      }

      const usingSplitPayments =
        form.status === "pago_parcial" || (form.status === "pago" && showSplitInPago);
      const activePagamentos = usingSplitPayments
        ? pagamentosParciais.filter((p) => parseValorBR(p.valor) > 0 || Boolean(p.data))
        : [];
      const totalPagoNow = activePagamentos.reduce((acc, p) => acc + parseValorBR(p.valor), 0);

      // Calculate valor for sync
      let valor = 0;
      if (specialtyUpper !== "AP" && currentPricing) {
        valor =
          tipoAgendamento === "sessao"
            ? Number(currentPricing.valor_sessao ?? 0)
            : Number(currentPricing.valor_avaliacao ?? currentPricing.valor_sessao ?? 0);
      }

      const autoQuitado =
        form.status === "pago_parcial" && valor > 0 && totalPagoNow + 0.009 >= valor;
      const isParcial = form.status === "pago_parcial" && !autoQuitado;
      const combinedMeio =
        usingSplitPayments && activePagamentos.length > 0
          ? Array.from(new Set(activePagamentos.map((p) => p.forma))).join(" + ")
          : form.meio_pagamento || "Pix";

      const finalObservacoes = encodePagamentoSimples(
        form.observacoes,
        combinedMeio,
        usingSplitPayments && activePagamentos.length > 0 ? activePagamentos : undefined,
        isParcial,
        specialtyUpper !== "AP" ? tipoAgendamento : undefined,
        relatorioSessao,
      );

      const statusToSave = isParcial ? "confirmado" : autoQuitado ? "pago" : form.status;

      if (editing) {
        const hasOtherFieldsChanged =
          form.paciente_id !== (editing.paciente_id ?? "") ||
          form.profissional_id !== (editing.profissional_id ?? "") ||
          selectedSpecialty !== (editing.servicos?.nome || getEspecialidade(editing) || "") ||
          form.data_inicio !== initialStart ||
          form.data_fim !== initialEnd ||
          form.recorrencia !== (editing.recorrencia ?? "unica") ||
          form.observacoes !== initialObservacoes ||
          form.status !== (editing.status ?? "pendente") ||
          tipoAgendamento !== initialTipo ||
          form.meio_pagamento !== initialPaymentMethod ||
          JSON.stringify(pagamentosParciais) !== JSON.stringify(initialPagamentosParciais) ||
          form.sala_id !== (editing.sala_id ?? "");
        void hasOtherFieldsChanged;

        const motivoCancelamentoSynced =
          statusToSave === "cancelado" ? form.observacoes.trim() || null : null;

        const explicitPayload = {
          paciente_id: form.paciente_id,
          profissional_id: form.profissional_id,
          servico_id: matchingServico ? matchingServico.id : null,
          data_inicio: start,
          data_fim: end,
          status: statusToSave,
          recorrencia: form.recorrencia,
          observacoes: finalObservacoes,
          sala_id: form.sala_id || null,
          plano_aba: form.plano_aba,
          motivo_cancelamento: motivoCancelamentoSynced,
        };

        if (updateAllFuture) {
          const { data: futureAgs, error: fetchError } = await supabase
            .from("agendamentos")
            .select("id, data_inicio, data_fim, observacoes")
            .eq("recorrencia_grupo", editing.recorrencia_grupo)
            .gte("data_inicio", editing.data_inicio);

          if (fetchError) throw fetchError;

          const startDiff =
            new Date(form.data_inicio).getTime() - new Date(editing.data_inicio).getTime();
          const endDiff = new Date(form.data_fim).getTime() - new Date(editing.data_fim).getTime();

          const updates = (futureAgs ?? []).map(async (occ) => {
            const occStart = new Date(
              new Date(occ.data_inicio).getTime() + startDiff,
            ).toISOString();
            const occEnd = new Date(new Date(occ.data_fim).getTime() + endDiff).toISOString();
            const occObservacoes = mergeRelatorioSessao(
              finalObservacoes,
              parseRelatorioSessao(occ.observacoes),
            );
            const { error } = await supabase
              .from("agendamentos")
              .update({
                paciente_id: form.paciente_id,
                profissional_id: form.profissional_id,
                servico_id: matchingServico ? matchingServico.id : null,
                data_inicio: occStart,
                data_fim: occEnd,
                status: statusToSave,
                sala_id: form.sala_id || null,
                recorrencia: form.recorrencia,
                observacoes: occObservacoes,
                plano_aba: form.plano_aba,
                motivo_cancelamento: motivoCancelamentoSynced,
              })
              .eq("id", occ.id);
            if (error) throw error;
          });

          await Promise.all(updates);
        } else {
          const { error } = await supabase
            .from("agendamentos")
            .update(explicitPayload)
            .eq("id", editing.id);
          if (error) throw error;

          if (statusToSave === "pago") {
            const { data: it } = await supabase
              .from("fatura_itens")
              .select("fatura_id")
              .eq("agendamento_id", editing.id)
              .maybeSingle();
            if (it?.fatura_id) {
              const normMeio = (combinedMeio || "")
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .toLowerCase();
              const mappedMetodo =
                normMeio.includes("especie") && !normMeio.includes("pix")
                  ? "dinheiro"
                  : normMeio.includes("dinheiro") && !normMeio.includes("pix")
                    ? "dinheiro"
                    : normMeio.includes("debito")
                      ? "cartao_debito"
                      : normMeio.includes("credito")
                        ? "cartao_credito"
                        : normMeio.includes("boleto")
                          ? "boleto"
                          : normMeio.includes("transferencia")
                            ? "transferencia"
                            : "pix";
              await supabase
                .from("faturas")
                .update({
                  status: "paga",
                  pago_em: new Date().toISOString(),
                  metodo: mappedMetodo as any,
                })
                .eq("id", it.fatura_id);
            }
          }
        }
      } else {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const user = session?.user;

        if (form.recorrencia !== "unica") {
          const occurrences: any[] = [];
          const numOccurrences = 12;
          const groupId = crypto.randomUUID();

          for (let i = 0; i < numOccurrences; i++) {
            let occStart: Date;
            let occEnd: Date;
            if (form.recorrencia === "semanal") {
              occStart = addWeeks(new Date(form.data_inicio), i);
              occEnd = addWeeks(new Date(form.data_fim), i);
            } else if (form.recorrencia === "quinzenal") {
              occStart = addWeeks(new Date(form.data_inicio), i * 2);
              occEnd = addWeeks(new Date(form.data_fim), i * 2);
            } else if (form.recorrencia === "mensal") {
              const baseStart = new Date(form.data_inicio);
              const baseEnd = new Date(form.data_fim);
              occStart = new Date(
                baseStart.getFullYear(),
                baseStart.getMonth() + i,
                baseStart.getDate(),
                baseStart.getHours(),
                baseStart.getMinutes(),
              );
              occEnd = new Date(
                baseEnd.getFullYear(),
                baseEnd.getMonth() + i,
                baseEnd.getDate(),
                baseEnd.getHours(),
                baseEnd.getMinutes(),
              );
            } else {
              occStart = new Date(form.data_inicio);
              occEnd = new Date(form.data_fim);
            }

            const payload: any = {
              ...form,
              status: statusToSave,
              sala_id: form.sala_id || null,
              servico_id: matchingServico ? matchingServico.id : null,
              data_inicio: occStart.toISOString(),
              data_fim: occEnd.toISOString(),
              observacoes: finalObservacoes,
              recorrencia_grupo: groupId,
              created_by: user?.id || null,
              plano_aba: form.plano_aba,
            };
            delete (payload as any).meio_pagamento;
            occurrences.push(payload);
          }
          const { error } = await supabase
            .from("agendamentos")
            .insert(occurrences);
          if (error) throw error;
        } else {
          const payload: any = {
            ...form,
            status: statusToSave,
            sala_id: form.sala_id || null,
            servico_id: matchingServico ? matchingServico.id : null,
            data_inicio: start,
            data_fim: end,
            observacoes: finalObservacoes,
            created_by: user?.id || null,
          };
          delete (payload as any).meio_pagamento;
          const { error } = await supabase
            .from("agendamentos")
            .insert(payload);
          if (error) throw error;
        }
      }
    },
    onSuccess: () => {
      toast.success(editing ? "Agendamento atualizado" : "Agendamento criado");
      onSaved();
    },
    onError: (e: any) => e.message !== "Cancelado pelo usuário" && toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (deleteAllFuture: boolean) => {
      if (deleteAllFuture && editing?.recorrencia_grupo) {
        const { data: futureAgs } = await supabase
          .from("agendamentos")
          .select("id, data_inicio, observacoes, servicos(nome)")
          .eq("recorrencia_grupo", editing.recorrencia_grupo)
          .gte("data_inicio", editing.data_inicio);

        const { error } = await supabase
          .from("agendamentos")
          .delete()
          .eq("recorrencia_grupo", editing.recorrencia_grupo)
          .gte("data_inicio", editing.data_inicio);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("agendamentos").delete().eq("id", editing.id);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Agendamento excluído com sucesso");
      onSaved();
    },
    onError: (e: any) => toast.error(e.message),
  });

  const triggerCancelModal = () => {
    if (!editing) {
      toast.error("Para registrar um cancelamento, primeiro salve o agendamento.");
      return;
    }
    onCancel({
      ...editing,
      observacoes: mergeRelatorioSessao(editing.observacoes, relatorioSessao),
      _draftMotivo: form.observacoes !== initialObservacoes ? form.observacoes : undefined,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.paciente_id || !form.profissional_id) {
      toast.error("Selecione paciente e profissional");
      return;
    }

    const hasOtherFieldsChanged =
      form.paciente_id !== (editing?.paciente_id ?? "") ||
      form.profissional_id !== (editing?.profissional_id ?? "") ||
      selectedSpecialty !== (editing?.servicos?.nome || getEspecialidade(editing) || "") ||
      form.data_inicio !== initialStart ||
      form.data_fim !== initialEnd ||
      form.recorrencia !== (editing?.recorrencia ?? "unica") ||
      form.observacoes !== initialObservacoes ||
      form.status !== (editing?.status ?? "pendente") ||
      tipoAgendamento !== initialTipo ||
      form.meio_pagamento !== initialPaymentMethod ||
      form.sala_id !== (editing?.sala_id ?? "");

    if (
      editing?.recorrencia_grupo &&
      hasOtherFieldsChanged &&
      form.status !== "pago" &&
      form.status !== "pago_parcial" &&
      form.status !== "realizado" &&
      form.status !== "cancelado" &&
      form.status !== "confirmado" &&
      form.status !== "falta"
    ) {
      setRecorrenciaConfirmOpen(true);
    } else {
      save.mutate(false);
    }
  };

  return (
    <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>
          {recorrenciaConfirmOpen
            ? "Editar agendamento recorrente"
            : editing
              ? "Editar agendamento"
              : "Novo agendamento"}
        </DialogTitle>
      </DialogHeader>
      <form onSubmit={handleSubmit} className="space-y-3">
        {recorrenciaConfirmOpen ? (
          <div className="space-y-4 py-2 animate-in fade-in duration-200">
            <p className="text-sm text-muted-foreground">
              Este agendamento faz parte de uma série recorrente. Deseja aplicar estas alterações
              também para todas as datas futuras da série?
            </p>
            <div className="flex justify-end gap-2 pt-4 border-t mt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRecorrenciaConfirmOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={save.isPending}
                onClick={() => {
                  save.mutate(false);
                }}
              >
                Não
              </Button>
              <Button
                type="button"
                disabled={save.isPending}
                onClick={() => {
                  save.mutate(true);
                }}
              >
                Ok
              </Button>
            </div>
          </div>
        ) : (
          <>
            {editing && (
              <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-3 animate-in fade-in duration-200">
                <div className="font-semibold text-muted-foreground uppercase tracking-wider text-[10px]">
                  Dados Agendados & Histórico
                </div>

                <div className="max-h-36 overflow-y-auto pr-1 space-y-3 divider-y">
                  {/* Resumo do Agendamento Atual */}
                  <div className="space-y-1.5 pb-2 border-b border-border/60">
                    <div className="font-medium text-primary text-[10px] uppercase">
                      Agendamento Atual
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                      <div>
                        <span className="text-muted-foreground font-medium">Paciente:</span>{" "}
                        <span className="text-foreground font-semibold">
                          {selectedPaciente ? selectedPaciente.nome : "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground font-medium">Profissional:</span>{" "}
                        <span className="text-foreground font-semibold">
                          {Array.isArray(profissionais) ? (profissionais.find((p: any) => p.id === form.profissional_id)?.nome || "—") : "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground font-medium">Especialidade:</span>{" "}
                        <span className="text-foreground font-semibold">
                          {selectedSpecialty || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground font-medium">Data/Hora:</span>{" "}
                        <span className="text-foreground font-semibold">
                          {safeFormatDate(form.data_inicio, "dd/MM/yyyy HH:mm", { locale: ptBR })}
                        </span>
                      </div>
                      <div className="flex items-center flex-wrap gap-1">
                        <span className="text-muted-foreground font-medium">Status:</span>{" "}
                        <Badge variant="secondary" className="h-4 px-1 text-[9px] font-semibold">
                          {STATUS_LABEL[form.status] || form.status || ""}
                        </Badge>
                        {whatsappUrl && (
                            <a
                              href={whatsappUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 ml-1 text-[10px] text-green-600 hover:text-green-700 hover:underline font-semibold"
                              title="Contatar via WhatsApp"
                            >
                              <MessageCircle className="h-3.5 w-3.5 fill-green-600/10" /> WhatsApp
                            </a>
                          )}
                      </div>
                      <div>
                        <span className="text-muted-foreground font-medium">Modalidade:</span>{" "}
                        <Badge
                          variant="outline"
                          className={cn(
                            "h-4 px-1.5 text-[9px] font-semibold",
                            isMensal
                              ? "border-purple-200 text-purple-700 bg-purple-50"
                              : "border-sky-200 text-sky-700 bg-sky-50"
                          )}
                        >
                          {isMensal ? "Mensal" : "Por Sessão"}
                        </Badge>
                      </div>
                      <div>
                        <span className="text-muted-foreground font-medium">Recorrência:</span>{" "}
                        <span className="text-foreground font-semibold capitalize">
                          {form.recorrencia || "única"}
                        </span>
                      </div>
                      {(isMensal || showMeioPagamento) && (
                        <div>
                          <span className="text-muted-foreground font-medium">
                            Meio de Pagamento:
                          </span>{" "}
                          <span className="text-foreground font-semibold">
                            {showMeioPagamento ? (form.meio_pagamento || "Pix") : (isMensal ? "Mensal" : form.meio_pagamento || "Pix")}
                          </span>
                        </div>
                      )}
                      <div>
                        <span className="text-muted-foreground font-medium">Sala:</span>{" "}
                        <span className="text-foreground font-semibold">
                          {Array.isArray(salas) ? (salas.find((s: any) => s.id === form.sala_id)?.nome || "Sem Sala") : "Sem Sala"}
                        </span>
                      </div>
                      {(() => {
                        const fim = editing?.data_fim ? new Date(editing.data_fim) : (editing?.data_inicio ? new Date(editing.data_inicio) : null);
                        const passou = fim && new Date() > fim;
                        const isQuitado =
                          String(form.status || "").trim().toLowerCase() === "pago" ||
                          Boolean(isFaturaPagaNaDiretoria);
                        const pendente = !isQuitado && form.status !== "cancelado" && form.status !== "ferias";
                        if (!isMensal && passou && pendente) {
                          const isParcial = form.status === "pago_parcial" || pagamentosParciais.length > 0;
                          return (
                            <div className="col-span-2 p-2 rounded-md bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-semibold flex items-center gap-2">
                              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                              <span>
                                {isParcial
                                  ? `Sessão finalizada com pagamento parcial pendente. Favor cobrar o restante com o responsável.`
                                  : "Sessão finalizada sem registro de pagamento. Favor conferir com o responsável e alterar o status para Pago."}
                              </span>
                            </div>
                          );
                        }
                        return null;
                      })()}
                    </div>
                    {form.status === "pago_parcial" && pagamentosParciais.length > 0 && (
                      <div className="mt-1 text-xs">
                        <span className="text-muted-foreground font-medium">Pagamento Parcial Registrado:</span>{" "}
                        <span className="text-foreground font-semibold font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                          {pagamentosParciais
                            .map((p) => {
                              const valStr = p.valor ? `R$ ${p.valor}` : "";
                              const dataStr = p.data ? p.data.split("-").slice(1).reverse().join("/") : "";
                              const extra = [valStr, dataStr].filter(Boolean).join(" - ");
                              return extra ? `${p.forma} (${extra})` : p.forma;
                            })
                            .join(" | ")}
                        </span>
                      </div>
                    )}
                    {form.observacoes && (
                      <div className="mt-1">
                        <span className="text-muted-foreground font-medium">Observações:</span>{" "}
                        <span className="text-foreground whitespace-pre-wrap">
                          {form.observacoes}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Todos os Agendamentos do Paciente */}
                  <div className="space-y-1.5 pt-1">
                    <div className="font-medium text-primary text-[10px] uppercase flex items-center justify-between">
                      <span>Todos os Agendamentos do Paciente ({Array.isArray(patientAgs) ? patientAgs.length : 0})</span>
                    </div>
                    {Array.isArray(sortedPatientAgs) && sortedPatientAgs.length === 0 ? (
                      <p className="text-muted-foreground italic">
                        Nenhum outro agendamento encontrado.
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {sortedPatientAgs.map((a: any) => (
                          <div
                            key={a.id}
                            className={cn(
                              "p-1.5 rounded border flex items-center justify-between text-[11px] transition",
                              a.id === editing?.id
                                ? "bg-primary/5 border-primary/30"
                                : "bg-card border-border/40",
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <div
                                className="h-2 w-2 rounded-full shrink-0"
                                style={{
                                  backgroundColor: a.profissionais?.cor || "var(--primary)",
                                }}
                              />
                              <div>
                                <span className="font-medium text-foreground">
                                  {safeFormatDate(a.data_inicio, "dd/MM/yyyy HH:mm", {
                                    locale: ptBR,
                                  })}
                                </span>
                                <span className="text-muted-foreground mx-1">•</span>
                                <span className="text-muted-foreground">
                                  {a.profissionais?.nome} ({a.servicos?.nome || "Sessão"}){a.salas?.nome ? ` • ${a.salas.nome}` : ""}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              {a.plano_aba && (
                                <Badge
                                  variant="outline"
                                  className="h-4 px-1 text-[8px] uppercase font-bold border-purple-400/50 bg-purple-50/60 text-purple-700 dark:bg-purple-950/30 dark:text-purple-300"
                                  title="Esta sessão possui Plano ABA salvo"
                                >
                                  Plano ABA
                                </Badge>
                              )}
                              <Badge
                                variant="outline"
                                className={cn(
                                  "h-4 px-1 text-[8px] uppercase font-bold shrink-0",
                                  a.status === "confirmado" &&
                                    "border-green-500/30 text-green-600 bg-green-50/50",
                                  a.status === "pago" &&
                                    "border-emerald-500/30 text-emerald-600 bg-emerald-50/50",
                                  a.status === "cancelado" &&
                                    "border-red-500/30 text-red-600 bg-red-50/50",
                                  a.status === "realizado" &&
                                    "border-blue-500/30 text-blue-600 bg-blue-50/50",
                                  a.status === "falta" &&
                                    "border-orange-500/30 text-orange-600 bg-orange-50/50",
                                  a.status === "pendente" &&
                                    "border-yellow-500/30 text-yellow-600 bg-yellow-50/50",
                                )}
                              >
                                {STATUS_LABEL[a.status] || a.status || ""}
                              </Badge>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Profissional *</Label>
                <Select value={form.profissional_id} onValueChange={handleProfissionalChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o profissional…" />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.isArray(profissionais) ? (
                      profissionais
                        .filter((p: any) => {
                          if (p.id === form.profissional_id) return true;
                          if (p.ativo) return true;
                          const config = p.valores_config as any;
                          if (config?.ativo_ate) {
                            const targetMonth = form.data_inicio ? form.data_inicio.substring(0, 7) : format(new Date(), "yyyy-MM");
                            return targetMonth <= config.ativo_ate;
                          }
                          return false;
                        })
                        .map((p: any) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.nome}
                          </SelectItem>
                        ))
                    ) : null}
                  </SelectContent>
                </Select>
              </div>

              {(form.profissional_id || editing) && (
                <div className="space-y-1.5 animate-in fade-in duration-200">
                  <Label>Especialidade *</Label>
                  <Select value={selectedSpecialty} onValueChange={handleSpecialtyChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione a especialidade…" />
                    </SelectTrigger>
                    <SelectContent>
                      {professionalSpecialties.map((s: string) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            {((form.profissional_id && selectedSpecialty) || editing) && (
              <div className="grid grid-cols-2 gap-4 animate-in fade-in duration-200">
                {/* Paciente Column */}
                <div className="space-y-1.5">
                  <Label>Paciente *</Label>
                  <div className="flex gap-2">
                    <Popover open={pacienteOpen} onOpenChange={setPacienteOpen}>
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          role="combobox"
                          aria-expanded={pacienteOpen}
                          className="flex-1 min-w-0 justify-between font-normal text-left px-3 animate-in fade-in duration-200"
                        >
                          <span className="truncate mr-2 flex-1">
                            {selectedPaciente ? selectedPaciente.nome : "Selecione o paciente..."}
                          </span>
                          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        className="w-[var(--radix-popover-trigger-width)] min-w-[400px] p-0"
                        align="start"
                        onCloseAutoFocus={(e) => e.preventDefault()}
                      >
                        <Command>
                          <CommandInput placeholder="Pesquisar paciente..." className="h-9" />
                          <CommandList className="max-h-[450px]">
                            <CommandEmpty className="p-4 text-center text-sm">
                              <p className="text-muted-foreground mb-2">
                                Nenhum paciente cadastrado nesta especialidade.
                              </p>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="w-full gap-1.5"
                                onClick={() => {
                                  setPacienteOpen(false);
                                  triggerNewPatient(
                                    selectedSpecialty,
                                    form.profissional_id,
                                    (newPac) => {
                                      if (newPac?.id) {
                                        handlePacienteChange(newPac.id);
                                      }
                                    },
                                  );
                                }}
                              >
                                <Plus className="h-4 w-4" /> Cadastrar Novo Paciente
                              </Button>
                            </CommandEmpty>
                            <CommandGroup>
                              {displayedPacientes.map((p: any) => (
                                <CommandItem
                                  key={p.id}
                                  value={`${normalizeString(p.nome)}-${p.id}`}
                                  onSelect={() => {
                                    handlePacienteChange(p.id);
                                    setPacienteOpen(false);
                                  }}
                                  className="flex items-center justify-between cursor-pointer"
                                >
                                  <div className="flex items-center flex-1 min-w-0">
                                    <Check
                                      className={cn(
                                        "mr-2 h-4 w-4 shrink-0",
                                        form.paciente_id === p.id ? "opacity-100" : "opacity-0",
                                      )}
                                    />
                                    <span className="truncate font-medium">{p.nome}</span>
                                  </div>
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] ml-2 shrink-0 font-medium bg-muted/50"
                                  >
                                    {p.valor_mensal && p.valor_mensal > 0 ? "Mensal" : "Por Sessão"}
                                  </Badge>
                                </CommandItem>
                              ))}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>

                    {selectedPaciente && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="shrink-0"
                        onClick={() =>
                          triggerEditPatient(selectedPaciente, () => {
                            qc.invalidateQueries({
                              queryKey: ["responsaveis-paciente-dialog", selectedPaciente.id],
                            });
                          })
                        }
                        title="Editar dados do paciente"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    )}
                  </div>

                  {selectedPaciente && (
                    <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 mt-1.5 bg-muted/30 px-2.5 py-1.5 rounded border border-dashed border-border/80">
                      <span className="font-medium">Cobrança:</span>
                      <span
                        className={cn(
                          "font-semibold rounded-full px-2 py-0.5 text-[9px] uppercase",
                          selectedPaciente.valor_mensal && selectedPaciente.valor_mensal > 0
                            ? "bg-blue-50 text-blue-700 border border-blue-200"
                            : "bg-green-50 text-green-700 border border-green-200",
                        )}
                      >
                        {selectedPaciente.valor_mensal && selectedPaciente.valor_mensal > 0
                          ? "Plano Mensal"
                          : "Pagamento por Sessão"}
                      </span>
                    </div>
                  )}
                </div>

                {/* Tipo de Agendamento Column */}
                <div className="space-y-1.5 flex flex-col justify-start">
                  {(form.paciente_id && !isApoio(selectedSpecialty)) ||
                  (editing && !isApoio(selectedSpecialty)) ? (
                    <div className="space-y-1.5 animate-in fade-in duration-200">
                      <Label>Tipo de Agendamento *</Label>
                      <Select
                        value={tipoAgendamento}
                        onValueChange={(v: any) => setTipoAgendamento(v)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sessao">Sessão Padrão</SelectItem>
                          <SelectItem value="anamnese">Anamnese</SelectItem>
                        </SelectContent>
                      </Select>
                      {tipoAgendamento === "anamnese" && triggerAnamnese && (
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full mt-2 gap-1.5 border-primary/40 hover:bg-primary/5 text-primary text-xs font-semibold h-8"
                          onClick={() => {
                            if (!form.paciente_id) {
                              toast.error("Por favor, selecione um paciente antes de preencher a anamnese");
                              return;
                            }
                            triggerAnamnese(form.paciente_id, editing?.id, form.profissional_id);
                          }}
                        >
                          <FileText className="h-3.5 w-3.5" />
                          {editing ? "Preencher Anamnese" : "Ver Rascunho Anamnese"}
                        </Button>
                      )}
                      {(specialtyUpper.includes("ABA") ||
                        specialtyUpper === "AT" ||
                        !!form.plano_aba ||
                        (selectedPaciente?.cids_secundarios &&
                          Array.isArray(selectedPaciente.cids_secundarios) &&
                          selectedPaciente.cids_secundarios.some((s: string) =>
                            String(s).toLowerCase().includes("aba"),
                          ))) && (
                        <Button
                          type="button"
                          variant="outline"
                          className={cn(
                            "w-full mt-2 gap-1.5 text-xs font-semibold h-8 transition-colors",
                            form.plano_aba
                              ? "border-emerald-500/50 bg-emerald-50/50 text-emerald-700 hover:bg-emerald-100/60 dark:bg-emerald-950/20 dark:text-emerald-300"
                              : "border-purple-400 hover:bg-purple-50 text-purple-700 dark:text-purple-300 dark:hover:bg-purple-950/30"
                          )}
                          onClick={() => {
                            if (!form.paciente_id) {
                              toast.error("Por favor, selecione um paciente antes de abrir o Plano ABA");
                              return;
                            }
                            setPlanoAbaOpen(true);
                          }}
                        >
                          <Activity className={cn("h-3.5 w-3.5", form.plano_aba ? "text-emerald-600" : "text-purple-600")} />
                          {form.plano_aba ? (
                            <span className="flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              Plano ABA Vinculado ({form.plano_aba?.programas?.length || 0} progs) — Editar
                            </span>
                          ) : (
                            "Preencher / Vincular Plano ABA"
                          )}
                        </Button>
                      )}
                    </div>
                  ) : null}
                </div>

                {/* Apoio Frequency and Discount fields (only for Apoio) */}
                {form.paciente_id && isApoio(selectedSpecialty) && (
                  <div className="col-span-2 grid grid-cols-2 gap-4 border-t pt-3 mt-1 animate-in fade-in duration-200">
                    <div className="space-y-1.5">
                      <Label>Frequência do Aluno (Apoio) *</Label>
                      <Select
                        value={apoioFrequencia}
                        onValueChange={(v: any) => {
                          setApoioFrequencia(v);
                          const defaults: Record<string, string> = {
                            "1x": "120.00",
                            "2x": "240.00",
                            "2x_252": "252.00",
                            "2x_280": "280.00",
                            "3x": "360.00",
                            "3x_250": "250.00",
                            "3x_400": "400.00",
                            "3x_510": "510.00",
                            semana_toda: "450.00",
                            semana_toda_500: "500.00",
                            semana_toda_600: "600.00",
                            avulso: "50.00",
                          };
                          if (defaults[v]) {
                            setApoioValorPersonalizado(defaults[v]);
                          }
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="1x">1x por semana (R$ 120,00/mês)</SelectItem>
                          <SelectItem value="2x">2x por semana (R$ 240,00/mês)</SelectItem>
                          <SelectItem value="2x_252">2x por semana (R$ 252,00/mês)</SelectItem>
                          <SelectItem value="2x_280">2x por semana (R$ 280,00/mês)</SelectItem>
                          <SelectItem value="3x">3x por semana (R$ 360,00/mês)</SelectItem>
                          <SelectItem value="3x_250">3x por semana (R$ 250,00/mês)</SelectItem>
                          <SelectItem value="3x_400">3x por semana (R$ 400,00/mês)</SelectItem>
                          <SelectItem value="3x_510">3x por semana (R$ 510,00/mês)</SelectItem>
                          <SelectItem value="semana_toda">Semana Toda (R$ 450,00/mês)</SelectItem>
                          <SelectItem value="semana_toda_500">Semana Toda (R$ 500,00/mês)</SelectItem>
                          <SelectItem value="semana_toda_600">Semana Toda (R$ 600,00/mês)</SelectItem>
                          <SelectItem value="avulso">Sessão Avulsa (R$ 50,00/sessão)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Valor da Mensalidade / Sessão (R$)</Label>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder={apoioFrequencia === 'avulso' ? "Ex: 50.00 (por sessão)" : "Ex: 240.00 (mensal)"}
                        value={apoioValorPersonalizado}
                        onChange={(e) => setApoioValorPersonalizado(e.target.value)}
                      />
                    </div>
                    <div className="col-span-2 text-[11px] text-muted-foreground bg-primary/5 p-2 rounded border border-primary/10">
                      ℹ️ O Apoio Pedagógico é faturado como <strong>mensalidade fixa única por mês</strong> (não multiplica por sessão individual).
                    </div>
                  </div>
                )}
              </div>
            )}

            {((form.profissional_id && form.paciente_id && selectedSpecialty) || editing) && (
              <div className="space-y-3 animate-in fade-in duration-200">
                {currentPricing && (
                  <div className="rounded-lg border bg-accent/20 p-3 text-xs space-y-1.5 shadow-inner">
                    <div className="font-semibold text-muted-foreground flex justify-between">
                      <span>Valor do Agendamento</span>
                      <span className="text-[10px] uppercase tracking-wider text-primary font-bold">
                        {currentPricing.type}
                      </span>
                    </div>
                    <div className="mt-1">
                      {isApoio(selectedSpecialty) ? (
                        <div>
                          <span className="text-muted-foreground">Frequência/Cobrança (Apoio): </span>
                          <span className="font-semibold text-foreground text-xs block mt-0.5">
                            {apoioFrequencia === "avulso" && (!apoioValorPersonalizado || Number(apoioValorPersonalizado) <= 60)
                              ? `Sessão Avulsa - R$ ${Number(apoioValorPersonalizado || 50).toFixed(2)} por sessão`
                              : `Mensalidade Fixa - R$ ${Number(apoioValorPersonalizado || 240).toFixed(2)} / mês`
                            }
                          </span>
                        </div>
                      ) : (
                        <div>
                          <span className="text-muted-foreground">
                            {tipoAgendamento === "sessao" ? "Sessão Padrão: " : "Anamnese: "}
                          </span>
                          <span className="font-bold text-foreground text-sm font-mono">
                            {tipoAgendamento === "sessao"
                              ? currentPricing.valor_sessao !== null &&
                                currentPricing.valor_sessao !== undefined
                                ? `R$ ${Number(currentPricing.valor_sessao).toFixed(2)}`
                                : "—"
                              : currentPricing.valor_avaliacao !== null &&
                                  currentPricing.valor_avaliacao !== undefined
                                ? `R$ ${Number(currentPricing.valor_avaliacao).toFixed(2)}`
                                : "—"}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label>Data *</Label>
                  <div className="grid grid-cols-2 gap-3">
                    <Input
                      type="date"
                      required
                      value={formDate || ""}
                      onChange={(e) => handleDateChange(e.target.value)}
                    />
                    <Input
                      type="time"
                      required
                      value={formTime || ""}
                      onChange={(e) => handleTimeChange(e.target.value)}
                    />
                  </div>
                </div>

                {/* Seleção de Sala */}
                <div className="space-y-1.5 animate-in fade-in duration-200">
                  <div className="flex items-center justify-between">
                    <Label>Sala</Label>
                    {(() => {
                      const prof = Array.isArray(profissionais)
                        ? profissionais.find((p: any) => p.id === form.profissional_id)
                        : undefined;
                      const defaultRoomName = prof ? getDefaultRoomNameForProfessional(prof.nome) : null;
                      return defaultRoomName ? (
                        <span className="text-[11px] text-muted-foreground">
                          Padrão: <span className="font-semibold text-foreground">{defaultRoomName}</span>
                        </span>
                      ) : null;
                    })()}
                  </div>
                  <Select
                    value={form.sala_id || "sem_sala"}
                    onValueChange={(v) => setForm({ ...form, sala_id: v === "sem_sala" ? "" : v })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione uma sala..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sem_sala">Sem Sala</SelectItem>
                      {salas.map((s: any) => {
                        const isDefault = isDefaultRoomForProfessional(
                          form.profissional_id,
                          s.id,
                          profissionais,
                          salas,
                        );
                        return (
                          <SelectItem key={s.id} value={s.id}>
                            <div className="flex items-center justify-between gap-2 w-full">
                              <span>{s.nome}</span>
                              {isDefault && (
                                <Badge
                                  variant="secondary"
                                  className="text-[9px] px-1.5 py-0 h-4 bg-primary/10 text-primary border border-primary/20 font-medium"
                                >
                                  Padrão
                                </Badge>
                              )}
                            </div>
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-3">
                  {/* Linha Status e WhatsApp */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Status</Label>
                    <div className="flex items-center gap-2">
                      <Select
                        value={form.status}
                        onValueChange={(v) => {
                          if (v === "cancelado" && form.status !== "cancelado") {
                            triggerCancelModal();
                            return;
                          }
                          if (v === "pago" && form.status === "pago_parcial" && pagamentosParciais.length > 1) {
                            setShowSplitInPago(true);
                          }
                          if (v === "ferias") {
                            const fallbackDate = (form.data_inicio || "").split("T")[0] || defaultDateStr;
                            setFeriasFieldsOpen(true);
                            setFeriasStart((prev) => prev || fallbackDate);
                            setFeriasEnd((prev) => prev || fallbackDate);
                          } else {
                            setFeriasFieldsOpen(false);
                          }
                          setForm((prev) => ({ ...prev, status: v as any }));
                        }}
                      >
                        <SelectTrigger className="h-9 flex-1 sm:max-w-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(STATUS_LABEL).map(([v, l]) => (
                            <SelectItem key={v} value={v}>
                              {l}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 gap-1.5 text-green-600 hover:text-green-700 hover:bg-green-50 border-green-200/60 dark:border-green-900/30 text-xs shrink-0"
                        disabled={!whatsappUrl}
                        onClick={() => whatsappUrl && window.open(whatsappUrl, "_blank")}
                      >
                        <MessageCircle className="h-4 w-4 fill-green-600/10" />
                        {whatsappUrl ? "WhatsApp Paciente" : "Sem WhatsApp"}
                      </Button>
                    </div>
                  </div>

                  {form.status === "ferias" && feriasFieldsOpen && (
                    <div className="rounded-lg border border-sky-200 dark:border-sky-800/30 bg-sky-50/40 dark:bg-sky-950/10 p-3 text-xs space-y-3 animate-in slide-in-from-top-2 duration-200">
                      <div className="font-semibold text-sky-700 dark:text-sky-400 uppercase tracking-wider text-[10px] flex justify-between items-center">
                        <span>Lançar Período de Férias (Paciente)</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-5 px-1.5 text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
                          onClick={() => setFeriasFieldsOpen(false)}
                        >
                          Fechar
                        </Button>
                      </div>
                      <p className="text-[11px] text-muted-foreground leading-normal">
                        Todos os agendamentos do paciente <strong>{selectedPaciente?.nome}</strong> no período abaixo serão marcados como <strong>FÉRIAS</strong>.
                      </p>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <Label className="text-[10px] uppercase font-bold text-muted-foreground">Início das Férias</Label>
                          <Input
                            type="date"
                            value={feriasStart}
                            onChange={(e) => setFeriasStart(e.target.value)}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-[10px] uppercase font-bold text-muted-foreground">Fim das Férias</Label>
                          <Input
                            type="date"
                            value={feriasEnd}
                            onChange={(e) => setFeriasEnd(e.target.value)}
                            className="h-8 text-xs"
                          />
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="w-full h-8 bg-sky-600 hover:bg-sky-700 text-white font-semibold cursor-pointer"
                        onClick={() => handleApplyPatientFerias()}
                        disabled={applyPatientFeriasMutation.isPending}
                      >
                        {applyPatientFeriasMutation.isPending ? "Marcando Férias..." : "Confirmar Férias do Paciente"}
                      </Button>
                    </div>
                  )}

                  {/* Campo de Forma de Pagamento quando status for Pago (pagamento único) ou Falta paga */}
                  {((form.status === "pago" && !showSplitInPago) || (form.status === "falta" && pacientePagouFalta === "sim")) && (
                    <div className="space-y-1.5 animate-in fade-in duration-200">
                      <Label className="text-xs font-medium">Forma de Pagamento</Label>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Select
                          value={form.meio_pagamento}
                          onValueChange={(v) => setForm({ ...form, meio_pagamento: v })}
                        >
                          <SelectTrigger className="h-9 text-xs w-[220px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Pix">Pix</SelectItem>
                            <SelectItem value="Espécie">Espécie</SelectItem>
                            <SelectItem value="Pix + Espécie">Pix + Espécie</SelectItem>
                            <SelectItem value="Débito">Débito</SelectItem>
                            <SelectItem value="Crédito">Crédito</SelectItem>
                            <SelectItem value="Boleto">Boleto</SelectItem>
                            <SelectItem value="Transferência">Transferência</SelectItem>
                          </SelectContent>
                        </Select>

                        {form.status === "pago" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 text-xs gap-1.5 text-primary cursor-pointer"
                            onClick={() => {
                              const defaultDate = form.data_inicio
                                ? form.data_inicio.slice(0, 10)
                                : new Date().toISOString().slice(0, 10);
                              if (pagamentosParciais.length < 2) {
                                const half =
                                  valorEsperado > 0
                                    ? (valorEsperado / 2).toFixed(2).replace(".", ",")
                                    : "";
                                setPagamentosParciais([
                                  {
                                    data: defaultDate,
                                    forma: form.meio_pagamento === "Espécie" ? "Espécie" : "Pix",
                                    valor: half,
                                  },
                                  {
                                    data: defaultDate,
                                    forma: form.meio_pagamento === "Espécie" ? "Pix" : "Espécie",
                                    valor: half,
                                  },
                                ]);
                              }
                              setShowSplitInPago(true);
                            }}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Dividir pagamento
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Recorrência quando status for Pendente */}
                  {form.status === "pendente" && (
                    <div className="space-y-1.5 animate-in fade-in duration-200 max-w-[220px]">
                      <Label className="text-xs font-medium">Recorrência</Label>
                      <Select
                        value={form.recorrencia}
                        onValueChange={(v) => setForm({ ...form, recorrencia: v as any })}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="unica">Única</SelectItem>
                          <SelectItem value="semanal">Semanal</SelectItem>
                          <SelectItem value="quinzenal">Quinzenal</SelectItem>
                          <SelectItem value="mensal">Mensal</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {/* Pagamentos parcelados/divididos: Pago Parcial ou Pago com múltiplas parcelas */}
                  {(form.status === "pago_parcial" || (form.status === "pago" && showSplitInPago)) && (
                    <div className="space-y-2 pt-1 animate-in fade-in duration-200">
                      {/* Cabeçalhos das colunas */}
                      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground pb-0.5 overflow-x-auto">
                        <span className="w-[130px] shrink-0">Data Pagamento</span>
                        <span className="w-[105px] shrink-0">Valor</span>
                        <span className="w-[145px] shrink-0">Forma de pagamento</span>
                      </div>

                      {/* Linhas de pagamentos */}
                      <div className="space-y-2 overflow-x-auto pb-0.5">
                        {pagamentosParciais.map((pg, index) => (
                          <div key={index} className="flex items-center gap-2">
                            <Input
                              type="date"
                              className="h-9 w-[130px] shrink-0 text-xs px-2"
                              value={pg.data}
                              onChange={(e) => {
                                const copy = [...pagamentosParciais];
                                copy[index] = { ...copy[index], data: e.target.value };
                                setPagamentosParciais(copy);
                              }}
                            />

                            <div className="relative w-[105px] shrink-0">
                              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-semibold">
                                R$
                              </span>
                              <Input
                                type="text"
                                inputMode="decimal"
                                placeholder="0,00"
                                className="h-9 w-full pl-6 pr-2 text-xs font-mono font-medium"
                                value={pg.valor ?? ""}
                                onChange={(e) => {
                                  const copy = [...pagamentosParciais];
                                  copy[index] = { ...copy[index], valor: e.target.value };
                                  setPagamentosParciais(copy);
                                }}
                              />
                            </div>

                            <Select
                              value={pg.forma}
                              onValueChange={(v) => {
                                const copy = [...pagamentosParciais];
                                copy[index] = { ...copy[index], forma: v };
                                setPagamentosParciais(copy);
                              }}
                            >
                              <SelectTrigger className="h-9 w-[145px] shrink-0 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Pix">Pix</SelectItem>
                                <SelectItem value="Espécie">Espécie</SelectItem>
                                <SelectItem value="Débito">Débito</SelectItem>
                                <SelectItem value="Crédito">Crédito</SelectItem>
                                <SelectItem value="Boleto">Boleto</SelectItem>
                                <SelectItem value="Transferência">Transferência</SelectItem>
                              </SelectContent>
                            </Select>

                            {pagamentosParciais.length > 1 && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-9 w-9 text-muted-foreground hover:text-destructive shrink-0 cursor-pointer"
                                onClick={() => {
                                  const nextList = pagamentosParciais.filter((_, i) => i !== index);
                                  setPagamentosParciais(nextList);
                                  if (form.status === "pago" && nextList.length <= 1) {
                                    setShowSplitInPago(false);
                                  }
                                }}
                                title="Remover pagamento"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>

                      {/* Linha única: botão Novo Pagamento à esquerda e resumo Pago/Restante no espaço à direita */}
                      <div className="pt-0.5 flex items-center justify-between gap-2 flex-wrap">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs gap-1.5 text-primary cursor-pointer"
                          onClick={() => {
                            const defaultDate = form.data_inicio ? form.data_inicio.slice(0, 10) : new Date().toISOString().slice(0, 10);
                            const nextForma = pagamentosParciais.some((p) => p.forma === "Pix") ? "Espécie" : "Pix";
                            const suggestedVal =
                              saldoRestanteParcial > 0
                                ? saldoRestanteParcial.toFixed(2).replace(".", ",")
                                : "";
                            setPagamentosParciais([...pagamentosParciais, { data: defaultDate, forma: nextForma, valor: suggestedVal }]);
                          }}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Novo Pagamento
                        </Button>

                        {valorEsperado > 0 && (
                          isParcialQuitado ? (
                            <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 tabular-nums">
                              Pago: {brl(totalPagoParcial)} • Quitado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800 tabular-nums">
                              Pago: {brl(totalPagoParcial)} • Resta: {brl(saldoRestanteParcial)}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {/* Pergunta quando falta */}
                  {form.status === "falta" && (
                    <div className="space-y-1.5 animate-in fade-in duration-200 max-w-xs">
                      <Label>O paciente pagou por esta sessão?</Label>
                      <Select
                        value={pacientePagouFalta}
                        onValueChange={(v) => setPacientePagouFalta(v as "sim" | "nao")}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="nao">Não</SelectItem>
                          <SelectItem value="sim">Sim</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 animate-in fade-in duration-200">
                  <Label>Observações</Label>
                  <Textarea
                    rows={2}
                    value={form.observacoes}
                    onChange={(e) => setForm({ ...form, observacoes: e.target.value })}
                  />
                </div>

                <DialogFooter className="gap-2 pt-2 border-t mt-4 justify-between flex-wrap">
                  <div className="flex gap-2 flex-wrap">
                    {editing && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        disabled={deleteMutation.isPending}
                        onClick={() => {
                          if (
                            confirm(
                              "Tem certeza que deseja excluir permanentemente este agendamento? Esta ação não pode ser desfeita.",
                            )
                          ) {
                            const hasFuture = editing?.recorrencia_grupo;
                            let deleteAllFuture = false;
                            if (hasFuture) {
                              deleteAllFuture = confirm(
                                "Este agendamento faz parte de uma série recorrente. Deseja excluir também todos os agendamentos futuros desta série?",
                              );
                            }
                            deleteMutation.mutate(deleteAllFuture);
                          }
                        }}
                      >
                        <Trash2 className="h-4 w-4" /> Excluir
                      </Button>
                    )}
                    {editing && editing.status !== "cancelado" && (
                      <Button
                        type="button"
                        variant="outline"
                        className="gap-1.5 text-muted-foreground hover:text-destructive"
                        onClick={triggerCancelModal}
                      >
                        <X className="h-4 w-4" /> Cancelar agendamento
                      </Button>
                    )}
                    {editing && (
                      <Button
                        type="button"
                        variant="outline"
                        className={cn(
                          "gap-1.5 font-medium transition-colors",
                          hasRelatorioSessao
                            ? "border-emerald-500/50 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100/80 dark:bg-emerald-950/30 dark:text-emerald-300"
                            : "text-purple-700 hover:text-purple-800 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/30 border-purple-300",
                        )}
                        onClick={() => setSessionReportOpen(true)}
                      >
                        <FileText
                          className={cn(
                            "h-4 w-4",
                            hasRelatorioSessao ? "text-emerald-600" : "text-purple-600",
                          )}
                        />
                        <span>
                          {hasRelatorioSessao
                            ? "Relatório da Sessão (Preenchido)"
                            : "Relatório da Sessão"}
                        </span>
                        {hasRelatorioSessao && (
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-emerald-500"
                            title="Relatório clínico preenchido nesta sessão"
                          />
                        )}
                      </Button>
                    )}
                  </div>
                  <Button type="submit" disabled={save.isPending}>
                    {save.isPending ? "Salvando…" : "Salvar"}
                  </Button>
                </DialogFooter>
              </div>
            )}
          </>
        )}
        <PlanoAbaDialog
          open={planoAbaOpen}
          onOpenChange={setPlanoAbaOpen}
          pacienteId={form.paciente_id}
          pacienteNome={selectedPaciente ? selectedPaciente.nome : ""}
          profissionalNome={Array.isArray(profissionais) ? (profissionais.find((p: any) => p.id === form.profissional_id)?.nome || "") : ""}
          value={form.plano_aba}
          onChange={(val) => setForm((prev) => ({ ...prev, plano_aba: val }))}
          onConfirm={editing?.id ? async (val) => {
            const { error } = await supabase
              .from("agendamentos")
              .update({ plano_aba: val })
              .eq("id", editing.id);
            if (error) throw error;
            await Promise.all([
              qc.invalidateQueries({ queryKey: ["agendamentos"] }),
              qc.invalidateQueries({ queryKey: ["paciente-ags"] }),
            ]);
          } : undefined}
        />
        {editing && sessionReportOpen && (
          <DetalhesSessaoDialog
            open={sessionReportOpen}
            onOpenChange={setSessionReportOpen}
            session={{
              ...editing,
              status: form.status,
              relatorio_sessao: relatorioSessao,
              servicos: (Array.isArray(servicos) ? servicos.find((s: any) => s.id === form.servico_id) : null) || editing?.servicos,
              profissionais: (Array.isArray(profissionais) ? profissionais.find((p: any) => p.id === form.profissional_id) : null) || editing?.profissionais,
              pacientes: selectedPaciente || editing?.pacientes,
              paciente: selectedPaciente || editing?.pacientes,
            }}
            pacienteNome={selectedPaciente ? selectedPaciente.nome : editing?.pacientes?.nome || ""}
            paciente={selectedPaciente || editing?.pacientes}
            onSessionUpdated={(updated) => {
              if (updated) {
                setRelatorioSessao(updated.relatorio);
                setForm((prev) => ({
                  ...prev,
                  status: updated.status,
                }));
              }
              qc.invalidateQueries({ queryKey: ["ags"] });
              qc.invalidateQueries({ queryKey: ["agendamentos"] });
              qc.invalidateQueries({ queryKey: ["paciente-ags"] });
              qc.invalidateQueries({ queryKey: ["patient-ags-dialog"] });
              qc.invalidateQueries({ queryKey: ["freq-agendamentos"] });
              qc.invalidateQueries({ queryKey: ["faturas"] });
            }}
          />
        )}
      </form>
    </DialogContent>
  );
}

function buildCancelObservacoes(
  existingRawObs: string | null | undefined,
  motivoText: string,
  oldMotivo?: string | null,
): string {
  const trimmedMotivo = motivoText.trim();
  const existingClean = parsePagamentoSimples(existingRawObs).cleanObservacoes.trim();

  let nextClean = trimmedMotivo;
  if (existingClean) {
    if (existingClean.toLowerCase() === trimmedMotivo.toLowerCase()) {
      nextClean = trimmedMotivo;
    } else if (oldMotivo && existingClean.includes(oldMotivo.trim())) {
      nextClean = existingClean.replace(oldMotivo.trim(), trimmedMotivo).trim();
    } else if (!existingClean.toLowerCase().includes(trimmedMotivo.toLowerCase())) {
      nextClean = `${existingClean}\n${trimmedMotivo}`.trim();
    } else {
      nextClean = existingClean;
    }
  }

  return mergeSessionMeta(existingRawObs, nextClean);
}

function CancelDialog({ ag, onDone, onDismiss }: any) {
  const [motivo, setMotivo] = useState(
    () => (ag?._draftMotivo ?? ag?.motivo_cancelamento ?? "").trim(),
  );
  const m = useMutation({
    mutationFn: async (cancelAllFuture: boolean) => {
      const trimmedMotivo = motivo.trim();
      if (!trimmedMotivo) throw new Error("Informe o motivo");
      if (cancelAllFuture && ag.recorrencia_grupo) {
        const { data: futureAgs, error: fetchErr } = await supabase
          .from("agendamentos")
          .select("id, observacoes, motivo_cancelamento")
          .eq("recorrencia_grupo", ag.recorrencia_grupo)
          .gte("data_inicio", ag.data_inicio);
        if (fetchErr) throw fetchErr;

        const targets = futureAgs && futureAgs.length > 0 ? futureAgs : [ag];
        const updates = targets.map(async (occ: any) => {
          const updatedObs = buildCancelObservacoes(
            occ.observacoes,
            trimmedMotivo,
            occ.motivo_cancelamento,
          );
          const { error } = await supabase
            .from("agendamentos")
            .update({
              status: "cancelado",
              motivo_cancelamento: trimmedMotivo,
              observacoes: updatedObs,
            })
            .eq("id", occ.id);
          if (error) throw error;
        });
        await Promise.all(updates);
      } else {
        const updatedObs = buildCancelObservacoes(
          ag.observacoes,
          trimmedMotivo,
          ag.motivo_cancelamento,
        );
        const { error } = await supabase
          .from("agendamentos")
          .update({
            status: "cancelado",
            motivo_cancelamento: trimmedMotivo,
            observacoes: updatedObs,
          })
          .eq("id", ag.id);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Agendamento cancelado");
      onDone();
    },
    onError: (e: any) => toast.error(e.message),
  });
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Cancelar agendamento - PREENCHIMENTO OBRIGATÓRIO</DialogTitle>
      </DialogHeader>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const cancelAllFuture = ag.recorrencia_grupo
            ? confirm(
                "Este agendamento faz parte de uma série recorrente. Deseja cancelar também todos os agendamentos futuros desta série?",
              )
            : false;
          m.mutate(cancelAllFuture);
        }}
        className="space-y-3"
      >
        <p className="text-sm text-muted-foreground">
          Informe o motivo do cancelamento:
        </p>
        <Textarea
          required
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder="Motivo…"
        />
        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (onDismiss) onDismiss();
              else onDone();
            }}
          >
            Sair sem cancelar
          </Button>
          <Button
            type="submit"
            variant="destructive"
            disabled={!motivo.trim() || m.isPending}
          >
            confirmar cancelamento
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
