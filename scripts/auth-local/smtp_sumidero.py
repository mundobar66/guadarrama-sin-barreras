# Receptor SMTP mínimo SOLO PARA PRUEBAS LOCALES: guarda cada correo en un archivo, no reenvía nada.
import asyncio, os, sys, time
DIR = sys.argv[1]
async def atender(r, w):
    w.write(b"220 sumidero ESMTP\r\n"); await w.drain()
    while True:
        linea = await r.readline()
        if not linea: break
        cmd = linea.decode(errors="replace").strip().upper()
        if cmd.startswith(("EHLO", "HELO")): w.write(b"250 sumidero\r\n")
        elif cmd.startswith("AUTH"): w.write(b"235 ok\r\n")
        elif cmd.startswith(("MAIL", "RCPT", "RSET", "NOOP")): w.write(b"250 ok\r\n")
        elif cmd == "DATA":
            w.write(b"354 fin con .\r\n"); await w.drain()
            datos = []
            while True:
                l = await r.readline()
                if l in (b".\r\n", b".\n", b""): break
                datos.append(l)
            with open(os.path.join(DIR, f"{time.time_ns()}.eml"), "wb") as f: f.write(b"".join(datos))
            w.write(b"250 guardado\r\n")
        elif cmd == "QUIT": w.write(b"221 adios\r\n"); await w.drain(); break
        else: w.write(b"250 ok\r\n")
        await w.drain()
    w.close()
async def main():
    s = await asyncio.start_server(atender, "0.0.0.0", 2525)
    async with s: await s.serve_forever()
asyncio.run(main())
