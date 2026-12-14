import { differenceInCalendarDays, format, startOfDay } from "date-fns";

export interface PacienteInatividadeInfo {
  status: "agendado" | "recente" | "atencao" | "critico" | "sem_sessoes";
  days: number | null;
  label: string;
  title: string;
  badgeClass: string;
}

export function getPacienteInatividadeInfo(
  latestDataInicio?: string | null,
): PacienteInatividadeInfo {
  if (!latestDataInicio) {
    return {
      status: "sem_sessoes",
      days: null,
      label: "Sem sessões marcadas",
      title: "Este paciente ativo ainda não possui sessões agendadas",
      badgeClass:
        "border-amber-300/80 bg-amber-50/80 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800",
    };
  }

  const latestDate = new Date(latestDataInicio);
  if (Number.isNaN(latestDate.getTime())) {
    return {
      status: "sem_sessoes",
      days: null,
      label: "Sem sessões marcadas",
      title: "Data de agendamento indisponível",
      badgeClass:
        "border-amber-300/80 bg-amber-50/80 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800",
    };
  }

  const todayStart = startOfDay(new Date());
  const latestDay = startOfDay(latestDate);
  const diffDays = differenceInCalendarDays(todayStart, latestDay);
  const dateBR = format(latestDate, "dd/MM/yyyy");

  if (diffDays <= 0) {
    return {
      status: "agendado",
      days: 0,
      label: "0 dias sem marcar",
      title:
        diffDays === 0
          ? `Sessão marcada para hoje (${dateBR})`
          : `Possui sessão agendada até ${dateBR}`,
      badgeClass:
        "border-emerald-300/70 bg-emerald-50/70 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-800",
    };
  }

  const label = diffDays === 1 ? "1 dia sem marcar" : `${diffDays} dias sem marcar`;
  const title = `Última sessão marcada em ${dateBR}`;

  if (diffDays >= 30) {
    return {
      status: "critico",
      days: diffDays,
      label,
      title,
      badgeClass:
        "border-rose-300/80 bg-rose-50/80 text-rose-700 dark:bg-rose-950/30 dark:text-rose-300 dark:border-rose-800",
    };
  }

  if (diffDays >= 15) {
    return {
      status: "atencao",
      days: diffDays,
      label,
      title,
      badgeClass:
        "border-amber-300/80 bg-amber-50/80 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-800",
    };
  }

  return {
    status: "recente",
    days: diffDays,
    label,
    title,
    badgeClass:
      "border-border/80 bg-muted/50 text-muted-foreground",
  };
}
