# Trusts the personal Orca code signing certificate so Windows and the in-app updater accept signed builds.
param(
  [Parameter(Mandatory = $true)][string]$CertificatePath,
  [string]$InstallerPath = ''
)
$ErrorActionPreference = 'Stop'

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'Run this script from an elevated PowerShell window.'
}

$certificateFile = (Resolve-Path -LiteralPath $CertificatePath).Path
foreach ($store in @('Root', 'TrustedPublisher')) {
  Import-Certificate -FilePath $certificateFile -CertStoreLocation "Cert:\LocalMachine\$store" | Out-Null
}
$thumbprint = ([System.Security.Cryptography.X509Certificates.X509Certificate2]::new($certificateFile)).Thumbprint
Write-Host "Trusted $thumbprint for code signing."

if ($InstallerPath) {
  $signature = Get-AuthenticodeSignature -LiteralPath $InstallerPath
  if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $thumbprint) {
    throw "Installer signature check failed: $($signature.Status) $($signature.SignerCertificate.Subject)"
  }
  Write-Host "Verified $InstallerPath with the trusted certificate."
}
