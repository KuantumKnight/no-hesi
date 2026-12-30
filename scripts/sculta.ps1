$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot '..'
$dir = Join-Path $root '.tools/sculta-0.4.7'
$exe = Join-Path $dir 'sculta.exe'
$hash = '9CBA7FC88B806B938131BE514E0370B28C3F49D01BE3AC9F7FFBA17A9ACFED4F'
if (!(Test-Path -LiteralPath $exe)) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $zip = Join-Path $dir 'sculta-windows-x86_64.zip'
    Invoke-WebRequest 'https://github.com/wrong-nebula/sculta/releases/download/v0.4.7/sculta-windows-x86_64.zip' -OutFile $zip
    if ((Get-FileHash -LiteralPath $zip).Hash -ne 'e3219806d314595138a8cba5ab9cbee6c8dc3f2d212ceaa5bbff75808eb30eea') { throw 'Unexpected release checksum' }
    Expand-Archive -LiteralPath $zip -DestinationPath $dir
}
if ((Get-FileHash -LiteralPath $exe).Hash -ne $hash) { throw 'Unexpected CLI checksum' }
& $exe @args
exit $LASTEXITCODE
