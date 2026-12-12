// Prueba local (scripts/smtp-local/probar.sh): función real con Deno, base de datos simulada y SMTP
// real (aiosmtpd con TLS implícito). Nada sale del equipo.
type Atender = (p: Request) => Promise<Response>;
const deno = (globalThis as unknown as { Deno: { args: string[] } }).Deno;

const tareas: Promise<unknown>[] = [];
(globalThis as unknown as { EdgeRuntime: unknown }).EdgeRuntime = {
  waitUntil: (p: Promise<unknown>) => tareas.push(p),
};
const TESTIGO = 'd'.repeat(64);
const fetchReal = globalThis.fetch;
globalThis.fetch = (async (url: string) => {
  if (String(url).endsWith('/rpc/servidor_solicitar_recuperacion')) return Response.json(TESTIGO);
  return fetchReal(url);
}) as typeof fetch;

const { atender } = (await import(deno.args[0]!)) as { atender: Atender };
const r = await atender(
  new Request('https://local.invalid/', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'https://barreras.vecinosporguadarrama.es',
    },
    body: JSON.stringify({ accion: 'solicitar', email: 'Persona.Prueba@Ejemplo.invalid' }),
  }),
);
console.log('respuesta', r.status, ((await r.json()) as { mensaje: string }).mensaje.slice(0, 40));
await Promise.all(tareas);
console.log('tareas en segundo plano terminadas:', tareas.length);

export {};
