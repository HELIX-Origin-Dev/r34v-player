param(
  [ValidateSet('debug', 'release')]
  [string]$Variant = 'debug'
)

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$Runner = Join-Path $RepoRoot 'scripts\release\_runner.mjs'
& node $Runner '--os=android' "--variant=$Variant"
exit $LASTEXITCODE
