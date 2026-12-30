import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database.types";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    console.warn("Supabase environment variables are missing in middleware.");
    return supabaseResponse;
  }

  try {
    const supabase = createServerClient<Database>(
      supabaseUrl,
      supabaseAnonKey,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
            supabaseResponse = NextResponse.next({
              request,
            });
            cookiesToSet.forEach(({ name, value, options }) =>
              supabaseResponse.cookies.set(name, value, options)
            );
          },
        },
      }
    );

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const isPublicRoute =
      request.nextUrl.pathname.startsWith("/login") ||
      request.nextUrl.pathname.startsWith("/auth") ||
      request.nextUrl.pathname.startsWith("/registro") ||
      request.nextUrl.pathname.startsWith("/unirse") ||
      request.nextUrl.pathname.startsWith("/invitacion") ||
      request.nextUrl.pathname.startsWith("/terminos") ||
      request.nextUrl.pathname.startsWith("/privacidad") ||
      request.nextUrl.pathname.startsWith("/devoluciones") ||
      request.nextUrl.pathname.startsWith("/c/") || // Catálogo público
      request.nextUrl.pathname.startsWith("/kds/") || // Pantalla cocina por token
      request.nextUrl.pathname.startsWith("/api/public") ||
      request.nextUrl.pathname.startsWith("/api/auth/") ||
      request.nextUrl.pathname.startsWith("/api/mercadopago/webhook") ||
      request.nextUrl.pathname.startsWith("/api/cron/") ||
      request.nextUrl.pathname.startsWith("/api/recuperacion/webhook-resend") ||
      request.nextUrl.pathname.startsWith("/api/recuperacion/unsubscribe") ||
      request.nextUrl.pathname.startsWith("/api/recuperacion/click") ||
      request.nextUrl.pathname === "/impresion-directa" || // Solo marca el equipo; no muestra datos
      request.nextUrl.pathname === "/" ||
      request.nextUrl.pathname.startsWith("/_next") ||
      request.nextUrl.pathname.includes(".");

    if (!user && !isPublicRoute) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      return NextResponse.redirect(url);
    }
  } catch (err) {
    console.error("Middleware updateSession error:", err);
  }

  return supabaseResponse;
}
