import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * GSB-204 · Comprobaciones estáticas de scripts/windows/copias-vxg.ps1 (en CI no hay PowerShell;
 * la prueba funcional se hizo en local con PowerShell 7.4.6 y GnuPG 2.4.4).
 */
describe('utilidad de Windows para las copias (copias-vxg.ps1)', () => {
  const bytes = readFileSync('scripts/windows/copias-vxg.ps1');
  const ps = bytes.toString('utf8').replace(/^﻿/, '');
  // Código sin comentarios de bloque ni de línea, para no confundir la ayuda con órdenes.
  const codigo = ps
    .replace(/<#[\s\S]*?#>/g, '')
    .split('\n')
    .filter((l) => !/^\s*#/.test(l))
    .join('\n');

  it('se guarda en UTF-8 con BOM (Windows PowerShell 5.1 lee así los acentos)', () => {
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });

  it('no usa la red', () => {
    expect(codigo).not.toMatch(
      /Invoke-WebRequest|Invoke-RestMethod|WebClient|HttpClient|Start-BitsTransfer|\bcurl\b|\bwget\b|--keyserver|--send-keys|--recv-keys/i,
    );
  });

  it('nunca recibe ni guarda la frase de paso: la pide GnuPG en su ventana', () => {
    expect(codigo).not.toMatch(/Passphrase:|%no-protection|--passphrase|pinentry-mode|loopback/i);
    expect(codigo).not.toMatch(/\[string\]\$Frase|\$Contrase/i);
  });

  it('la clave es RSA y RSA de 4096 bits (la que admite pgcrypto)', () => {
    for (const l of [
      'Key-Type: RSA',
      'Key-Length: 4096',
      'Subkey-Type: RSA',
      'Subkey-Length: 4096',
      'Subkey-Usage: encrypt',
    ])
      expect(codigo).toContain(`'${l}'`);
  });

  it('la verificación exige la clave esperada e integridad, y borra lo descifrado', () => {
    expect(codigo).toContain('ENC_TO $($m.claveId)');
    expect(codigo).toContain('DECRYPTION_OKAY');
    expect(codigo).toContain('GOODMDC');
    expect(codigo).toMatch(/DECRYPTION_FAILED\|BADMDC/);
    expect(codigo).toMatch(/finally \{\s*Remove-Item -LiteralPath \$trabajo -Recurse -Force/);
  });

  it('usa el tar.exe de Windows antes que otros (GSB-205) y avisa si falta', () => {
    expect(codigo).toContain("Join-Path $env:SystemRoot 'System32\\tar.exe'");
    expect(codigo).toMatch(/& \$TAR -xf \$Copia -C \$trabajo/);
    expect(codigo).not.toMatch(/^\s*& tar /m);
  });

  it('sin sintaxis exclusiva de PowerShell 7 (compatible con 5.1)', () => {
    expect(codigo).not.toMatch(/\?\?|\?\.|\s&&\s|\s\|\|\s|ForEach-Object -Parallel/);
  });
});
