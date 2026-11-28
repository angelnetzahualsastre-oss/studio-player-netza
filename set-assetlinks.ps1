param(
  [Parameter(Mandatory = $true)]
  [string]$Sha256,

  [string]$PackageName = 'com.gmail.angelnetzahualsastre.studioplayer'
)

$hex = ($Sha256 -replace '[^A-Fa-f0-9]', '').ToUpperInvariant()
if ($hex.Length -ne 64) {
  throw "La huella SHA-256 debe tener 64 caracteres hexadecimales. Recibidos: $($hex.Length)"
}

$pairs = for ($i = 0; $i -lt 64; $i += 2) { $hex.Substring($i, 2) }
$fingerprint = $pairs -join ':'

$dir = Join-Path $PSScriptRoot '.well-known'
if (-not (Test-Path -LiteralPath $dir)) {
  New-Item -ItemType Directory -Path $dir -Force | Out-Null
}

$content = @"
[
  {
    "relation": [
      "delegate_permission/common.handle_all_urls"
    ],
    "target": {
      "namespace": "android_app",
      "package_name": "$PackageName",
      "sha256_cert_fingerprints": [
        "$fingerprint"
      ]
    }
  }
]
"@

$path = Join-Path $dir 'assetlinks.json'
[System.IO.File]::WriteAllText($path, $content, (New-Object System.Text.UTF8Encoding($false)))
"assetlinks.json actualizado para $PackageName con $fingerprint"
