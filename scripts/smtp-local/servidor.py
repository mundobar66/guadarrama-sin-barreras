# Servidor SMTP de PRUEBA local: TLS implícito (como el 465), AUTH obligatoria, guarda los mensajes.
import ssl, sys, time, os
from aiosmtpd.controller import Controller
from aiosmtpd.smtp import AuthResult, LoginPassword
DIR = sys.argv[1]
class Gestor:
    async def handle_DATA(self, server, session, envelope):
        with open(os.path.join(DIR, f"{time.time_ns()}.eml"), "wb") as f:
            f.write(b"MAILFROM: " + envelope.mail_from.encode() + b"\nRCPT: " + ",".join(envelope.rcpt_tos).encode() + b"\n\n" + envelope.original_content)
        return "250 OK guardado"
def autenticador(server, session, envelope, mechanism, auth_data):
    ok = isinstance(auth_data, LoginPassword) and auth_data.login == b"barreras@vecinosporguadarrama.es" and auth_data.password == b"clave-PRUEBA-local"
    return AuthResult(success=ok)
ctx = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH); ctx.load_cert_chain("cert.pem", "clave.pem")
c = Controller(Gestor(), hostname="localhost", port=4650, ssl_context=ctx, authenticator=autenticador, auth_required=True, auth_require_tls=False)
c.start(); print("escuchando", flush=True)
import signal; signal.pause()
