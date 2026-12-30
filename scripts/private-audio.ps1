# Use an activated Python 3 environment or specify the interpreter explicitly.
param([string]$Python = 'python')
$ErrorActionPreference = 'Stop'
& $Python (Join-Path $PSScriptRoot 'private-grains.py') | node (Join-Path $PSScriptRoot 'private-preview.mjs')
if ($LASTEXITCODE) { throw 'Audio preview failed to start' }
