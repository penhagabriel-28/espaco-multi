import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PacienteFormDialog, formatBirthDateForDisplay } from "@/components/PacienteFormDialog";
import { Card, CardContent } from "@/components/ui/card";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Plus, Search, User, Pencil, Trash2, Clock, FileText } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { differenceInYears, endOfDay, format } from "date-fns";
import { cn } from "@/lib/utils";
import { getPacienteInatividadeInfo } from "@/lib/pacienteInatividade";

export const Route = createFileRoute("/_app/pacientes/")({
  component: PacientesPage,
});

function PacientesPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<"todos" | "ativo" | "lista_espera" | "inativo">("ativo");

  // Sincronização em tempo real entre todos os dispositivos
  useEffect(() => {
    const channelId = `pacientes-index-realtime-${Math.random().toString(36).substring(2, 9)}`;
    const channel = supabase
      .channel(channelId)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "pacientes",
        },
        () => {
          qc.invalidateQueries({ queryKey: ["pacientes"] });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "paciente_profissional",
        },
        () => {
          qc.invalidateQueries({ queryKey: ["paciente-profissional-all"] });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [qc]);

  const {
    data: pacientes = [],
    isLoading,
    isError,
    error: queryError,
    refetch,
  } = useQuery({
    queryKey: ["pacientes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pacientes")
        .select(
          "id, nome, data_nascimento, cid_principal, cids_secundarios, status, tipo_atendimento, convenio_nome, valor_mensal, observacoes, created_at"
        )
        .order("nome");
      if (error) {
        console.error("Erro ao carregar pacientes:", error);
        throw error;
      }
      return data ?? [];
    },
    staleTime: 10 * 1000,
    retry: 2,
  });

  const { data: pacienteProfissionais = [] } = useQuery({
    queryKey: ["paciente-profissional-all"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("paciente_profissional")
        .select("paciente_id, profissional_id, profissionais(nome, cor)");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 10 * 1000,
  });

  const activePatientIds = useMemo(
    () => (pacientes || []).filter((p: any) => p.status === "ativo").map((p: any) => p.id),
    [pacientes]
  );

  // Última sessão realizada (status "realizado" ou "pago") até hoje de cada paciente ativo
  const { data: latestAgByPaciente = {} } = useQuery<Record<string, string>>({
    queryKey: ["pacientes-latest-realizado", activePatientIds],
    enabled: activePatientIds.length > 0,
    staleTime: 60 * 1000,
    queryFn: async () => {
      const latestMap: Record<string, string> = {};
      const remaining = new Set(activePatientIds);
      const todayEndIso = endOfDay(new Date()).toISOString();
      let offset = 0;
      const pageSize = 1000;

      while (remaining.size > 0 && offset < 15000) {
        const { data, error } = await supabase
          .from("agendamentos")
          .select("paciente_id, data_inicio")
          .in("paciente_id", activePatientIds)
          .in("status", ["realizado", "pago"])
          .lte("data_inicio", todayEndIso)
          .order("data_inicio", { ascending: false })
          .range(offset, offset + pageSize - 1);

        if (error) throw error;
        const rows = data ?? [];
        for (const row of rows) {
          if (row.paciente_id && row.data_inicio && !latestMap[row.paciente_id]) {
            latestMap[row.paciente_id] = row.data_inicio;
            remaining.delete(row.paciente_id);
          }
        }
        if (rows.length < pageSize) break;
        offset += pageSize;
      }

      return latestMap;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      // 1. Delete fatura_itens for faturas belonging to these patients
      const { data: faturas } = await supabase.from("faturas").select("id").in("paciente_id", ids);
      const faturaIds = faturas?.map((f) => f.id) || [];
      if (faturaIds.length > 0) {
        await supabase.from("fatura_itens").delete().in("fatura_id", faturaIds);
      }
      // 2. Delete faturas
      await supabase.from("faturas").delete().in("paciente_id", ids);
      // 3. Delete agendamentos
      await supabase.from("agendamentos").delete().in("paciente_id", ids);
      // 4. Delete responsaveis
      await supabase.from("responsaveis").delete().in("paciente_id", ids);
      // 5. Delete patients
      const { error } = await supabase.from("pacientes").delete().in("id", ids);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Paciente(s) excluído(s) com sucesso");
      setSelectedIds([]);
      qc.invalidateQueries({ queryKey: ["pacientes"] });
    },
    onError: (e: any) => {
      toast.error("Erro ao excluir paciente(s): " + e.message);
    },
  });

  const handleDeleteSingle = (p: any) => {
    if (confirm(`Tem certeza que deseja excluir o paciente ${p.nome}?`)) {
      deleteMutation.mutate([p.id]);
    }
  };

  const handleDeleteMultiple = () => {
    if (
      confirm(`Tem certeza que deseja excluir os ${selectedIds.length} pacientes selecionados?`)
    ) {
      deleteMutation.mutate(selectedIds);
    }
  };

  const normalizeString = (str: string) =>
    str ? str.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : "";

  const totalAtivos = useMemo(
    () => (pacientes || []).filter((p: any) => p.status === "ativo").length,
    [pacientes]
  );
  const totalEspera = useMemo(
    () => (pacientes || []).filter((p: any) => p.status === "lista_espera" || p.status === "espera").length,
    [pacientes]
  );
  const totalInativos = useMemo(
    () => (pacientes || []).filter((p: any) => p.status === "inativo").length,
    [pacientes]
  );

  const filtered = useMemo(() => {
    if (!pacientes || !Array.isArray(pacientes)) return [];
    let list = pacientes;
    if (statusFilter === "ativo") {
      list = list.filter((p: any) => p.status === "ativo");
    } else if (statusFilter === "lista_espera") {
      list = list.filter((p: any) => p.status === "lista_espera" || p.status === "espera");
    } else if (statusFilter === "inativo") {
      list = list.filter((p: any) => p.status === "inativo");
    }

    const term = normalizeString(q.trim());
    if (!term) return list;
    return list.filter((p: any) => normalizeString(p.nome).includes(term));
  }, [pacientes, q, statusFilter]);

  const profissionaisByPacienteMap = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const item of pacienteProfissionais || []) {
      const list = map.get(item.paciente_id) || [];
      list.push(item);
      map.set(item.paciente_id, list);
    }
    return map;
  }, [pacienteProfissionais]);

  return (
    <div className="space-y-4">
      {/* Top action row */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar paciente…"
            className="pl-9"
          />
        </div>

        {filtered.length > 0 && (
          <div className="flex items-center gap-2">
            <Checkbox
              id="select-all"
              checked={selectedIds.length === filtered.length && filtered.length > 0}
              onCheckedChange={(checked) => {
                if (checked) {
                  setSelectedIds(filtered.map((p) => p.id));
                } else {
                  setSelectedIds([]);
                }
              }}
            />
            <Label
              htmlFor="select-all"
              className="text-xs cursor-pointer text-muted-foreground select-none"
            >
              Selecionar tudo
            </Label>
          </div>
        )}

        {selectedIds.length > 0 && (
          <Button
            variant="destructive"
            size="sm"
            className="gap-1.5"
            onClick={handleDeleteMultiple}
            disabled={deleteMutation.isPending}
          >
            <Trash2 className="h-4 w-4" /> Excluir selecionados ({selectedIds.length})
          </Button>
        )}

        <Dialog
          open={open}
          onOpenChange={(o) => {
            setOpen(o);
            if (!o) setEditing(null);
          }}
        >
          <DialogTrigger asChild>
            <Button className="ml-auto gap-1.5">
              <Plus className="h-4 w-4" /> Novo paciente
            </Button>
          </DialogTrigger>
          {open && (
            <PacienteFormDialog
              paciente={editing}
              onSaved={() => {
                setOpen(false);
                setEditing(null);
                qc.invalidateQueries({ queryKey: ["pacientes"] });
                qc.invalidateQueries({ queryKey: ["pacientes-fila-espera"] });
                qc.invalidateQueries({ queryKey: ["responsaveis"] });
              }}
            />
          )}
        </Dialog>
      </div>

      {/* Filter Tabs by Status (Ativos, Todos, Lista de Espera, Inativos) */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 bg-muted/60 rounded-lg w-fit border border-border/50 text-xs">
        <Button
          variant={statusFilter === "ativo" ? "default" : "ghost"}
          size="sm"
          className="h-7 text-xs font-medium px-3"
          onClick={() => setStatusFilter("ativo")}
        >
          Ativos ({totalAtivos})
        </Button>
        <Button
          variant={statusFilter === "todos" ? "default" : "ghost"}
          size="sm"
          className="h-7 text-xs font-medium px-3"
          onClick={() => setStatusFilter("todos")}
        >
          Todos ({pacientes.length})
        </Button>
        <Button
          variant={statusFilter === "lista_espera" ? "default" : "ghost"}
          size="sm"
          className={cn(
            "h-7 text-xs font-medium px-3 gap-1.5",
            statusFilter === "lista_espera"
              ? "bg-amber-500 hover:bg-amber-600 text-white shadow-xs"
              : "text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 border border-amber-500/30 font-semibold"
          )}
          onClick={() => setStatusFilter("lista_espera")}
        >
          <span>⏳</span> Lista de Espera ({totalEspera})
        </Button>
        <Button
          variant={statusFilter === "inativo" ? "default" : "ghost"}
          size="sm"
          className="h-7 text-xs font-medium px-3"
          onClick={() => setStatusFilter("inativo")}
        >
          Inativos ({totalInativos})
        </Button>
      </div>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="rounded-xl border bg-card p-4 space-y-3 animate-pulse"
            >
              <div className="flex items-start gap-3">
                <div className="h-4 w-4 rounded bg-muted mt-1 shrink-0" />
                <div className="flex-1 space-y-2 min-w-0">
                  <div className="flex justify-between items-start gap-2">
                    <div className="h-4 w-32 bg-muted rounded" />
                    <div className="h-5 w-14 bg-muted rounded-full" />
                  </div>
                  <div className="h-3 w-28 bg-muted/60 rounded" />
                </div>
              </div>
              <div className="flex justify-between items-center pt-2 border-t">
                <div className="h-3 w-24 bg-muted/60 rounded" />
                <div className="h-6 w-16 bg-muted rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : isError ? (
        <Card className="border-destructive/30">
          <CardContent className="py-8 text-center space-y-3">
            <p className="text-sm text-destructive font-medium">
              Erro ao carregar pacientes: {(queryError as any)?.message || (queryError instanceof Error ? queryError.message : "Erro de conexão")}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                qc.invalidateQueries({ queryKey: ["pacientes"] });
                refetch();
              }}
            >
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            <User className="mx-auto mb-2 h-6 w-6 opacity-50" />
            {q.trim() ? "Nenhum paciente encontrado com essa busca." : "Nenhum paciente encontrado."}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p) => {
            const isSelected = selectedIds.includes(p.id);
            const isEspera = p.status === "lista_espera" || p.status === "espera";
            return (
              <div
                key={p.id}
                onClick={() => {
                  navigate({
                    to: "/pacientes/$id",
                    params: { id: p.id },
                  });
                }}
                className={cn(
                  "cursor-pointer group relative rounded-xl border p-4 transition",
                  isEspera
                    ? "border-amber-400/90 bg-amber-50/50 hover:border-amber-500 hover:shadow-md dark:border-amber-500/60 dark:bg-amber-950/20 ring-1 ring-amber-400/25"
                    : "border-border bg-card hover:border-primary/40 hover:shadow-sm"
                )}
              >
                <div className="flex items-start gap-3">
                  <div className="mt-1" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={(checked) => {
                        if (checked) {
                          setSelectedIds([...selectedIds, p.id]);
                        } else {
                          setSelectedIds(selectedIds.filter((id) => id !== p.id));
                        }
                      }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-foreground">{p.nome}</div>
                        <div className="text-xs text-muted-foreground">
                          {p.data_nascimento
                            ? `Nasc.: ${formatBirthDateForDisplay(p.data_nascimento)}`
                            : "Data de nascimento não informada"}
                          {p.cid_principal ? ` • CID: ${p.cid_principal}` : ""}
                        </div>
                      </div>
                      {isEspera ? (
                        <Badge className="bg-amber-500 hover:bg-amber-600 text-white font-bold text-[10px] uppercase tracking-wide gap-1 shrink-0 shadow-xs">
                          <Clock className="w-3 h-3" />
                          Lista de espera
                        </Badge>
                      ) : (
                        <Badge variant={p.status === "ativo" ? "default" : "secondary"}>
                          {p.status.replace("_", " ")}
                        </Badge>
                      )}
                    </div>

                    {/* Aviso destacado de lista de espera */}
                    {isEspera && (
                      <div className="mt-2.5 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-900 dark:text-amber-200 text-xs font-semibold">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                          <span className="truncate">Na fila de espera</span>
                        </div>
                        {p.created_at && (
                          <span className="text-[10px] font-normal text-amber-800/80 dark:text-amber-300/80 shrink-0">
                            Desde {format(new Date(p.created_at), "dd/MM/yyyy")}
                          </span>
                        )}
                      </div>
                    )}
                    {p.cids_secundarios && (p.cids_secundarios as string[]).length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {(p.cids_secundarios as string[]).map((cid) => (
                          <Badge
                            key={cid}
                            variant="outline"
                            className="text-[10px] px-1.5 py-0 bg-secondary/30"
                          >
                            {cid}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {(() => {
                      const profs = profissionaisByPacienteMap.get(p.id) || [];
                      if (profs.length === 0) return null;
                      return (
                        <div className="mt-1.5 flex flex-wrap gap-1 items-center">
                          {profs.map((item: any) => (
                            <Badge
                              key={item.profissional_id}
                              variant="secondary"
                              className="text-[9px] px-1.5 py-0 border-l-[3px]"
                              style={{
                                borderLeftColor: item.profissionais?.cor || "var(--primary)",
                              }}
                            >
                              {item.profissionais?.nome}
                            </Badge>
                          ))}
                        </div>
                      );
                    })()}
                    {p.status === "ativo" && (() => {
                      const inatividade = getPacienteInatividadeInfo(latestAgByPaciente[p.id]);
                      return (
                        <div className="mt-2">
                          <Badge
                            variant="outline"
                            title={inatividade.title}
                            className={cn(
                              "text-[10px] font-medium px-2 py-0.5 gap-1",
                              inatividade.badgeClass
                            )}
                          >
                            <Clock className="h-3 w-3 shrink-0" />
                            <span>{inatividade.label}</span>
                          </Badge>
                        </div>
                      );
                    })()}
                    <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <div>
                        {p.tipo_atendimento === "convenio"
                          ? `Convênio: ${p.convenio_nome ?? "—"}`
                          : `Particular (${p.valor_mensal && p.valor_mensal > 0 ? "Mensal" : "Por Sessão"})`}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs px-2.5 font-medium gap-1 text-purple-700 bg-purple-50/80 hover:bg-purple-100 hover:text-purple-800 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800/80 shadow-2xs"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            navigate({
                              to: "/pacientes/$id",
                              params: { id: p.id },
                            });
                          }}
                        >
                          <FileText className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
                          Abrir ficha
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          title="Excluir paciente"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleDeleteSingle(p);
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
