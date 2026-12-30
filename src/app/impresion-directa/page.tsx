"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { marcarImpresionDirecta } from "@/lib/impresion";

/** Entrada del acceso directo de caja (Chrome/Edge con --kiosk-printing). */
export default function ImpresionDirectaPage() {
  const router = useRouter();

  useEffect(() => {
    marcarImpresionDirecta(true);
    router.replace("/dashboard");
  }, [router]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-muted/20">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
      <p className="text-sm text-muted-foreground font-medium">Activando impresión directa...</p>
    </div>
  );
}
