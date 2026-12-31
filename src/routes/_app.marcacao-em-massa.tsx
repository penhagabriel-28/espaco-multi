import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/marcacao-em-massa")({
  beforeLoad: () => {
    throw redirect({ to: "/agenda" });
  },
});
