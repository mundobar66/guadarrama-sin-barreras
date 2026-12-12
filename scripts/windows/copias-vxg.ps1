<#
.SYNOPSIS
  Guadarrama sin barreras · utilidad de VXG para las copias de seguridad cifradas (GSB-204, P-41).

.DESCRIPTION
  Funciona en Windows 10/11 con Windows PowerShell 5.1 (incluido en Windows) y Gpg4win
  (https://gpg4win.org, gratuito). NO envía nada por la red: todo ocurre en este ordenador.
  La frase de paso solo se escribe en la ventana de GnuPG (pinentry); nunca aparece en pantalla,
  en un archivo ni en un parámetro.

  Órdenes:
    generar          Crea la clave de VXG (RSA y RSA, 4096 bits, la que admite pgcrypto) y guarda en
                     -Destino la clave PÚBLICA y una copia de la clave PRIVADA. Muestra el
                     identificador de la subclave de cifrado (GSB_COPIA_CLAVE_ID).
    comprobar-clave  Comprueba que un archivo de clave PÚBLICA es compatible y muestra su
                     identificador. Rechaza una clave privada.
    verificar        Verifica una copia descargada de GitHub (copia-gsb-<fecha>.tar y su .sha256):
                     SHA-256 del archivo, manifiesto, resumen de cada parte y DESCIFRADO de todas
                     las partes y fotos con la clave privada, exigiendo integridad (nivel 3).
                     Los datos descifrados se borran al terminar. La restauración completa en una
                     base de datos (nivel 4) se hace con scripts/copias/copia-seguridad.mjs.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\copias-vxg.ps1 generar -Destino E:\claves-vxg
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\copias-vxg.ps1 comprobar-clave -Clave .\clave-publica-copias-vxg.asc
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\copias-vxg.ps1 verificar -Copia .\copia-gsb-2027-01-01.tar
#>
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidateSet('generar', 'comprobar-clave', 'verificar')]
  [string]$Orden,
  [string]$Destino,
  [string]$Clave,
  [string]$Copia,
  [string]$Nombre = 'VXG copias Guadarrama sin barreras',
  [string]$Gpg
)

$ErrorActionPreference = 'Stop'
$FORMATO = 'gsb-copia-3'

function Fallar([string]$mensaje) {
  Write-Host "ERROR: $mensaje" -ForegroundColor Red
  exit 1
}

function Buscar-Gpg {
  if ($Gpg) {
    if (Test-Path -LiteralPath $Gpg) { return $Gpg }
    Fallar "no existe $Gpg"
  }
  $cmd = Get-Command gpg -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  foreach ($base in @(${env:ProgramFiles(x86)}, $env:ProgramFiles)) {
    if ($base) {
      $ruta = Join-Path $base 'GnuPG\bin\gpg.exe'
      if (Test-Path -LiteralPath $ruta) { return $ruta }
    }
  }
  Fallar 'no se encuentra GnuPG. Instala Gpg4win (https://gpg4win.org) y vuelve a intentarlo.'
}

$GPG = Buscar-Gpg

# tar de Windows (bsdtar, incluido desde Windows 10 1803). Se prefiere el de System32 porque el tar de GNU
# que traen otros programas (por ejemplo, Git para Windows) interpreta «C:» como un equipo remoto (GSB-205).
function Buscar-Tar {
  if ($env:SystemRoot) {
    $ruta = Join-Path $env:SystemRoot 'System32\tar.exe'
    if (Test-Path -LiteralPath $ruta) { return $ruta }
  }
  $cmd = Get-Command tar -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  Fallar 'no se encuentra tar.exe (incluido en Windows 10 desde la versión 1803 y en Windows 11). Actualiza Windows.'
}

# Ejecuta gpg y devuelve su salida estándar (las líneas de estado van a la salida estándar).
function Invoke-Gpg([string[]]$argumentos) {
  # En Windows PowerShell 5.1, los avisos de GnuPG por la salida de error no deben detener el script.
  $anterior = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $salida = & $GPG @argumentos 2>$null
    $codigo = $LASTEXITCODE
  }
  finally {
    $ErrorActionPreference = $anterior
  }
  return @{ codigo = $codigo; texto = ($salida -join "`n") }
}

# Analiza una clave con --show-keys --with-colons. Devuelve el identificador de la subclave de
# cifrado RSA 4096 si la clave es «RSA y RSA» de 4096 bits; si no, falla con el motivo.
function Analizar-Clave([string]$archivo) {
  if (-not (Test-Path -LiteralPath $archivo)) { Fallar "no existe el archivo $archivo" }
  $r = Invoke-Gpg @('--batch', '--with-colons', '--show-keys', $archivo)
  if ($r.codigo -ne 0) { Fallar "GnuPG no reconoce $archivo como una clave OpenPGP" }
  $lineas = $r.texto -split "`n"
  if ($lineas | Where-Object { $_ -match '^(sec|ssb):' }) {
    Fallar 'el archivo contiene una clave PRIVADA. No la compartas: usa el archivo de la clave pública.'
  }
  $principales = @($lineas | Where-Object { $_ -match '^pub:' })
  if ($principales.Count -ne 1) { Fallar 'el archivo debe contener exactamente una clave' }
  $p = $principales[0] -split ':'
  if ($p[3] -ne '1' -or $p[2] -ne '4096') {
    Fallar 'la clave principal no es RSA de 4096 bits (elige «RSA y RSA», 4096 bits)'
  }
  $cifrado = @($lineas | Where-Object { $_ -match '^sub:' } | ForEach-Object { , ($_ -split ':') } |
      Where-Object { $_[3] -eq '1' -and $_[2] -eq '4096' -and $_[11] -match 'e' -and $_[1] -notmatch '[rei]' })
  if ($cifrado.Count -ne 1) {
    Fallar 'la clave necesita exactamente una subclave de CIFRADO RSA de 4096 bits válida (pgcrypto no admite curvas elípticas)'
  }
  return $cifrado[0][4].ToUpperInvariant()
}

function Orden-Generar {
  if (-not $Destino) { Fallar 'indica la carpeta de destino con -Destino (por ejemplo, una memoria USB)' }
  if (-not (Test-Path -LiteralPath $Destino)) { New-Item -ItemType Directory -Path $Destino | Out-Null }
  $publica = Join-Path $Destino 'clave-publica-copias-vxg.asc'
  $privada = Join-Path $Destino 'privada-copias-vxg.asc'
  foreach ($f in @($publica, $privada)) {
    if (Test-Path -LiteralPath $f) { Fallar "ya existe $f. No se sobrescribe ninguna clave." }
  }
  $existentes = Invoke-Gpg @('--batch', '--with-colons', '--list-secret-keys', "=$Nombre")
  if ($existentes.codigo -eq 0 -and $existentes.texto -match '(?m)^sec:') {
    Fallar "ya hay en este ordenador una clave privada llamada «$Nombre». No se crea otra."
  }

  Write-Host '1/4 Creando la clave (RSA y RSA, 4096 bits). GnuPG pedirá la frase de paso en su ventana.'
  Write-Host '    Usa una frase larga (varias palabras) y guárdala en el gestor de contraseñas de VXG.'
  $parametros = Join-Path ([IO.Path]::GetTempPath()) ("gsb-clave-" + [guid]::NewGuid() + '.txt')
  try {
    # Sin «Passphrase» ni «%no-protection»: GnuPG pide la frase en su propia ventana.
    @(
      'Key-Type: RSA', 'Key-Length: 4096', 'Key-Usage: sign',
      'Subkey-Type: RSA', 'Subkey-Length: 4096', 'Subkey-Usage: encrypt',
      "Name-Real: $Nombre", 'Expire-Date: 0', '%commit'
    ) | Set-Content -LiteralPath $parametros -Encoding ASCII
    & $GPG --batch --generate-key $parametros
    if ($LASTEXITCODE -ne 0) { Fallar 'GnuPG no ha podido crear la clave (¿se canceló la frase de paso?)' }
  }
  finally {
    Remove-Item -LiteralPath $parametros -Force -ErrorAction SilentlyContinue
  }

  $lista = Invoke-Gpg @('--batch', '--with-colons', '--list-secret-keys', "=$Nombre")
  $huella = (($lista.texto -split "`n") | Where-Object { $_ -match '^fpr:' } | Select-Object -First 1) -split ':' | Select-Object -Index 9
  if (-not $huella) { Fallar 'no se encuentra la clave recién creada' }

  Write-Host '2/4 Exportando la clave PÚBLICA (no es secreta).'
  & $GPG --batch --armor --output $publica --export $huella
  if ($LASTEXITCODE -ne 0) { Fallar 'no se ha podido exportar la clave pública' }

  Write-Host '3/4 Exportando la copia de la clave PRIVADA (protegida por la frase de paso; GnuPG puede pedirla).'
  & $GPG --armor --output $privada --export-secret-keys $huella
  if ($LASTEXITCODE -ne 0) { Fallar 'no se ha podido exportar la clave privada' }

  Write-Host '4/4 Comprobando la clave pública.'
  $id = Analizar-Clave $publica
  Write-Host ''
  Write-Host 'CLAVE CREADA Y COMPATIBLE.' -ForegroundColor Green
  Write-Host "  Identificador de la subclave de cifrado (GSB_COPIA_CLAVE_ID): $id"
  Write-Host "  Clave pública (se puede entregar a la dirección técnica): $publica"
  Write-Host "  Clave PRIVADA (NUNCA se envía ni se sube a ningún sitio):  $privada"
  Write-Host ''
  Write-Host 'Siguientes pasos (docs/copias-de-seguridad.md, «La clave de VXG»):'
  Write-Host '  - Haz DOS copias del archivo de la clave privada, en dos memorias distintas con custodias independientes.'
  Write-Host '  - Entrega a la dirección técnica SOLO la clave pública y el identificador.'
  Write-Host '  - La frase de paso no se escribe en ningún chat, correo ni documento compartido.'
}

function Orden-ComprobarClave {
  if (-not $Clave) { Fallar 'indica el archivo de la clave pública con -Clave' }
  $id = Analizar-Clave $Clave
  Write-Host 'CLAVE PÚBLICA COMPATIBLE (RSA y RSA, 4096 bits).' -ForegroundColor Green
  Write-Host "  Identificador de la subclave de cifrado (GSB_COPIA_CLAVE_ID): $id"
}

function Orden-Verificar {
  if (-not $Copia) { Fallar 'indica el archivo de la copia con -Copia (copia-gsb-<fecha>.tar)' }
  if (-not (Test-Path -LiteralPath $Copia)) { Fallar "no existe $Copia" }
  $anotacion = "$Copia.sha256"
  if (-not (Test-Path -LiteralPath $anotacion)) { Fallar "falta $anotacion (se descarga junto a la copia)" }

  Write-Host '1/4 Comprobando el SHA-256 del archivo.'
  $esperado = ((Get-Content -LiteralPath $anotacion -Raw) -split '\s+')[0].ToLowerInvariant()
  $real = (Get-FileHash -LiteralPath $Copia -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($real -ne $esperado) { Fallar 'el SHA-256 del archivo no coincide con su .sha256: archivo dañado o alterado' }

  $trabajo = Join-Path ([IO.Path]::GetTempPath()) ("gsb-verificacion-" + [guid]::NewGuid())
  New-Item -ItemType Directory -Path $trabajo | Out-Null
  try {
    Write-Host '2/4 Extrayendo y comprobando el manifiesto.'
    $TAR = Buscar-Tar
    & $TAR -xf $Copia -C $trabajo
    if ($LASTEXITCODE -ne 0) { Fallar 'no se ha podido extraer el archivo .tar' }
    $rutaManifiesto = Join-Path $trabajo 'manifiesto.json'
    if (-not (Test-Path -LiteralPath $rutaManifiesto)) { Fallar 'el archivo no contiene manifiesto.json' }
    $m = Get-Content -LiteralPath $rutaManifiesto -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($m.formato -ne $FORMATO) { Fallar "formato desconocido: $($m.formato)" }
    if ($m.completa -ne $true) { Fallar 'la copia no está marcada como completa' }
    if ($m.claveId -notmatch '^[0-9A-F]{16}$') { Fallar 'identificador de clave no válido en el manifiesto' }

    $base = (Resolve-Path -LiteralPath $trabajo).Path.TrimEnd('\', '/')
    $presentes = @{}
    Get-ChildItem -LiteralPath $trabajo -Recurse -File | ForEach-Object {
      $rel = $_.FullName.Substring($base.Length + 1).Replace('\', '/')
      if ($rel -ne 'manifiesto.json') { $presentes[$rel] = $_.FullName }
    }
    $esperados = @{}
    foreach ($prop in $m.archivos.PSObject.Properties) { $esperados[$prop.Name] = [string]$prop.Value }
    foreach ($f in $esperados.Keys) { if (-not $presentes.ContainsKey($f)) { Fallar "falta $f" } }
    foreach ($f in $presentes.Keys) { if (-not $esperados.ContainsKey($f)) { Fallar "sobra $f" } }

    Write-Host "3/4 Comprobando el SHA-256 de $($presentes.Count) archivos."
    foreach ($f in $presentes.Keys) {
      $h = (Get-FileHash -LiteralPath $presentes[$f] -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($h -ne $esperados[$f].ToLowerInvariant()) { Fallar "el SHA-256 de $f no coincide con el manifiesto" }
    }

    Write-Host "4/4 Descifrando con la clave $($m.claveId) (GnuPG pedirá la frase de paso la primera vez)."
    $partes = 0; $fotos = 0
    $salida = Join-Path $trabajo 'descifrado.tmp'
    foreach ($f in ($presentes.Keys | Sort-Object)) {
      if ($f -notmatch '\.pgp$') { Fallar "archivo inesperado: $f" }
      $r = Invoke-Gpg @('--yes', '--status-fd', '1', '--output', $salida, '--decrypt', $presentes[$f])
      $ok = ($r.texto -match "\bENC_TO $($m.claveId)\b") -and ($r.texto -match '\bDECRYPTION_OKAY\b') -and
        ($r.texto -match '\bGOODMDC\b') -and ($r.texto -notmatch '\b(DECRYPTION_FAILED|BADMDC)\b')
      Remove-Item -LiteralPath $salida -Force -ErrorAction SilentlyContinue
      if (-not $ok) { Fallar "GnuPG no confirma el descifrado íntegro de $f (¿clave o frase de paso incorrectas?)" }
      if ($f -like 'fotos/*') { $fotos++ } else { $partes++ }
    }

    Write-Host ''
    Write-Host 'COPIA VERIFICADA (nivel 3): íntegra y descifrable con la clave de VXG.' -ForegroundColor Green
    foreach ($t in ($m.tablas.PSObject.Properties | Sort-Object Name)) {
      Write-Host "  $($t.Name): $($t.Value.filas) filas"
    }
    Write-Host "  Partes de datos descifradas: $partes · fotografías descifradas: $fotos"
    Write-Host '  Los datos descifrados ya se han borrado de este ordenador.'
    Write-Host '  La restauración completa en una base de datos (nivel 4) se hace con scripts/copias/copia-seguridad.mjs.'
  }
  finally {
    Remove-Item -LiteralPath $trabajo -Recurse -Force -ErrorAction SilentlyContinue
  }
}

switch ($Orden) {
  'generar' { Orden-Generar }
  'comprobar-clave' { Orden-ComprobarClave }
  'verificar' { Orden-Verificar }
}
exit 0
